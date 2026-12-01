-- authorization-test: public.pro_communities scripts/test-pro-vibecommunities-db.mjs
-- Verified-adult communities. Discussions are persistent group content, not a parallel realtime chat.
create table public.pro_communities (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 3 and 80),
 description text not null default '' check(char_length(description)<=500),
 discoverable boolean not null default false,
 archived boolean not null default false,
 created_at timestamptz not null default now(),
 check ((name||' '||description) !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+?254|0)[17][0-9]{8}|https?://|www\.')
);
-- authorization-test: public.pro_community_members scripts/test-pro-vibecommunities-db.mjs
create table public.pro_community_members (
 community_id uuid not null references public.pro_communities(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 role text not null default 'member' check(role in ('owner','moderator','member')),
 state text not null default 'pending' check(state in ('pending','active','removed')),
 created_at timestamptz not null default now(),
 primary key(community_id,user_id),
 check(role<>'owner' or state='active')
);
create index pro_community_members_user_idx on public.pro_community_members(user_id,state,community_id);
-- authorization-test: public.pro_community_posts scripts/test-pro-vibecommunities-db.mjs
create table public.pro_community_posts (
 id uuid primary key default gen_random_uuid(),
 community_id uuid not null references public.pro_communities(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 body text not null check(char_length(btrim(body)) between 1 and 4000),
 hidden boolean not null default false,
 created_at timestamptz not null default now(),
 check ((title||' '||body) !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+?254|0)[17][0-9]{8}|https?://|www\.')
);
create index pro_community_posts_group_idx on public.pro_community_posts(community_id,created_at desc,id) where not hidden;
-- authorization-test: public.pro_community_reports scripts/test-pro-vibecommunities-db.mjs
create table public.pro_community_reports (
 post_id uuid not null references public.pro_community_posts(id) on delete cascade,
 reporter_id uuid not null references public.profiles(id) on delete cascade,
 reason text not null check(reason in ('unsafe','harassment','spam','personal_information','other')),
 created_at timestamptz not null default now(),
 primary key(post_id,reporter_id)
);
alter table public.pro_communities enable row level security;
alter table public.pro_community_members enable row level security;
alter table public.pro_community_posts enable row level security;
alter table public.pro_community_reports enable row level security;
revoke all on public.pro_communities,public.pro_community_members,public.pro_community_posts,public.pro_community_reports from public,anon,authenticated;
grant select on public.pro_communities,public.pro_community_members,public.pro_community_posts,public.pro_community_reports to authenticated;

create function public.pro_community_role(p_community uuid) returns text
language sql stable security definer set search_path='' as $$
 select m.role from public.pro_community_members m join public.pro_communities c on c.id=m.community_id
 where m.community_id=p_community and m.user_id=(select auth.uid()) and m.state='active'
 and not c.archived and public.mini_verified_adult((select auth.uid()))
$$;
revoke all on function public.pro_community_role(uuid) from public,anon,authenticated;
grant execute on function public.pro_community_role(uuid) to authenticated;
create policy pro_community_member_read on public.pro_communities for select to authenticated
 using (public.pro_community_role(id) is not null or (owner_id=(select auth.uid()) and public.mini_verified_adult((select auth.uid()))));
create policy pro_community_members_read on public.pro_community_members for select to authenticated
 using (public.mini_verified_adult((select auth.uid())) and (user_id=(select auth.uid()) or public.pro_community_role(community_id) in ('owner','moderator')));
create policy pro_community_posts_read on public.pro_community_posts for select to authenticated
 using (public.pro_community_role(community_id) is not null and (not hidden or public.pro_community_role(community_id) in ('owner','moderator')));
create policy pro_community_reports_read on public.pro_community_reports for select to authenticated
 using (public.mini_verified_adult((select auth.uid())) and (reporter_id=(select auth.uid()) or exists(
  select 1 from public.pro_community_posts p where p.id=post_id and public.pro_community_role(p.community_id) in ('owner','moderator')
 )));

create function public.pro_create_community(p_name text,p_description text default '',p_discoverable boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result uuid;
begin
 if not coalesce(public.mini_verified_adult(actor),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('community-create:'||actor::text,0));
 if (select count(*) from public.pro_communities where owner_id=actor and not archived)>=20 then
  raise exception 'Community limit reached' using errcode='22023'; end if;
 insert into public.pro_communities(owner_id,name,description,discoverable) values(actor,btrim(p_name),coalesce(p_description,''),coalesce(p_discoverable,false)) returning id into result;
 insert into public.pro_community_members(community_id,user_id,role,state) values(result,actor,'owner','active');
 return result;
end $$;
revoke all on function public.pro_create_community(text,text,boolean) from public,anon,authenticated;
grant execute on function public.pro_create_community(text,text,boolean) to authenticated;

create function public.pro_list_communities(p_limit integer default 30,p_offset integer default 0)
returns table(id uuid,name text,description text,member_count bigint,my_state text)
language sql stable security definer set search_path='' as $$
 select c.id,c.name,c.description,(select count(*) from public.pro_community_members m where m.community_id=c.id and m.state='active'),
 (select m.state from public.pro_community_members m where m.community_id=c.id and m.user_id=(select auth.uid()))
 from public.pro_communities c
 where public.mini_verified_adult((select auth.uid())) and c.discoverable and not c.archived
 order by c.created_at desc,c.id limit least(greatest(coalesce(p_limit,30),1),100) offset least(greatest(coalesce(p_offset,0),0),10000)
$$;
revoke all on function public.pro_list_communities(integer,integer) from public,anon,authenticated;
grant execute on function public.pro_list_communities(integer,integer) to authenticated;

create function public.pro_request_community_membership(p_community uuid) returns text
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result text;
begin
 if not coalesce(public.mini_verified_adult(actor),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 perform 1 from public.pro_communities where id=p_community and not archived for update;
 if not found then raise exception 'Community unavailable' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('community-join:'||actor::text,0));
 select state into result from public.pro_community_members where community_id=p_community and user_id=actor;
 if found then return result; end if;
 if (select count(*) from public.pro_community_members where user_id=actor and state in ('pending','active'))>=100 then
  raise exception 'Membership limit reached' using errcode='22023'; end if;
 insert into public.pro_community_members(community_id,user_id) values(p_community,actor);
 return 'pending';
end $$;
revoke all on function public.pro_request_community_membership(uuid) from public,anon,authenticated;
grant execute on function public.pro_request_community_membership(uuid) to authenticated;

create function public.pro_manage_community_member(p_community uuid,p_member uuid,p_action text)
returns text language plpgsql security definer set search_path='' as $$
declare actor_role text; target public.pro_community_members%rowtype;
begin
 perform 1 from public.pro_communities where id=p_community and not archived for update;
 if not found then raise exception 'Community unavailable' using errcode='42501'; end if;
 actor_role:=public.pro_community_role(p_community);
 if actor_role is null or actor_role not in ('owner','moderator') then raise exception 'Moderator required' using errcode='42501'; end if;
 select * into target from public.pro_community_members where community_id=p_community and user_id=p_member for update;
 if not found or target.role='owner' or p_member=auth.uid() or (target.role='moderator' and actor_role<>'owner') then
  raise exception 'Cannot manage member' using errcode='42501'; end if;
 if p_action='approve' and target.role='member' and public.mini_verified_adult(p_member) then
  update public.pro_community_members set state='active' where community_id=p_community and user_id=p_member; return 'active';
 elsif p_action='remove' then
  update public.pro_community_members set state='removed',role='member' where community_id=p_community and user_id=p_member; return 'removed';
 elsif actor_role='owner' and target.state='active' and p_action in ('moderator','member') and public.mini_verified_adult(p_member) then
  update public.pro_community_members set role=p_action where community_id=p_community and user_id=p_member; return p_action;
 end if;
 raise exception 'Invalid membership action' using errcode='22023';
end $$;
revoke all on function public.pro_manage_community_member(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pro_manage_community_member(uuid,uuid,text) to authenticated;

create function public.pro_leave_community(p_community uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 delete from public.pro_community_members where community_id=p_community and user_id=(select auth.uid()) and role<>'owner' and state<>'removed';
 return found;
end $$;
revoke all on function public.pro_leave_community(uuid) from public,anon,authenticated;
grant execute on function public.pro_leave_community(uuid) to authenticated;

create function public.pro_create_community_post(p_community uuid,p_title text,p_body text) returns uuid
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result uuid;
begin
 perform 1 from public.pro_communities where id=p_community and not archived for update;
 if not found or public.pro_community_role(p_community) is null then raise exception 'Active member required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('community-post:'||actor::text,0));
 if (select count(*) from public.pro_community_posts where author_id=actor and created_at>now()-interval '1 day')>=30 then raise exception 'Daily post limit reached' using errcode='22023'; end if;
 insert into public.pro_community_posts(community_id,author_id,title,body) values(p_community,actor,btrim(p_title),btrim(p_body)) returning id into result;
 return result;
end $$;
revoke all on function public.pro_create_community_post(uuid,text,text) from public,anon,authenticated;
grant execute on function public.pro_create_community_post(uuid,text,text) to authenticated;

create function public.pro_hide_community_post(p_post uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare p public.pro_community_posts%rowtype; actor_role text;
begin
 select * into p from public.pro_community_posts where id=p_post for update;
 if not found then raise exception 'Post unavailable' using errcode='42501'; end if;
 actor_role:=public.pro_community_role(p.community_id);
 if actor_role is null or (actor_role not in ('owner','moderator') and p.author_id is distinct from auth.uid()) then raise exception 'Not authorized' using errcode='42501'; end if;
 update public.pro_community_posts set hidden=true where id=p_post; return true;
end $$;
revoke all on function public.pro_hide_community_post(uuid) from public,anon,authenticated;
grant execute on function public.pro_hide_community_post(uuid) to authenticated;

create function public.pro_report_community_post(p_post uuid,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare p public.pro_community_posts%rowtype; actor uuid:=auth.uid();
begin
 select * into p from public.pro_community_posts where id=p_post for update;
 if not found or p.hidden or p.author_id=actor or public.pro_community_role(p.community_id) is null then raise exception 'Post unavailable' using errcode='42501'; end if;
 insert into public.pro_community_reports(post_id,reporter_id,reason) values(p_post,actor,p_reason) on conflict(post_id,reporter_id) do nothing;
 if (select count(*) from public.pro_community_reports where post_id=p_post)>=5 then
  update public.pro_community_posts set hidden=true where id=p_post;
 end if;
 return true;
end $$;
revoke all on function public.pro_report_community_post(uuid,text) from public,anon,authenticated;
grant execute on function public.pro_report_community_post(uuid,text) to authenticated;

create function public.pro_update_community(p_community uuid,p_name text,p_description text,p_discoverable boolean,p_archive boolean default false) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.mini_verified_adult(auth.uid()),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 update public.pro_communities set name=btrim(p_name),description=coalesce(p_description,''),discoverable=coalesce(p_discoverable,false) and not coalesce(p_archive,false),archived=coalesce(p_archive,false)
 where id=p_community and owner_id=auth.uid() and not archived;
 if not found then raise exception 'Owner required' using errcode='42501'; end if;
 return true;
end $$;
revoke all on function public.pro_update_community(uuid,text,text,boolean,boolean) from public,anon,authenticated;
grant execute on function public.pro_update_community(uuid,text,text,boolean,boolean) to authenticated;
