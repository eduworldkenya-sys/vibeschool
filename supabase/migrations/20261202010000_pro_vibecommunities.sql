-- authorization-test: private.pro_communities
-- Forum records are not a second messaging engine. Private chat remains VibeChat.
begin;
-- access: service-only private.pro_communities
-- authorization-test: private.pro_communities; scripts/sql/pro_vibecommunities_authorization.sql
create table private.pro_communities (
 id uuid primary key, owner_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check (char_length(btrim(name)) between 1 and 100),
 description text not null default '' check (char_length(description)<=2000),
 visibility text not null check (visibility in ('public','private')),
 created_at timestamptz not null default now()
);
-- access: service-only private.pro_community_members
-- authorization-test: private.pro_community_members; scripts/sql/pro_vibecommunities_authorization.sql
create table private.pro_community_members (
 community_id uuid not null references private.pro_communities(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 role text not null check(role in ('owner','moderator','member')),
 status text not null check(status in ('joined','invited','banned')),
 primary key(community_id,user_id),
 check(role <> 'owner' or status='joined')
);
-- access: service-only private.pro_community_discussions
-- authorization-test: private.pro_community_discussions; scripts/sql/pro_vibecommunities_authorization.sql
create table private.pro_community_discussions (
 id uuid primary key, community_id uuid not null references private.pro_communities(id) on delete cascade,
 author_id uuid not null references public.profiles(id) on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 4000),
 hidden boolean not null default false, created_at timestamptz not null default now()
);
-- access: service-only private.pro_community_reports
-- authorization-test: private.pro_community_reports; scripts/sql/pro_vibecommunities_authorization.sql
create table private.pro_community_reports (
 discussion_id uuid not null references private.pro_community_discussions(id) on delete cascade,
 reporter_id uuid not null references public.profiles(id) on delete cascade,
 reason text not null check(reason in ('unsafe','harassment','spam','personal_information','other')),
 created_at timestamptz not null default now(),
 primary key(discussion_id,reporter_id)
);
alter table private.pro_community_reports enable row level security;
revoke all on private.pro_community_reports from public,anon,authenticated;
create index on private.pro_community_members(user_id,community_id);
create index on private.pro_community_discussions(community_id,created_at desc,id);
alter table private.pro_communities enable row level security;
alter table private.pro_community_members enable row level security;
alter table private.pro_community_discussions enable row level security;
revoke all on private.pro_communities from public,anon,authenticated;
revoke all on private.pro_community_members from public,anon,authenticated;
revoke all on private.pro_community_discussions from public,anon,authenticated;

create function public.pro_vibecommunities(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 cid uuid; target uuid; did uuid; member_role text; member_status text;
 c private.pro_communities%rowtype; result jsonb;
begin
 if not coalesce(public.mini_verified_adult(actor),false) or not private.vibezone_v3_account_active(actor) or not private.vibechat_presence_eligible(actor) then raise exception 'Not authorized' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid payload' using errcode='22023'; end if;
 if p_action='list' then
   return coalesce((select jsonb_agg(to_jsonb(q)) from (
     select x.id,x.name,x.description,x.visibility,x.created_at,m.role,m.status
     from private.pro_communities x left join private.pro_community_members m on m.community_id=x.id and m.user_id=actor
     where public.mini_verified_adult(x.owner_id) and private.vibechat_presence_eligible(x.owner_id) and not private.vibechat_pair_blocked(actor,x.owner_id) and ((x.visibility='public' and m.status is distinct from 'banned') or m.status in ('joined','invited'))
     order by x.created_at desc,x.id limit 100) q),'[]'::jsonb);
 end if;
 cid := (p_data->>'communityId')::uuid;
 if cid is null then raise exception 'Missing communityId' using errcode='22023'; end if;
 if p_action='create' then
   insert into private.pro_communities(id,owner_id,name,description,visibility)
   values(cid,actor,btrim(p_data->>'name'),coalesce(p_data->>'description',''),p_data->>'visibility')
   on conflict(id) do nothing;
   select * into c from private.pro_communities where id=cid;
   if c.owner_id is distinct from actor then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_community_members values(cid,actor,'owner','joined') on conflict do nothing;
   return jsonb_build_object('id',cid);
 end if;
 -- Serialize authorization-changing writes against a single community row.
 select * into c from private.pro_communities where id=cid for update;
 if not found or not public.mini_verified_adult(c.owner_id) or not private.vibechat_presence_eligible(c.owner_id) or private.vibechat_pair_blocked(actor,c.owner_id) then raise exception 'Not authorized' using errcode='42501'; end if;
 select role,status into member_role,member_status from private.pro_community_members where community_id=cid and user_id=actor;
 if p_action='join' then
   if member_status='banned' or (c.visibility='private' and member_status is distinct from 'invited' and member_status is distinct from 'joined') then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_community_members values(cid,actor,'member','joined')
   on conflict(community_id,user_id) do update set status='joined' where private.pro_community_members.status='invited';
   return jsonb_build_object('joined',true);
 end if;
 if p_action='get' and ((c.visibility='public' and member_status is distinct from 'banned') or member_status in ('joined','invited')) then
   return jsonb_build_object('id',c.id,'name',c.name,'description',c.description,'visibility',c.visibility,'role',member_role,'status',member_status);
 end if;
 if member_status is distinct from 'joined' then raise exception 'Not authorized' using errcode='42501'; end if;
 case p_action
 when 'leave' then
   if member_role='owner' then raise exception 'Owner cannot leave' using errcode='42501'; end if;
   delete from private.pro_community_members where community_id=cid and user_id=actor;
 when 'update' then
   if member_role<>'owner' then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_communities set name=coalesce(btrim(p_data->>'name'),name),description=coalesce(p_data->>'description',description),visibility=coalesce(p_data->>'visibility',visibility) where id=cid;
 when 'invite' then
   if member_role not in ('owner','moderator') then raise exception 'Not authorized' using errcode='42501'; end if;
   target := (p_data->>'userId')::uuid;
   if not public.mini_verified_adult(target) or not private.vibechat_group_contact(actor,target) or private.vibechat_pair_blocked(c.owner_id,target) then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_community_members values(cid,target,'member','invited') on conflict do nothing;
 when 'set_role' then
   if member_role<>'owner' or p_data->>'role' not in ('member','moderator') or p_data->>'role' is null then raise exception 'Not authorized' using errcode='42501'; end if;
   target := (p_data->>'userId')::uuid;
   update private.pro_community_members set role=p_data->>'role' where community_id=cid and user_id=target and role<>'owner' and status='joined' and public.mini_verified_adult(user_id);
   if not found then raise exception 'Not authorized' using errcode='42501'; end if;
 when 'ban' then
   if member_role not in ('owner','moderator') then raise exception 'Not authorized' using errcode='42501'; end if;
   target := (p_data->>'userId')::uuid;
   update private.pro_community_members set status='banned',role='member' where community_id=cid and user_id=target and role<>'owner' and (member_role='owner' or role='member');
   if not found then raise exception 'Not authorized' using errcode='42501'; end if;
 when 'unban' then
   if member_role<>'owner' then raise exception 'Not authorized' using errcode='42501'; end if;
   delete from private.pro_community_members where community_id=cid and user_id=(p_data->>'userId')::uuid and status='banned';
 when 'members' then
   if member_role not in ('owner','moderator') then raise exception 'Not authorized' using errcode='42501'; end if;
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select user_id,role,status from private.pro_community_members where community_id=cid order by user_id limit 100) q),'[]'::jsonb);
 when 'post' then
   did := (p_data->>'discussionId')::uuid;
   insert into private.pro_community_discussions(id,community_id,author_id,body) values(did,cid,actor,btrim(p_data->>'body')) on conflict(id) do nothing;
   if not exists(select 1 from private.pro_community_discussions where id=did and community_id=cid and author_id=actor) then raise exception 'Not authorized' using errcode='42501'; end if;
   return jsonb_build_object('id',did);
 when 'discussions' then
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select id,author_id,body,hidden,created_at from private.pro_community_discussions where community_id=cid and (not hidden or member_role in ('owner','moderator')) and (member_role in ('owner','moderator') or (public.mini_verified_adult(author_id) and private.vibechat_presence_eligible(author_id) and not private.vibechat_pair_blocked(actor,author_id))) order by created_at desc,id limit 100) q),'[]'::jsonb);
 when 'report' then
   did := (p_data->>'discussionId')::uuid;
   if not exists(select 1 from private.pro_community_discussions where id=did and community_id=cid and not hidden and author_id<>actor and public.mini_verified_adult(author_id) and not private.vibechat_pair_blocked(actor,author_id)) then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_community_reports(discussion_id,reporter_id,reason) values(did,actor,p_data->>'reason') on conflict(discussion_id,reporter_id) do nothing;
   if (select count(*) from private.pro_community_reports where discussion_id=did)>=5 then
     update private.pro_community_discussions set hidden=true where id=did;
   end if;
 when 'reports' then
   if member_role not in ('owner','moderator') then raise exception 'Not authorized' using errcode='42501'; end if;
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select r.discussion_id,r.reason,r.created_at from private.pro_community_reports r join private.pro_community_discussions d on d.id=r.discussion_id where d.community_id=cid order by r.created_at desc limit 100) q),'[]'::jsonb);
 when 'moderate' then
   if member_role not in ('owner','moderator') or jsonb_typeof(p_data->'hidden') is distinct from 'boolean' then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_community_discussions set hidden=(p_data->>'hidden')::boolean where id=(p_data->>'discussionId')::uuid and community_id=cid;
   if not found then raise exception 'Not authorized' using errcode='42501'; end if;
 else raise exception 'Unknown action' using errcode='22023';
 end case;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.pro_vibecommunities(text,jsonb) from public,anon,authenticated;
grant execute on function public.pro_vibecommunities(text,jsonb) to authenticated;
commit;
