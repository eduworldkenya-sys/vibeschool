-- VibeAds management only. No delivery, billing or payment activation.
-- access: service-only public.vibeads_campaigns
-- authorization-test: public.vibeads_campaigns scripts/test-v3-ads-intelligence.mjs
create table public.vibeads_campaigns (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 3 and 120),
 objective text not null check (objective in ('awareness','engagement','conversion')),
 audience jsonb not null default '{}' check (jsonb_typeof(audience)='object' and pg_column_size(audience)<=2048),
 creative text not null check (char_length(btrim(creative)) between 1 and 4000),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 status text not null default 'draft' check (status in ('draft','pending','approved','rejected','paused','cancelled')),
 review_note text,
 reviewed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check (ends_at>starts_at)
);
alter table public.vibeads_campaigns enable row level security;
revoke all on public.vibeads_campaigns from public,anon,authenticated,service_role;
create index vibeads_owner_idx on public.vibeads_campaigns(owner_id,updated_at desc);
-- access: service-only public.vibeads_events
-- authorization-test: public.vibeads_events scripts/test-v3-ads-intelligence.mjs
create table public.vibeads_events (
 campaign_id uuid not null references public.vibeads_campaigns(id) on delete cascade,
 event_id uuid not null,
 kind text not null check (kind in ('impression','engagement','conversion')),
 created_at timestamptz not null default now(),
 primary key(campaign_id,event_id)
);
alter table public.vibeads_events enable row level security;
revoke all on public.vibeads_events from public,anon,authenticated,service_role;

create function public.vibeads_manage(p_action text,p_id uuid default null,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); c public.vibeads_campaigns%rowtype; a jsonb; result jsonb;
begin
 if u is null or not public.mini_active_account(u) then raise exception 'Account required' using errcode='42501'; end if;
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>10000 then raise exception 'Invalid payload' using errcode='22023'; end if;
 if p_action='list' then
  select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc),'[]') into result from (select * from public.vibeads_campaigns where owner_id=u order by updated_at desc limit 100) q;
  return result;
 end if;
 if p_action in ('create','edit') then
  a:=coalesce(p_payload->'audience','{}');
  -- Only contextual preferences, never personal attributes or behavioural targeting.
  if jsonb_typeof(a)<>'object' or exists(select 1 from jsonb_each(a) j where j.key not in ('topic','language') or jsonb_typeof(j.value)<>'string' or char_length(j.value#>>'{}')>60) then raise exception 'Invalid audience' using errcode='22023'; end if;
  if p_action='create' then
   insert into public.vibeads_campaigns(owner_id,title,objective,audience,creative,starts_at,ends_at)
   values(u,p_payload->>'title',p_payload->>'objective',a,p_payload->>'creative',(p_payload->>'startsAt')::timestamptz,(p_payload->>'endsAt')::timestamptz) returning * into c;
   return to_jsonb(c);
  end if;
 end if;
 select * into c from public.vibeads_campaigns where id=p_id and owner_id=u for update;
 if not found then raise exception 'Campaign unavailable' using errcode='42501'; end if;
 if p_action='get' then return to_jsonb(c);
 elsif p_action='analytics' then
  select jsonb_build_object('impressions',count(*) filter(where kind='impression'),'engagements',count(*) filter(where kind='engagement'),'conversions',count(*) filter(where kind='conversion')) into result from public.vibeads_events where campaign_id=c.id; return result;
 elsif p_action='edit' and c.status in ('draft','rejected','approved','paused') then
  update public.vibeads_campaigns set title=p_payload->>'title',objective=p_payload->>'objective',audience=a,creative=p_payload->>'creative',starts_at=(p_payload->>'startsAt')::timestamptz,ends_at=(p_payload->>'endsAt')::timestamptz,status='draft',review_note=null,reviewed_at=null,updated_at=now() where id=c.id returning * into c;
 elsif p_action='submit' and c.status in ('draft','rejected') and c.ends_at>now() then
  update public.vibeads_campaigns set status='pending',review_note=null,reviewed_at=null,updated_at=now() where id=c.id returning * into c;
 elsif p_action='pause' and c.status='approved' then
  update public.vibeads_campaigns set status='paused',updated_at=now() where id=c.id returning * into c;
 elsif p_action='resume' and c.status='paused' and c.ends_at>now() then
  update public.vibeads_campaigns set status='approved',updated_at=now() where id=c.id returning * into c;
 elsif p_action='cancel' and c.status<>'cancelled' then
  update public.vibeads_campaigns set status='cancelled',updated_at=now() where id=c.id returning * into c;
 else raise exception 'Invalid transition' using errcode='22023'; end if;
 return to_jsonb(c);
end $$;
revoke all on function public.vibeads_manage(text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_manage(text,uuid,jsonb) to authenticated;

-- Moderation is an internal service operation, not an advertiser capability.
create function public.vibeads_review(p_id uuid,p_decision text,p_note text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_decision not in ('approved','rejected') or p_decision is null or char_length(btrim(coalesce(p_note,''))) not between 3 and 1000 then raise exception 'Invalid review' using errcode='22023'; end if;
 update public.vibeads_campaigns set status=p_decision,review_note=btrim(p_note),reviewed_at=now(),updated_at=now() where id=p_id and status='pending' and ends_at>now();
 return found;
end $$;
revoke all on function public.vibeads_review(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_review(uuid,text,text) to service_role;

-- Eligibility predicate only. No public feed, scheduler, delivery or billing.
create function public.vibeads_eligible(p_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.vibeads_campaigns c where c.id=p_id and c.status='approved' and c.starts_at<=now() and c.ends_at>now() and public.mini_active_account(c.owner_id))
$$;
revoke all on function public.vibeads_eligible(uuid) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_eligible(uuid) to service_role;

-- Reserved trusted ingestion contract; nothing invokes it in production.
create function public.vibeads_record_event(p_id uuid,p_event uuid,p_kind text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.vibeads_campaigns where id=p_id for update;
 if not public.vibeads_eligible(p_id) then return false; end if;
 insert into public.vibeads_events(campaign_id,event_id,kind) values(p_id,p_event,p_kind) on conflict do nothing;
 return found;
end $$;
revoke all on function public.vibeads_record_event(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.vibeads_record_event(uuid,uuid,text) to service_role;


create function public.vibeads_review_queue()
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at),'[]') from (select * from public.vibeads_campaigns where status='pending' and ends_at>now() order by updated_at limit 100) q
$$;
revoke all on function public.vibeads_review_queue() from public,anon,authenticated,service_role;
grant execute on function public.vibeads_review_queue() to service_role;
