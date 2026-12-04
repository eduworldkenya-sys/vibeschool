-- authorization-test: private.pro_podcasts
-- Live transport is deliberately not commissioned. No second voice/chat engine.
begin;
-- access: service-only private.pro_podcasts
-- authorization-test: private.pro_podcasts; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcasts (
 id uuid primary key, host_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 description text not null default '' check(char_length(description)<=2000),
 created_at timestamptz not null default now()
);
-- access: service-only private.pro_podcast_episodes
-- authorization-test: private.pro_podcast_episodes; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcast_episodes (
 id uuid primary key, podcast_id uuid not null references private.pro_podcasts(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 description text not null default '' check(char_length(description)<=4000),
 scheduled_at timestamptz, published_at timestamptz,
 audio_mini_id uuid references public.mini_lessons(id) on delete set null,
 audio_contributor_id uuid references public.profiles(id) on delete set null,
 audio_consented_at timestamptz,
 created_at timestamptz not null default now()
);
-- access: service-only private.pro_podcast_guests
-- authorization-test: private.pro_podcast_guests; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcast_guests (
 episode_id uuid not null references private.pro_podcast_episodes(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 status text not null check(status in ('invited','accepted','declined')),
 primary key(episode_id,user_id)
);
-- access: service-only private.pro_podcast_listeners
-- authorization-test: private.pro_podcast_listeners; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcast_listeners (
 episode_id uuid not null references private.pro_podcast_episodes(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 joined_at timestamptz not null default now(), left_at timestamptz,
 primary key(episode_id,user_id)
);
-- access: service-only private.pro_podcast_polls
-- authorization-test: private.pro_podcast_polls; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcast_polls (
 id uuid primary key, episode_id uuid not null references private.pro_podcast_episodes(id) on delete cascade,
 question text not null check(char_length(btrim(question)) between 1 and 300),
 options text[] not null check(cardinality(options) between 2 and 8),
 closed boolean not null default false
);
-- access: service-only private.pro_podcast_votes
-- authorization-test: private.pro_podcast_votes; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcast_votes (
 poll_id uuid not null references private.pro_podcast_polls(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 choice integer not null check(choice between 1 and 8), primary key(poll_id,user_id)
);
-- access: service-only private.pro_podcast_reactions
-- authorization-test: private.pro_podcast_reactions; scripts/sql/pro_vibepods_authorization.sql
create table private.pro_podcast_reactions (
 episode_id uuid not null references private.pro_podcast_episodes(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 reaction text not null check(reaction in ('like','learned','applause','heart')),
 primary key(episode_id,user_id,reaction)
);
create index on private.pro_podcast_episodes(podcast_id,published_at desc);
create index on private.pro_podcast_guests(user_id,episode_id);
create index on private.pro_podcast_polls(episode_id);
alter table private.pro_podcasts enable row level security;
alter table private.pro_podcast_episodes enable row level security;
alter table private.pro_podcast_guests enable row level security;
alter table private.pro_podcast_listeners enable row level security;
alter table private.pro_podcast_polls enable row level security;
alter table private.pro_podcast_votes enable row level security;
alter table private.pro_podcast_reactions enable row level security;
revoke all on private.pro_podcasts from public,anon,authenticated;
revoke all on private.pro_podcast_episodes from public,anon,authenticated;
revoke all on private.pro_podcast_guests from public,anon,authenticated;
revoke all on private.pro_podcast_listeners from public,anon,authenticated;
revoke all on private.pro_podcast_polls from public,anon,authenticated;
revoke all on private.pro_podcast_votes from public,anon,authenticated;
revoke all on private.pro_podcast_reactions from public,anon,authenticated;

create function public.pro_vibepods(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid(); pid uuid; eid uuid; target uuid; pollid uuid; opt text[]; chosen integer;
 pod private.pro_podcasts%rowtype; ep private.pro_podcast_episodes%rowtype; poll private.pro_podcast_polls%rowtype;
 host boolean; published boolean; affected integer; audio_id uuid; audio_path text;
begin
 if not coalesce(public.mini_verified_adult(actor),false) or not private.vibezone_v3_account_active(actor) or not private.vibechat_presence_eligible(actor) then raise exception 'Not authorized' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid payload' using errcode='22023'; end if;
 if p_action='list' then
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select id,title,description,created_at,host_id=actor as is_host from private.pro_podcasts p where public.mini_verified_adult(host_id) and private.vibechat_presence_eligible(host_id) and not private.vibechat_pair_blocked(actor,host_id) and (host_id=actor or exists(select 1 from private.pro_podcast_episodes e where e.podcast_id=p.id and e.published_at is not null and public.mini_verified_adult(e.audio_contributor_id) and exists(select 1 from public.mini_lessons m where m.id=e.audio_mini_id and m.creator_id=e.audio_contributor_id and m.status='approved' and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id)))) order by created_at desc,id limit 100) q),'[]'::jsonb);
 end if;
 if p_action='invitations' then
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select g.episode_id,g.status,p.id as podcast_id,p.title as podcast_title from private.pro_podcast_guests g join private.pro_podcast_episodes e on e.id=g.episode_id join private.pro_podcasts p on p.id=e.podcast_id where g.user_id=actor and public.mini_verified_adult(p.host_id) and private.vibechat_presence_eligible(p.host_id) and not private.vibechat_pair_blocked(actor,p.host_id) order by g.episode_id limit 100) q),'[]'::jsonb);
 end if;
 if p_action in ('start_live','join_live') then raise exception 'Live audio not commissioned' using errcode='0A000'; end if;
 pid := (p_data->>'podcastId')::uuid;
 if pid is null then raise exception 'Missing podcastId' using errcode='22023'; end if;
 if p_action='create' then
   insert into private.pro_podcasts(id,host_id,title,description) values(pid,actor,btrim(p_data->>'title'),coalesce(p_data->>'description','')) on conflict(id) do nothing;
   if not exists(select 1 from private.pro_podcasts where id=pid and host_id=actor) then raise exception 'Not authorized' using errcode='42501'; end if;
   return jsonb_build_object('id',pid);
 end if;
 select * into pod from private.pro_podcasts where id=pid for update;
 if not found or not public.mini_verified_adult(pod.host_id) or not private.vibechat_presence_eligible(pod.host_id) or private.vibechat_pair_blocked(actor,pod.host_id) then raise exception 'Not authorized' using errcode='42501'; end if;
 host := pod.host_id=actor;
 if p_action='get' then
   if not host and not exists(select 1 from private.pro_podcast_episodes where podcast_id=pid and published_at is not null and public.mini_verified_adult(audio_contributor_id) and exists(select 1 from public.mini_lessons m where m.id=audio_mini_id and m.creator_id=audio_contributor_id and m.status='approved' and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id))) then raise exception 'Not authorized' using errcode='42501'; end if;
   return jsonb_build_object('id',pod.id,'title',pod.title,'description',pod.description,'is_host',host,'live_available',false);
 end if;
 if p_action='episodes' then
   if not host and not exists(select 1 from private.pro_podcast_episodes where podcast_id=pid and published_at is not null and public.mini_verified_adult(audio_contributor_id) and exists(select 1 from public.mini_lessons m where m.id=audio_mini_id and m.creator_id=audio_contributor_id and m.status='approved' and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id))) then raise exception 'Not authorized' using errcode='42501'; end if;
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select id,title,description,scheduled_at,published_at from private.pro_podcast_episodes where podcast_id=pid and (host or (published_at is not null and public.mini_verified_adult(audio_contributor_id) and exists(select 1 from public.mini_lessons m where m.id=audio_mini_id and m.creator_id=audio_contributor_id and m.status='approved' and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id)))) order by created_at desc,id limit 100) q),'[]'::jsonb);
 end if;
 if p_action='update' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_podcasts set title=coalesce(btrim(p_data->>'title'),title),description=coalesce(p_data->>'description',description) where id=pid;
   return jsonb_build_object('ok',true);
 end if;
 eid := (p_data->>'episodeId')::uuid;
 if eid is null then raise exception 'Missing episodeId' using errcode='22023'; end if;
 if p_action='create_episode' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_podcast_episodes(id,podcast_id,title,description,scheduled_at) values(eid,pid,btrim(p_data->>'title'),coalesce(p_data->>'description',''),(p_data->>'scheduledAt')::timestamptz) on conflict(id) do nothing;
   if not exists(select 1 from private.pro_podcast_episodes where id=eid and podcast_id=pid) then raise exception 'Not authorized' using errcode='42501'; end if;
   return jsonb_build_object('id',eid);
 end if;
 select * into ep from private.pro_podcast_episodes where id=eid and podcast_id=pid for update;
 if not found then raise exception 'Not authorized' using errcode='42501'; end if;
 published := ep.published_at is not null;
 -- The owner cannot attach someone else's Mini or consent on their behalf.
 if p_action='attach_audio' then
   if p_data->'confirmed' is distinct from 'true'::jsonb or published or
      (not host and not exists(select 1 from private.pro_podcast_guests where episode_id=eid and user_id=actor and status='accepted' and private.vibechat_group_contact(pod.host_id,actor)))
      or (ep.audio_contributor_id is not null and ep.audio_contributor_id<>actor) then
     raise exception 'Contributor consent required' using errcode='42501'; end if;
   audio_id := (p_data->>'miniId')::uuid;
   if not exists(select 1 from public.mini_lessons m where m.id=audio_id and m.creator_id=actor and m.status='approved' and m.audio_path is not null and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id)) then raise exception 'Approved contributor audio required' using errcode='42501'; end if;
   update private.pro_podcast_episodes set audio_mini_id=audio_id,audio_contributor_id=actor,audio_consented_at=now() where id=eid;
   return jsonb_build_object('ok',true);
 end if;
 if p_action='withdraw_audio' then
   if ep.audio_contributor_id is distinct from actor then raise exception 'Contributor required' using errcode='42501'; end if;
   update private.pro_podcast_episodes set audio_mini_id=null,audio_contributor_id=null,audio_consented_at=null,published_at=null where id=eid;
   update private.pro_podcast_listeners set left_at=now() where episode_id=eid and left_at is null;
   return jsonb_build_object('ok',true);
 end if;
 -- Visibility is re-evaluated on each playback request; Mini storage RLS remains authoritative.
 if p_action='playback' then
   if not published or ep.audio_consented_at is null or not coalesce(public.mini_verified_adult(ep.audio_contributor_id),false)
       or (ep.audio_contributor_id<>pod.host_id and not exists(select 1 from private.pro_podcast_guests where episode_id=eid and user_id=ep.audio_contributor_id and status='accepted' and private.vibechat_group_contact(pod.host_id,ep.audio_contributor_id)))
       or private.vibechat_pair_blocked(actor,ep.audio_contributor_id) then raise exception 'Audio unavailable' using errcode='42501'; end if;
   select m.audio_path into audio_path from public.mini_lessons m where m.id=ep.audio_mini_id and m.creator_id=ep.audio_contributor_id and m.status='approved' and m.audio_path is not null and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id);
   if not found then raise exception 'Audio unavailable' using errcode='42501'; end if;
   return jsonb_build_object('audio_path',audio_path);
 end if;
 if p_action='respond_guest' then
   if jsonb_typeof(p_data->'accept') is distinct from 'boolean' then raise exception 'Invalid response' using errcode='22023'; end if;
   update private.pro_podcast_guests set status=case when (p_data->>'accept')::boolean then 'accepted' else 'declined' end where episode_id=eid and user_id=actor and status='invited' and private.vibechat_group_contact(pod.host_id,actor);
   if not found then raise exception 'Not authorized' using errcode='42501'; end if;
   return jsonb_build_object('ok',true);
 end if;
 if not host and (not published or not coalesce(public.mini_verified_adult(ep.audio_contributor_id),false) or not exists(select 1 from public.mini_lessons m where m.id=ep.audio_mini_id and m.creator_id=ep.audio_contributor_id and m.status='approved' and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id))) then raise exception 'Not authorized' using errcode='42501'; end if;
 case p_action
 when 'get_episode' then
   return jsonb_build_object('id',ep.id,'title',ep.title,'description',ep.description,'scheduled_at',ep.scheduled_at,'published_at',ep.published_at,'is_host',host,'live_available',false);
 when 'edit_episode' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_podcast_episodes set title=coalesce(btrim(p_data->>'title'),title),description=coalesce(p_data->>'description',description),scheduled_at=case when p_data?'scheduledAt' then (p_data->>'scheduledAt')::timestamptz else scheduled_at end where id=eid;
 when 'publish_episode' then
   if not host or p_data->'confirmed' is distinct from 'true'::jsonb or
      ep.audio_consented_at is null or not coalesce(public.mini_verified_adult(ep.audio_contributor_id),false)
      or (ep.audio_contributor_id<>actor and not exists(select 1 from private.pro_podcast_guests where episode_id=eid and user_id=ep.audio_contributor_id and status='accepted' and private.vibechat_group_contact(actor,ep.audio_contributor_id)))
      or not exists(select 1 from public.mini_lessons m where m.id=ep.audio_mini_id and m.creator_id=ep.audio_contributor_id and m.status='approved' and m.audio_path is not null and m.audio_sha256 is not null and public.mini_creator_public(m.creator_id)) then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_podcast_episodes set published_at=coalesce(published_at,now()) where id=eid;
 when 'unpublish_episode' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_podcast_episodes set published_at=null where id=eid;
   update private.pro_podcast_listeners set left_at=now() where episode_id=eid and left_at is null;
 when 'invite_guest' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   target := (p_data->>'userId')::uuid;
   if not public.mini_verified_adult(target) or not private.vibechat_group_contact(actor,target) then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_podcast_guests values(eid,target,'invited') on conflict(episode_id,user_id) do update set status='invited' where private.pro_podcast_guests.status='declined';
 when 'remove_guest' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   target := (p_data->>'userId')::uuid;
   delete from private.pro_podcast_guests where episode_id=eid and user_id=target;
   if ep.audio_contributor_id=target then
     update private.pro_podcast_episodes set audio_mini_id=null,audio_contributor_id=null,audio_consented_at=null,published_at=null where id=eid;
     update private.pro_podcast_listeners set left_at=now() where episode_id=eid and left_at is null;
   end if;
 when 'guests' then
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select user_id,status from private.pro_podcast_guests where episode_id=eid and (host or (status='accepted' and public.mini_verified_adult(user_id) and private.vibechat_presence_eligible(user_id) and not private.vibechat_pair_blocked(actor,user_id))) order by user_id limit 100) q),'[]'::jsonb);
 when 'join_listener' then
   if not published then raise exception 'Not authorized' using errcode='42501'; end if;
   insert into private.pro_podcast_listeners(episode_id,user_id) values(eid,actor) on conflict(episode_id,user_id) do update set joined_at=now(),left_at=null where private.pro_podcast_listeners.left_at is not null;
 when 'leave_listener' then
   update private.pro_podcast_listeners set left_at=now() where episode_id=eid and user_id=actor and left_at is null;
 when 'create_poll' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   pollid := (p_data->>'pollId')::uuid;
   if jsonb_typeof(p_data->'options') is distinct from 'array' then raise exception 'Invalid options' using errcode='22023'; end if;
   if exists(select 1 from jsonb_array_elements(p_data->'options') x where jsonb_typeof(x) <> 'string') then raise exception 'Invalid options' using errcode='22023'; end if;
   select array_agg(btrim(v) order by n) into opt from jsonb_array_elements_text(p_data->'options') with ordinality as t(v,n);
   if opt is null or exists(select 1 from unnest(opt) v where char_length(v) not between 1 and 160) or cardinality(opt)<>(select count(distinct lower(v)) from unnest(opt) v) then raise exception 'Invalid options' using errcode='22023'; end if;
   insert into private.pro_podcast_polls(id,episode_id,question,options) values(pollid,eid,btrim(p_data->>'question'),opt) on conflict(id) do nothing;
   if not exists(select 1 from private.pro_podcast_polls where id=pollid and episode_id=eid) then raise exception 'Not authorized' using errcode='42501'; end if;
 when 'close_poll' then
   if not host then raise exception 'Not authorized' using errcode='42501'; end if;
   update private.pro_podcast_polls set closed=true where id=(p_data->>'pollId')::uuid and episode_id=eid;
   if not found then raise exception 'Not authorized' using errcode='42501'; end if;
 when 'vote' then
   if not published then raise exception 'Not authorized' using errcode='42501'; end if;
   select * into poll from private.pro_podcast_polls where id=(p_data->>'pollId')::uuid and episode_id=eid for update;
   chosen := (p_data->>'choice')::integer;
   if not found or poll.closed or chosen is null or chosen not between 1 and cardinality(poll.options) then raise exception 'Invalid poll vote' using errcode='22023'; end if;
   insert into private.pro_podcast_votes values(poll.id,actor,chosen) on conflict do nothing;
   get diagnostics affected=row_count;
   if affected=0 then raise exception 'Already voted' using errcode='23505'; end if;
 when 'react' then
   if not published or jsonb_typeof(p_data->'active') is distinct from 'boolean' or p_data->>'reaction' not in ('like','learned','applause','heart') or p_data->>'reaction' is null then raise exception 'Not authorized' using errcode='42501'; end if;
   if (p_data->>'active')::boolean then insert into private.pro_podcast_reactions values(eid,actor,p_data->>'reaction') on conflict do nothing;
   else delete from private.pro_podcast_reactions where episode_id=eid and user_id=actor and reaction=p_data->>'reaction'; end if;
 when 'participation' then
   return jsonb_build_object('listeners',(select count(*) from private.pro_podcast_listeners where episode_id=eid and left_at is null),'joined',exists(select 1 from private.pro_podcast_listeners where episode_id=eid and user_id=actor and left_at is null),'reactions',(select coalesce(jsonb_object_agg(q.reaction,q.total),'{}'::jsonb) from (select reaction,count(*) total from private.pro_podcast_reactions where episode_id=eid group by reaction) q),'my_reactions',(select coalesce(jsonb_agg(reaction),'[]'::jsonb) from private.pro_podcast_reactions where episode_id=eid and user_id=actor));
 when 'polls' then
   return coalesce((select jsonb_agg(to_jsonb(q)) from (select p.id,p.question,p.options,p.closed,(select v.choice from private.pro_podcast_votes v where v.poll_id=p.id and v.user_id=actor) as my_choice,(select jsonb_object_agg(n,total) from (select choice n,count(*) total from private.pro_podcast_votes where poll_id=p.id group by choice) counts) as totals from private.pro_podcast_polls p where p.episode_id=eid order by p.id limit 100) q),'[]'::jsonb);
 else raise exception 'Unknown action' using errcode='22023';
 end case;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.pro_vibepods(text,jsonb) from public,anon,authenticated;
grant execute on function public.pro_vibepods(text,jsonb) to authenticated;
commit;
