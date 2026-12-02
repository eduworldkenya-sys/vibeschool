-- Extend the canonical campaign authority. Default-off delivery is server-gated.
-- Private creative storage: no browser storage permissions are introduced.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('vibeads-creatives','vibeads-creatives',false,3145728,array['image/jpeg'])
on conflict (id) do nothing;
do $$ begin
 if not exists(select 1 from storage.buckets where id='vibeads-creatives' and not public and file_size_limit=3145728 and allowed_mime_types=array['image/jpeg']) then
  raise exception 'Unexpected VibeAds creative bucket configuration';
 end if;
end $$;

-- access: service-only public.vibeads_pilot_feedback
-- authorization-test: public.vibeads_pilot_feedback scripts/test-v3-ads-intelligence.mjs
create table public.vibeads_pilot_feedback (
 campaign_id uuid not null references public.vibeads_campaigns(id) on delete cascade,
 viewer_id uuid not null references public.profiles(id) on delete cascade,
 reason text check (reason in ('misleading','inappropriate','unsafe','other')),
 created_at timestamptz not null default now(),
 primary key(campaign_id,viewer_id)
);
alter table public.vibeads_pilot_feedback enable row level security;
revoke all on public.vibeads_pilot_feedback from public,anon,authenticated,service_role;

-- Legacy free-form creative is not a deliverable image-backed campaign.
create function public.vibeads_pilot_creative(p_value text,p_owner uuid)
returns jsonb language plpgsql immutable set search_path='' as $$
declare v jsonb; k text;
begin
 begin v:=p_value::jsonb; exception when invalid_text_representation then return null; end;
 if jsonb_typeof(v) is distinct from 'object' or v->'version' is distinct from '1'::jsonb or v->'permissionConfirmed' is distinct from 'true'::jsonb then return null; end if;
 if exists(select 1 from jsonb_object_keys(v) key where key not in ('version','permissionConfirmed','advertiser','body','phone','cta','imagePath')) then return null; end if;
 foreach k in array array['advertiser','body','phone','cta','imagePath'] loop
  if jsonb_typeof(v->k) is distinct from 'string' then return null; end if;
 end loop;
 if char_length(btrim(v->>'advertiser')) not between 2 and 70
 or char_length(btrim(v->>'body')) not between 1 and 500
 or char_length(btrim(v->>'cta')) not between 2 and 28
 or (v->>'phone') !~ '^[1-9][0-9]{7,14}$'
 or (v->>'imagePath') !~ ('^'||p_owner::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') then return null; end if;
 return v;
end $$;
revoke all on function public.vibeads_pilot_creative(text,uuid) from public,anon,authenticated,service_role;


-- The browser's stable request UUID protects against duplicate draft creation.
-- Existing management remains the authoritative create implementation.
alter table public.vibeads_campaigns add column pilot_request_id uuid;
create unique index vibeads_pilot_request_unique on public.vibeads_campaigns(owner_id,pilot_request_id) where pilot_request_id is not null;
create function public.vibeads_pilot_create(p_request_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c public.vibeads_campaigns%rowtype; v jsonb; result jsonb;
begin
 if u is null or not coalesce(public.mini_verified_adult(u),false) then raise exception 'Verified adult advertiser required' using errcode='42501';end if;
 if p_request_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>10000 then raise exception 'Invalid campaign request' using errcode='22023';end if;
 v:=public.vibeads_pilot_creative(p_payload->>'creative',u);
 if v is null or v->>'imagePath' is distinct from (u::text||'/'||p_request_id::text||'.jpg') or not exists(select 1 from storage.objects o where o.bucket_id='vibeads-creatives' and o.name=v->>'imagePath') then
  raise exception 'Valid image-backed campaign required' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text||':'||p_request_id::text,0));
 select * into c from public.vibeads_campaigns where owner_id=u and pilot_request_id=p_request_id for update;
 if found then
  if c.title is distinct from p_payload->>'title' or c.objective is distinct from p_payload->>'objective' or c.audience is distinct from coalesce(p_payload->'audience','{}') or c.creative is distinct from p_payload->>'creative' or c.starts_at is distinct from (p_payload->>'startsAt')::timestamptz or c.ends_at is distinct from (p_payload->>'endsAt')::timestamptz then
   raise exception 'Campaign request already used for different content' using errcode='22023';
  end if;
  return to_jsonb(c);
 end if;
 result:=public.vibeads_manage('create',null,p_payload);
 update public.vibeads_campaigns set pilot_request_id=p_request_id where id=(result->>'id')::uuid and owner_id=u returning to_jsonb(vibeads_campaigns) into result;
 return result;
end $$;
revoke all on function public.vibeads_pilot_create(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_pilot_create(uuid,jsonb) to authenticated;

create function public.vibeads_pilot_delivery(p_viewer uuid,p_id uuid default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select case when p_viewer is null or not coalesce(public.mini_verified_adult(p_viewer),false) then '[]'::jsonb else
 coalesce((select jsonb_agg(to_jsonb(q) order by q.starts_at,q.id) from (
  select c.id,c.owner_id,c.title,c.starts_at,c.ends_at,public.vibeads_pilot_creative(c.creative,c.owner_id) as creative
  from public.vibeads_campaigns c
  where (p_id is null or c.id=p_id)
   and c.pilot_request_id is not null
   and public.vibeads_eligible(c.id)
   and coalesce(public.mini_verified_adult(c.owner_id),false)
   and public.vibeads_pilot_creative(c.creative,c.owner_id) is not null
   and exists(select 1 from storage.objects o where o.bucket_id='vibeads-creatives' and o.name=public.vibeads_pilot_creative(c.creative,c.owner_id)->>'imagePath')
   and not exists(select 1 from public.vibeads_pilot_feedback f where f.viewer_id=p_viewer and f.campaign_id=c.id)
  order by c.starts_at,c.id limit 10
 ) q),'[]'::jsonb) end
$$;
revoke all on function public.vibeads_pilot_delivery(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_pilot_delivery(uuid,uuid) to service_role;

-- Explicit founder review, using existing HQ membership and audit authority.
create function public.vibeads_pilot_review(p_actor uuid,p_id uuid,p_decision text,p_note text)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.vibeads_campaigns%rowtype; v jsonb;
begin
 if not public.mini_active_account(p_actor) or not exists(select 1 from public.hq_human_members m where m.profile_id=p_actor and m.role='founder' and m.status='active' and (m.access_expires_at is null or m.access_expires_at>now())) then
  raise exception 'Founder authority required' using errcode='42501';
 end if;
 select * into c from public.vibeads_campaigns where id=p_id and status='pending' and ends_at>now() for update;
 if not found then return false; end if;
 if p_decision='approved' then
  v:=public.vibeads_pilot_creative(c.creative,c.owner_id);
  if c.pilot_request_id is null or v is null or not coalesce(public.mini_verified_adult(c.owner_id),false) or not exists(select 1 from storage.objects o where o.bucket_id='vibeads-creatives' and o.name=v->>'imagePath') then
   raise exception 'Valid image-backed campaign required' using errcode='22023';
  end if;
 end if;
 if not public.vibeads_review(p_id,p_decision,p_note) then return false; end if;
 insert into public.hq_human_audit_log(actor_id,target_id,action,before_state,after_state,source)
 values(p_actor,c.owner_id,'vibeads.campaign.review',jsonb_build_object('campaign_id',p_id,'status','pending'),jsonb_build_object('campaign_id',p_id,'status',p_decision,'note',btrim(p_note)),'human');
 return true;
end $$;
revoke all on function public.vibeads_pilot_review(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_pilot_review(uuid,uuid,text,text) to service_role;

-- Hide/report is a viewer-controlled preference, not a ranking or tracking receipt.
create function public.vibeads_pilot_hide(p_viewer uuid,p_id uuid,p_reason text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_viewer is null or not coalesce(public.mini_verified_adult(p_viewer),false) or not public.vibeads_eligible(p_id) then
  raise exception 'Advertisement unavailable' using errcode='42501';
 end if;
 if p_reason is not null and p_reason not in ('misleading','inappropriate','unsafe','other') then
  raise exception 'Invalid reason' using errcode='22023';
 end if;
 insert into public.vibeads_pilot_feedback(campaign_id,viewer_id,reason) values(p_id,p_viewer,p_reason)
 on conflict(campaign_id,viewer_id) do update set reason=coalesce(public.vibeads_pilot_feedback.reason,excluded.reason);
 return true;
end $$;
revoke all on function public.vibeads_pilot_hide(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_pilot_hide(uuid,uuid,text) to service_role;
