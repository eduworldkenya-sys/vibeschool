-- authorization-test: public.pro_request_resolution
-- VibeRequests extends the canonical moderated Mini request and response lifecycle.
-- It does not duplicate request content, interests, moderation, identity or publications.
create table public.pro_request_resolution (
 request_id uuid primary key references public.mini_requests(id) on delete cascade,
 state text not null check (state in ('closed','fulfilled')),
 accepted_mini_id uuid references public.mini_lessons(id) on delete cascade,
 updated_at timestamptz not null default now(),
 check ((state='fulfilled')=(accepted_mini_id is not null))
);
alter table public.pro_request_resolution enable row level security;
revoke all on public.pro_request_resolution from public, anon, authenticated;
grant select,delete on public.pro_request_resolution to authenticated;
grant insert(request_id,state,accepted_mini_id),update(state,accepted_mini_id) on public.pro_request_resolution to authenticated;
create policy pro_request_resolution_owner_read on public.pro_request_resolution for select to authenticated
 using (exists(select 1 from public.mini_requests r where r.id=request_id and r.requester_id=(select auth.uid())));
create policy pro_request_resolution_owner_insert on public.pro_request_resolution for insert to authenticated
 with check (public.mini_active_account((select auth.uid())) and exists(select 1 from public.mini_requests r where r.id=request_id and r.requester_id=(select auth.uid())));
create policy pro_request_resolution_owner_update on public.pro_request_resolution for update to authenticated
 using (public.mini_active_account((select auth.uid())) and exists(select 1 from public.mini_requests r where r.id=request_id and r.requester_id=(select auth.uid())))
 with check (public.mini_active_account((select auth.uid())) and exists(select 1 from public.mini_requests r where r.id=request_id and r.requester_id=(select auth.uid())));
create policy pro_request_resolution_owner_delete on public.pro_request_resolution for delete to authenticated
 using (public.mini_active_account((select auth.uid())) and exists(select 1 from public.mini_requests r where r.id=request_id and r.requester_id=(select auth.uid())));

create function public.pro_request_resolution_guard() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
 if new.state='fulfilled' and not exists (
  select 1 from public.mini_lessons m
  where m.id=new.accepted_mini_id and m.request_id=new.request_id
    and m.status='approved' and public.mini_creator_public(m.creator_id)
 ) then raise exception 'Choose an approved response to this request' using errcode='42501'; end if;
 if new.state='fulfilled' and not public.mini_request_available(new.request_id)
 then raise exception 'Request must be approved before fulfilment' using errcode='42501'; end if;
 new.updated_at=now();
 return new;
end $$;
revoke all on function public.pro_request_resolution_guard() from public, anon, authenticated;
create trigger pro_request_resolution_guard before insert or update on public.pro_request_resolution
 for each row execute function public.pro_request_resolution_guard();

-- Authenticated owner transition. Reopening removes the resolution, never the request.
create function public.pro_set_request_resolution(p_request uuid,p_state text,p_mini uuid default null)
returns text language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.uid()) is null or not public.mini_active_account((select auth.uid()))
 or not exists(select 1 from public.mini_requests r where r.id=p_request and r.requester_id=(select auth.uid()))
 then raise exception 'Request owner required' using errcode='42501'; end if;
 if p_state is null or p_state not in ('open','closed','fulfilled')
 or ((p_state='fulfilled') is distinct from (p_mini is not null))
 then raise exception 'Invalid resolution' using errcode='22023'; end if;
 if p_state='open' then
  delete from public.pro_request_resolution where request_id=p_request;
 else
  insert into public.pro_request_resolution(request_id,state,accepted_mini_id)
  values(p_request,p_state,p_mini)
  on conflict(request_id) do update set state=excluded.state,accepted_mini_id=excluded.accepted_mini_id;
 end if;
 return p_state;
end $$;
revoke all on function public.pro_set_request_resolution(uuid,text,uuid) from public, anon, authenticated;
grant execute on function public.pro_set_request_resolution(uuid,text,uuid) to authenticated;

-- Project only canonically approved requests. Revoked or hidden responses do not leak IDs.
create function public.pro_list_viberequests(p_limit integer default 40)
returns table(id uuid,question text,tags text[],supporters bigint,explanations bigint,created_at timestamptz,resolution text,accepted_mini_id uuid)
language sql stable security definer set search_path='' as $$
 select r.id,r.question,r.tags,r.supporters,r.explanations,r.created_at,
 case when x.state='closed' then 'closed' when m.id is not null then 'fulfilled' else 'open' end,
 m.id
 from public.mini_public_requests(p_limit) r
 left join public.pro_request_resolution x on x.request_id=r.id
 left join public.mini_lessons m on x.state='fulfilled' and m.id=x.accepted_mini_id
 and m.request_id=r.id and m.status='approved' and public.mini_creator_public(m.creator_id)
 order by r.created_at desc,r.id
$$;
revoke all on function public.pro_list_viberequests(integer) from public, anon, authenticated;
grant execute on function public.pro_list_viberequests(integer) to anon, authenticated;

create function public.pro_list_viberequest_responses(p_request uuid,p_limit integer default 40,p_offset integer default 0)
returns table(id uuid,title text,published_at timestamptz)
language sql stable security definer set search_path='' as $$
 select m.id,m.title,m.published_at
 from public.mini_lessons m
 where public.mini_request_available(p_request) and m.request_id=p_request
 and m.status='approved' and public.mini_creator_public(m.creator_id)
 order by m.published_at desc nulls last,m.id
 limit least(greatest(coalesce(p_limit,40),1),100) offset least(greatest(coalesce(p_offset,0),0),10000)
$$;
revoke all on function public.pro_list_viberequest_responses(uuid,integer,integer) from public, anon, authenticated;
grant execute on function public.pro_list_viberequest_responses(uuid,integer,integer) to anon, authenticated;

-- The canonical owner list preserves moderation status independently of resolution.
create function public.pro_my_viberequests(p_limit integer default 30)
returns table(id uuid,question text,tags text[],status text,explanations bigint,created_at timestamptz,resolution text,accepted_mini_id uuid)
language sql stable security invoker set search_path='' as $$
 select r.id,r.question,r.tags,r.status,r.explanations,r.created_at,
 case when x.state='closed' then 'closed' when m.id is not null then 'fulfilled' else 'open' end,
 m.id
 from public.mini_my_requests(p_limit) r
 left join public.pro_request_resolution x on x.request_id=r.id
 left join public.mini_lessons m on r.status='approved' and x.state='fulfilled'
 and m.id=x.accepted_mini_id and m.request_id=r.id and m.status='approved' and public.mini_creator_public(m.creator_id)
 order by r.created_at desc,r.id
$$;
revoke all on function public.pro_my_viberequests(integer) from public, anon, authenticated;
grant execute on function public.pro_my_viberequests(integer) to authenticated;

-- Serialize resolution changes and response admission on the same request key.
-- This leaves the legacy moderation and read visibility predicates unchanged.
create function public.pro_request_resolution_lock() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
   'pro_request_admission:' || (case when tg_op='DELETE' then old.request_id else new.request_id end)::text,0));
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.pro_request_resolution_lock() from public, anon, authenticated;
create trigger a_pro_request_resolution_lock before insert or update or delete
 on public.pro_request_resolution for each row execute function public.pro_request_resolution_lock();

-- Run at the canonical Mini write boundary, including trusted moderation updates.
-- Definer is restricted to an internal trigger, so a responder cannot bypass owner-only resolution RLS.
create function public.pro_guard_request_response_admission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.request_id is null then return new; end if;
 if tg_op='UPDATE' then
   if new.request_id is not distinct from old.request_id
      and not (new.status in ('pending','approved') and new.status is distinct from old.status) then
     return new;
   end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
   'pro_request_admission:' || new.request_id::text,0));
 if exists (
  select 1 from public.pro_request_resolution x
  where x.request_id=new.request_id
   and (x.state='closed' or (x.state='fulfilled' and exists (
    select 1 from public.mini_lessons m where m.id=x.accepted_mini_id
      and m.request_id=x.request_id and m.status='approved'
      and public.mini_creator_public(m.creator_id))))
 ) then raise exception 'Request is closed to new responses' using errcode='42501'; end if;
 return new;
end $$;
revoke all on function public.pro_guard_request_response_admission() from public, anon, authenticated;
create trigger pro_guard_request_response_admission before insert or update on public.mini_lessons
 for each row execute function public.pro_guard_request_response_admission();
