-- authorization-test: public.vibezone_opportunities
-- VibeZone uses one owner-controlled opportunity authority for all five
-- opportunity kinds. School employment, class assignments, and private
-- creator workspaces remain in their existing systems.
begin;

create table if not exists public.vibezone_opportunities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('job','project','service','internship','consultation')),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  details text not null check (char_length(btrim(details)) between 1 and 1200),
  expertise text not null default '' check (char_length(expertise) <= 80),
  status text not null default 'draft' check (status in ('draft','published','closed')),
  client_request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  closed_at timestamptz,
  constraint vibezone_opportunities_lifecycle_ck check (
    (status = 'draft' and published_at is null and closed_at is null) or
    (status = 'published' and published_at is not null and closed_at is null) or
    (status = 'closed' and published_at is not null and closed_at is not null)
  )
);

create index if not exists vibezone_opportunities_discovery_idx
  on public.vibezone_opportunities (published_at desc, id)
  where status = 'published';
create index if not exists vibezone_opportunities_owner_idx
  on public.vibezone_opportunities (owner_id, updated_at desc);
create unique index if not exists vibezone_opportunities_request_unique
  on public.vibezone_opportunities (owner_id, client_request_id)
  where client_request_id is not null;

create or replace function public.set_vibezone_opportunity_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.set_vibezone_opportunity_updated_at() from public, anon, authenticated;
drop trigger if exists vibezone_opportunity_updated_at on public.vibezone_opportunities;
create trigger vibezone_opportunity_updated_at
before update on public.vibezone_opportunities
for each row execute function public.set_vibezone_opportunity_updated_at();

alter table public.vibezone_opportunities enable row level security;
revoke all on public.vibezone_opportunities from public, anon, authenticated;
drop policy if exists vibezone_opportunities_public_or_owner_read on public.vibezone_opportunities;
create policy vibezone_opportunities_public_or_owner_read
  on public.vibezone_opportunities for select to anon, authenticated
  using (status = 'published' or owner_id = auth.uid());
drop policy if exists vibezone_opportunities_owner_insert on public.vibezone_opportunities;
create policy vibezone_opportunities_owner_insert
  on public.vibezone_opportunities for insert to authenticated
  with check (owner_id = auth.uid() and status = 'draft');
drop policy if exists vibezone_opportunities_owner_update on public.vibezone_opportunities;
create policy vibezone_opportunities_owner_update
  on public.vibezone_opportunities for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- Reuse the canonical personal workspace for saves. This is a typed extension
-- to its existing save/bookmark records, not a second saved-items authority.
alter table public.vibe_workspace_items
  drop constraint if exists vibe_workspace_items_item_type_check;
alter table public.vibe_workspace_items
  add constraint vibe_workspace_items_item_type_check check (item_type in (
    'publication_save','bookmark','highlight','note','definition','vocabulary','formula',
    'vibezone_opportunity_save'
  ));
alter table public.vibe_workspace_items
  drop constraint if exists vibe_workspace_items_vibezone_save_scope_check;
alter table public.vibe_workspace_items
  add constraint vibe_workspace_items_vibezone_save_scope_check check (
    item_type <> 'vibezone_opportunity_save' or (
      publication_id is null and chapter_id is null and
      jsonb_typeof(payload) = 'object' and
      coalesce(payload->>'opportunity_id','') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  );
create unique index if not exists vibe_workspace_opportunity_save_unique
  on public.vibe_workspace_items (viewer_id, (payload->>'opportunity_id'))
  where item_type = 'vibezone_opportunity_save';

-- The existing restrictive post-secondary rule remains in force for every
-- publication-backed item. Opportunity saves have no publication reference.
drop policy if exists post_secondary_public_mute on public.vibe_workspace_items;
create policy post_secondary_public_mute on public.vibe_workspace_items
  as restrictive for all to authenticated
  using (
    (item_type = 'vibezone_opportunity_save' and publication_id is null and chapter_id is null)
    or public.post_secondary_publication_visible(publication_id)
  )
  with check (
    (item_type = 'vibezone_opportunity_save' and publication_id is null and chapter_id is null)
    or public.post_secondary_publication_visible(publication_id)
  );

create or replace function private.vibezone_v3_account_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user_id is not null
    and p_user_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      join public.vs_identities i on i.auth_user_id = p.id and i.kind = 'person'
      where p.id = p_user_id and p.account_status::text = 'active'
        and not coalesce(p.is_anonymized, false)
    )
    and exists (
      select 1 from auth.identities ai
      where ai.user_id = p_user_id and ai.provider = 'google'
        and lower(coalesce(ai.identity_data->>'email_verified','false')) = 'true'
    );
$$;
revoke all on function private.vibezone_v3_account_active(uuid) from public, anon, authenticated;

create or replace function public.vibezone_list_opportunities(
  p_kind text default null,
  p_query text default '',
  p_limit integer default 30,
  p_offset integer default 0
)
returns table (
  id uuid, kind text, title text, details text, expertise text,
  owner_username text, status text, created_at timestamptz, updated_at timestamptz,
  published_at timestamptz, is_owner boolean, is_saved boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare v_kind text := nullif(lower(btrim(coalesce(p_kind,''))), '');
        v_query text := lower(left(btrim(coalesce(p_query,'')), 80));
        v_actor uuid := auth.uid();
begin
  if v_kind is not null and v_kind not in ('job','project','service','internship','consultation') then
    raise exception 'Invalid opportunity kind' using errcode='22023';
  end if;
  return query
  select o.id, o.kind, o.title, o.details, o.expertise, i.username, o.status,
    o.created_at, o.updated_at, o.published_at, o.owner_id = v_actor,
    exists (
      select 1 from public.vibe_workspace_items w
      where w.viewer_id = v_actor and w.item_type = 'vibezone_opportunity_save'
        and w.payload->>'opportunity_id' = o.id::text
    )
  from public.vibezone_opportunities o
  left join public.vs_identities i on i.auth_user_id = o.owner_id and i.kind = 'person'
  where (o.status = 'published' or (v_actor is not null and o.owner_id = v_actor))
    and (v_kind is null or o.kind = v_kind)
    and (v_query = '' or position(v_query in lower(o.title || ' ' || o.details || ' ' || o.expertise)) > 0)
  order by (o.owner_id = v_actor) desc, coalesce(o.published_at, o.updated_at) desc, o.id
  limit least(greatest(coalesce(p_limit,30),1),100)
  offset greatest(coalesce(p_offset,0),0);
end;
$$;
revoke all on function public.vibezone_list_opportunities(text,text,integer,integer) from public;
grant execute on function public.vibezone_list_opportunities(text,text,integer,integer) to anon, authenticated;

create or replace function public.vibezone_create_opportunity(
  p_expected_owner_id uuid, p_request_id uuid, p_kind text, p_title text, p_details text,
  p_expertise text default '', p_publish boolean default false, p_confirmed boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_kind text := lower(btrim(coalesce(p_kind,'')));
        v_title text := btrim(coalesce(p_title,''));
        v_details text := btrim(coalesce(p_details,''));
        v_expertise text := btrim(coalesce(p_expertise,'')); v_id uuid;
        v_username text;
begin
  if not private.vibezone_v3_account_active(v_user) or p_expected_owner_id is distinct from v_user then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  if p_request_id is null or v_kind not in ('job','project','service','internship','consultation')
    or char_length(v_title) not between 1 and 100
    or char_length(v_details) not between 1 and 1200
    or char_length(v_expertise) > 80 then
    raise exception 'Invalid opportunity fields' using errcode='22023';
  end if;
  if coalesce(p_publish,false) and not coalesce(p_confirmed,false) then
    raise exception 'Publishing confirmation required' using errcode='42501';
  end if;
  if coalesce(p_publish,false) then
    if (v_title || ' ' || v_details || ' ' || v_expertise) ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
      or (v_title || ' ' || v_details || ' ' || v_expertise) ~* '\+?[0-9][0-9 ()-]{7,}[0-9]'
      or (v_title || ' ' || v_details || ' ' || v_expertise) ~* '-?[0-9]{1,3}\.[0-9]{3,}\s*[,/]\s*-?[0-9]{1,3}\.[0-9]{3,}' then
      raise exception 'Remove email, phone, or precise coordinates before publishing' using errcode='22023';
    end if;
    select username into v_username from public.vs_identities where auth_user_id = v_user and kind = 'person';
    if v_username is null then raise exception 'A canonical username is required to publish' using errcode='23514'; end if;
  end if;
  insert into public.vibezone_opportunities(owner_id,kind,title,details,expertise,status,published_at,client_request_id)
  values(v_user,v_kind,v_title,v_details,v_expertise,
    case when coalesce(p_publish,false) then 'published' else 'draft' end,
    case when coalesce(p_publish,false) then now() else null end, p_request_id)
  on conflict (owner_id,client_request_id) where client_request_id is not null do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.vibezone_opportunities
      where owner_id=v_user and client_request_id=p_request_id
        and kind=v_kind and title=v_title and details=v_details and expertise=v_expertise
        and status=case when coalesce(p_publish,false) then 'published' else 'draft' end;
    if v_id is null then raise exception 'Request key already used for a different opportunity' using errcode='23505'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.vibezone_create_opportunity(uuid,uuid,text,text,text,text,boolean,boolean) from public, anon;
grant execute on function public.vibezone_create_opportunity(uuid,uuid,text,text,text,text,boolean,boolean) to authenticated;

create or replace function public.vibezone_update_opportunity(
  p_expected_owner_id uuid, p_id uuid, p_kind text, p_title text, p_details text, p_expertise text
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_kind text := lower(btrim(coalesce(p_kind,'')));
        v_title text := btrim(coalesce(p_title,''));
        v_details text := btrim(coalesce(p_details,''));
        v_expertise text := btrim(coalesce(p_expertise,'')); v_status text;
begin
  if not private.vibezone_v3_account_active(v_user) or p_expected_owner_id is distinct from v_user then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  if p_id is null or v_kind not in ('job','project','service','internship','consultation')
    or char_length(v_title) not between 1 and 100
    or char_length(v_details) not between 1 and 1200
    or char_length(v_expertise) > 80 then
    raise exception 'Invalid opportunity fields' using errcode='22023';
  end if;
  select status into v_status from public.vibezone_opportunities where id=p_id and owner_id=v_user for update;
  if not found then raise exception 'Opportunity unavailable' using errcode='42501'; end if;
  if v_status = 'published' and (
    (v_title || ' ' || v_details || ' ' || v_expertise) ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
    or (v_title || ' ' || v_details || ' ' || v_expertise) ~* '\+?[0-9][0-9 ()-]{7,}[0-9]'
    or (v_title || ' ' || v_details || ' ' || v_expertise) ~* '-?[0-9]{1,3}\.[0-9]{3,}\s*[,/]\s*-?[0-9]{1,3}\.[0-9]{3,}'
  ) then raise exception 'Remove email, phone, or precise coordinates before publishing' using errcode='22023'; end if;
  update public.vibezone_opportunities set kind=v_kind,title=v_title,details=v_details,expertise=v_expertise
  where id=p_id and owner_id=v_user;
  return true;
end;
$$;
revoke all on function public.vibezone_update_opportunity(uuid,uuid,text,text,text,text) from public, anon;
grant execute on function public.vibezone_update_opportunity(uuid,uuid,text,text,text,text) to authenticated;

create or replace function public.vibezone_publish_opportunity(
  p_expected_owner_id uuid, p_id uuid, p_confirmed boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_owner uuid; v_username text; v_text text; v_status text;
begin
  if not private.vibezone_v3_account_active(v_user) or p_expected_owner_id is distinct from v_user then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  if not coalesce(p_confirmed,false) then raise exception 'Publishing confirmation required' using errcode='42501'; end if;
  select o.owner_id, i.username, o.title || ' ' || o.details || ' ' || o.expertise, o.status
    into v_owner,v_username,v_text,v_status
    from public.vibezone_opportunities o
    left join public.vs_identities i on i.auth_user_id=o.owner_id and i.kind='person'
    where o.id=p_id for update of o;
  if v_owner is distinct from v_user then raise exception 'Opportunity unavailable' using errcode='42501'; end if;
  if v_status = 'published' then return true; end if;
  if v_status <> 'draft' then raise exception 'Only a draft opportunity can be published' using errcode='23514'; end if;
  if v_username is null then raise exception 'A canonical username is required to publish' using errcode='23514'; end if;
  if v_text ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
    or v_text ~* '\+?[0-9][0-9 ()-]{7,}[0-9]'
    or v_text ~* '-?[0-9]{1,3}\.[0-9]{3,}\s*[,/]\s*-?[0-9]{1,3}\.[0-9]{3,}' then
    raise exception 'Remove email, phone, or precise coordinates before publishing' using errcode='22023';
  end if;
  update public.vibezone_opportunities set status='published',published_at=now(),closed_at=null
    where id=p_id and owner_id=v_user and status='draft';
  if not found then raise exception 'Opportunity changed before publishing' using errcode='40001'; end if;
  return true;
end;
$$;
revoke all on function public.vibezone_publish_opportunity(uuid,uuid,boolean) from public, anon;
grant execute on function public.vibezone_publish_opportunity(uuid,uuid,boolean) to authenticated;

create or replace function public.vibezone_close_opportunity(
  p_expected_owner_id uuid, p_id uuid, p_confirmed boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_owner uuid; v_status text;
begin
  if not private.vibezone_v3_account_active(v_user) or p_expected_owner_id is distinct from v_user then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  if not coalesce(p_confirmed,false) then raise exception 'Closing confirmation required' using errcode='42501'; end if;
  select owner_id,status into v_owner,v_status from public.vibezone_opportunities where id=p_id for update;
  if v_owner is distinct from v_user then raise exception 'Opportunity unavailable' using errcode='42501'; end if;
  if v_status = 'closed' then return true; end if;
  if v_status <> 'published' then raise exception 'Only a published opportunity can be closed' using errcode='23514'; end if;
  update public.vibezone_opportunities set status='closed',closed_at=now()
    where id=p_id and owner_id=v_user and status='published';
  return true;
end;
$$;
revoke all on function public.vibezone_close_opportunity(uuid,uuid,boolean) from public, anon;
grant execute on function public.vibezone_close_opportunity(uuid,uuid,boolean) to authenticated;

create or replace function public.vibezone_set_opportunity_saved(p_opportunity_id uuid, p_saved boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if not private.vibezone_v3_account_active(v_user) then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  if p_opportunity_id is null then raise exception 'Opportunity unavailable' using errcode='22023'; end if;
  if coalesce(p_saved,false) then
    if not exists(select 1 from public.vibezone_opportunities o
      where o.id=p_opportunity_id and o.status='published' and o.owner_id<>v_user) then
      raise exception 'Opportunity unavailable' using errcode='42501';
    end if;
    insert into public.vibe_workspace_items(viewer_id,item_type,publication_id,chapter_id,payload)
    values(v_user,'vibezone_opportunity_save',null,null,jsonb_build_object('opportunity_id',p_opportunity_id::text))
    on conflict do nothing;
  else
    delete from public.vibe_workspace_items w
      where w.viewer_id=v_user and w.item_type='vibezone_opportunity_save'
        and w.payload->>'opportunity_id'=p_opportunity_id::text;
  end if;
  return coalesce(p_saved,false);
end;
$$;
revoke all on function public.vibezone_set_opportunity_saved(uuid,boolean) from public, anon;
grant execute on function public.vibezone_set_opportunity_saved(uuid,boolean) to authenticated;

create or replace function public.vibezone_list_saved_opportunities(p_limit integer default 100, p_offset integer default 0)
returns table (
  id uuid, kind text, title text, details text, expertise text,
  owner_username text, status text, created_at timestamptz, updated_at timestamptz,
  published_at timestamptz, is_owner boolean, is_saved boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := auth.uid();
begin
  if not private.vibezone_v3_account_active(v_user) then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  return query
  select o.id,o.kind,o.title,o.details,o.expertise,i.username,o.status,o.created_at,o.updated_at,o.published_at,
    o.owner_id=v_user,true
  from public.vibe_workspace_items w
  join public.vibezone_opportunities o on o.id::text=w.payload->>'opportunity_id'
  left join public.vs_identities i on i.auth_user_id=o.owner_id and i.kind='person'
  where w.viewer_id=v_user and w.item_type='vibezone_opportunity_save'
    and o.status='published' and o.owner_id<>v_user
  order by w.updated_at desc,o.id
  limit least(greatest(coalesce(p_limit,100),1),100)
  offset greatest(coalesce(p_offset,0),0);
end;
$$;
revoke all on function public.vibezone_list_saved_opportunities(integer,integer) from public, anon;
grant execute on function public.vibezone_list_saved_opportunities(integer,integer) to authenticated;

-- Extend the canonical VibeChat request path: a published opportunity is
-- explicit owner consent for a contact request. Existing adult, block, request
-- deduplication, and daily request limits remain enforced by VibeChat.
create or replace function public.vibechat_request_contact(p_handle text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_target uuid;
  v_existing uuid;
  v_request uuid;
  v_handle text := lower(trim(coalesce(p_handle,'')));
  v_username text := regexp_replace(lower(trim(coalesce(p_handle,''))),'^@','');
begin
  if v_user is null then raise exception 'Sign-in required' using errcode='28000'; end if;
  if v_handle !~ '^@[a-z0-9][a-z0-9._]{2,30}$' then
    raise exception 'Enter an exact VibeChat ID' using errcode='22023';
  end if;
  select p.id into v_target
  from public.profiles p
  left join public.vs_identities i on i.auth_user_id=p.id and i.kind='person'
  where p.id<>v_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
    and (
      (lower(p.vc_id)=v_handle and private.vibechat_contact_allowed(v_user,p.id))
      or (lower(i.username)=v_username
        and exists(select 1 from public.vibezone_opportunities o where o.owner_id=p.id and o.status='published')
        and private.vibechat_adult_discovery(v_user)
        and private.vibechat_adult_discovery(p.id)
        and not private.vibechat_pair_blocked(v_user,p.id))
    )
  limit 1;
  if v_target is null then raise exception 'This contact is not available' using errcode='42501'; end if;
  select r.id into v_existing from public.vibechat_contact_requests r
    where (r.requester_id=v_user and r.recipient_id=v_target)
       or (r.requester_id=v_target and r.recipient_id=v_user);
  if v_existing is not null then return v_existing; end if;
  if (select count(*) from public.vibechat_contact_requests r
      where r.requester_id=v_user and r.created_at>now()-interval '24 hours') >= 5 then
    raise exception 'Daily contact request limit reached' using errcode='42501';
  end if;
  insert into public.vibechat_contact_requests(requester_id,recipient_id)
    values(v_user,v_target) on conflict do nothing returning id into v_request;
  if v_request is null then
    select r.id into v_request from public.vibechat_contact_requests r
      where (r.requester_id=v_user and r.recipient_id=v_target)
         or (r.requester_id=v_target and r.recipient_id=v_user);
  end if;
  return v_request;
end;
$$;
revoke all on function public.vibechat_request_contact(text) from public, anon, authenticated;
grant execute on function public.vibechat_request_contact(text) to authenticated;

create or replace function public.vibechat_open_or_request_contact(p_handle text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid(); v_target uuid; v_thread uuid; v_request uuid; v_legacy text;
  v_username text; q text:=regexp_replace(lower(trim(coalesce(p_handle,''))),'^@','');
  v_opportunity_contact boolean;
begin
  if v_user is null then raise exception 'Sign in required' using errcode='28000'; end if;
  if q !~ '^[a-z0-9][a-z0-9._]{2,30}$' then raise exception 'Contact unavailable' using errcode='42501'; end if;
  select p.id,p.vc_id,i.username into v_target,v_legacy,v_username
  from public.profiles p
  left join public.vs_identities i on i.auth_user_id=p.id and i.kind='person'
  left join public.global_public_profiles g on g.profile_id=p.id and g.is_public
  where p.id<>v_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
    and (
      lower(p.vc_id)='@'||q or lower(g.username)=q
      or (lower(i.username)=q and (
        private.vibechat_direct_allowed(v_user,p.id)
        or exists(select 1 from public.vibezone_opportunities o where o.owner_id=p.id and o.status='published')
      ))
    )
  order by (lower(p.vc_id)='@'||q) desc nulls last limit 1;
  if v_target is null or private.vibechat_pair_blocked(v_user,v_target) then
    raise exception 'Contact unavailable' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(least(v_user,v_target)::text||':'||greatest(v_user,v_target)::text,0));
  select t.id into v_thread from public.vc_threads t
    where t.type='direct' and private.vc_user_is_thread_participant(t.id)
      and private.vibechat_room_peer('vc',t.id)=v_target
    order by t.created_at desc limit 1;
  if v_thread is not null then return v_thread; end if;
  if exists(select 1 from public.vibechat_contact_requests r where r.status='declined'
      and least(r.requester_id,r.recipient_id)=least(v_user,v_target)
      and greatest(r.requester_id,r.recipient_id)=greatest(v_user,v_target)) then
    raise exception 'Contact unavailable' using errcode='42501';
  end if;
  if private.vibechat_direct_allowed(v_user,v_target) then
    perform pg_advisory_xact_lock(hashtextextended('vibechat-open:'||v_user::text,0));
    if (select count(*) from public.vc_threads t where t.created_by=v_user and t.type='direct' and t.created_at>now()-interval '1 day')>=20 then
      raise exception 'New chat limit reached' using errcode='42501';
    end if;
    insert into public.vc_threads(school_id,type,created_by,context_tag,subject)
      values(null,'direct',v_user,'general','VibeChat') returning id into v_thread;
    insert into public.vc_participants(thread_id,profile_id,school_id)
      values(v_thread,v_user,null),(v_thread,v_target,null);
    insert into public.vibechat_contact_requests(requester_id,recipient_id,status,thread_id,responded_at)
      values(v_user,v_target,'accepted',v_thread,now()) on conflict do nothing;
    update public.vibechat_contact_requests r set status='accepted',thread_id=v_thread,responded_at=now()
      where r.status='pending' and least(r.requester_id,r.recipient_id)=least(v_user,v_target)
        and greatest(r.requester_id,r.recipient_id)=greatest(v_user,v_target);
    return v_thread;
  end if;
  select exists(select 1 from public.vibezone_opportunities o where o.owner_id=v_target and o.status='published')
    into v_opportunity_contact;
  if v_opportunity_contact and v_username is not null then
    v_request:=public.vibechat_request_contact('@'||v_username);
    select r.thread_id into v_thread from public.vibechat_contact_requests r
      where r.id=v_request and r.status='accepted'
        and private.vc_user_is_thread_participant(r.thread_id);
    return v_thread;
  end if;
  if v_legacy is null or not private.vibechat_contact_allowed(v_user,v_target)
      or exists(select 1 from public.profiles p where p.id=v_user and p.date_of_birth>current_date-interval '18 years')
      or exists(select 1 from public.students s where s.profile_id=v_user and s.deleted_at is null)
      or not exists(select 1 from public.profiles p where p.id=v_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false))
      or exists(select 1 from public.profiles p where p.id=v_target and p.date_of_birth>current_date-interval '18 years')
      or exists(select 1 from public.students s where s.profile_id=v_target and s.deleted_at is null) then
    raise exception 'Contact unavailable' using errcode='42501';
  end if;
  v_request:=public.vibechat_request_contact(v_legacy);
  select r.thread_id into v_thread from public.vibechat_contact_requests r
    where r.id=v_request and r.status='accepted'
      and private.vc_user_is_thread_participant(r.thread_id);
  return v_thread;
end;
$$;
revoke all on function public.vibechat_open_or_request_contact(text) from public, anon, authenticated;
grant execute on function public.vibechat_open_or_request_contact(text) to authenticated;

create or replace function public.vibezone_contact_opportunity(p_opportunity_id uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid:=auth.uid(); v_owner uuid; v_username text; v_thread uuid;
begin
  if not private.vibezone_v3_account_active(v_user) then
    raise exception 'Active VibeSchool Google account required' using errcode='42501';
  end if;
  select o.owner_id,i.username into v_owner,v_username
    from public.vibezone_opportunities o
    left join public.vs_identities i on i.auth_user_id=o.owner_id and i.kind='person'
    where o.id=p_opportunity_id and o.status='published';
  if v_owner is null or v_owner=v_user or v_username is null then
    raise exception 'Opportunity contact unavailable' using errcode='42501';
  end if;
  v_thread:=public.vibechat_open_or_request_contact('@'||v_username);
  return v_thread;
end;
$$;
revoke all on function public.vibezone_contact_opportunity(uuid) from public, anon;
grant execute on function public.vibezone_contact_opportunity(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
