-- authorization-test: public.pro_pod_series scripts/test-pro-vibepods-db.mjs
-- Recorded podcast metadata over canonically moderated Mini audio. No new voice transport,
-- storage bucket, classroom signaling, private chat, recording or live-room admission.
create table public.pro_pod_series (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 3 and 100),
 description text not null default '' check(char_length(description)<=500),
 archived boolean not null default false,
 created_at timestamptz not null default now(),
 check((title||' '||description) !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+?254|0)[17][0-9]{8}|https?://|www\.')
);
-- authorization-test: public.pro_pod_contributors scripts/test-pro-vibepods-db.mjs
create table public.pro_pod_contributors (
 series_id uuid not null references public.pro_pod_series(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 role text not null check(role in ('host','guest')),
 state text not null default 'invited' check(state in ('invited','accepted','removed')),
 primary key(series_id,user_id)
);
-- authorization-test: public.pro_pod_episodes scripts/test-pro-vibepods-db.mjs
create table public.pro_pod_episodes (
 id uuid primary key default gen_random_uuid(),
 series_id uuid not null references public.pro_pod_series(id) on delete cascade,
 contributor_id uuid not null references public.profiles(id) on delete cascade,
 audio_mini_id uuid not null references public.mini_lessons(id) on delete cascade,
 published boolean not null default false,
 created_at timestamptz not null default now(),
 published_at timestamptz,
 unique(series_id,audio_mini_id),
 check(published=(published_at is not null))
);
create index pro_pod_episode_series_idx on public.pro_pod_episodes(series_id,published_at desc,id);
-- authorization-test: public.pro_pod_listeners scripts/test-pro-vibepods-db.mjs
create table public.pro_pod_listeners (
 series_id uuid not null references public.pro_pod_series(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(series_id,user_id)
);
-- authorization-test: public.pro_pod_polls scripts/test-pro-vibepods-db.mjs
create table public.pro_pod_polls (
 id uuid primary key default gen_random_uuid(),
 episode_id uuid not null references public.pro_pod_episodes(id) on delete cascade,
 question text not null check(char_length(btrim(question)) between 3 and 150),
 options text[] not null check(cardinality(options) between 2 and 6 and array_position(options,null) is null),
 closed boolean not null default false,
 created_at timestamptz not null default now(),
 check(question !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+?254|0)[17][0-9]{8}|https?://|www\.')
);
-- authorization-test: public.pro_pod_votes scripts/test-pro-vibepods-db.mjs
create table public.pro_pod_votes (
 poll_id uuid not null references public.pro_pod_polls(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 option_index smallint not null check(option_index between 1 and 6),
 primary key(poll_id,user_id)
);
-- authorization-test: public.pro_pod_reactions scripts/test-pro-vibepods-db.mjs
create table public.pro_pod_reactions (
 episode_id uuid not null references public.pro_pod_episodes(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 reaction text not null check(reaction in ('useful','enjoyed','insightful')),
 primary key(episode_id,user_id)
);
alter table public.pro_pod_series enable row level security;
alter table public.pro_pod_contributors enable row level security;
alter table public.pro_pod_episodes enable row level security;
alter table public.pro_pod_listeners enable row level security;
alter table public.pro_pod_polls enable row level security;
alter table public.pro_pod_votes enable row level security;
alter table public.pro_pod_reactions enable row level security;
revoke all on public.pro_pod_series,public.pro_pod_contributors,public.pro_pod_episodes,public.pro_pod_listeners,public.pro_pod_polls,public.pro_pod_votes,public.pro_pod_reactions from public,anon,authenticated;
grant select on public.pro_pod_series,public.pro_pod_contributors,public.pro_pod_episodes,public.pro_pod_listeners,public.pro_pod_polls,public.pro_pod_votes,public.pro_pod_reactions to authenticated;
create function public.pro_pod_role(p_series uuid) returns text language sql stable security definer set search_path='' as $$
 select case when s.owner_id=auth.uid() then 'owner' else c.role end
 from public.pro_pod_series s left join public.pro_pod_contributors c on c.series_id=s.id and c.user_id=auth.uid() and c.state='accepted'
 where s.id=p_series and not s.archived and public.mini_verified_adult(s.owner_id) and public.mini_verified_adult(auth.uid()) and (s.owner_id=auth.uid() or c.user_id is not null)
$$;
revoke all on function public.pro_pod_role(uuid) from public,anon,authenticated;
grant execute on function public.pro_pod_role(uuid) to authenticated;

create function public.pro_pod_episode_visible(p_episode uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(public.mini_verified_adult(auth.uid()),false) and exists(
 select 1 from public.pro_pod_episodes e join public.pro_pod_series s on s.id=e.series_id join public.mini_lessons m on m.id=e.audio_mini_id
 where e.id=p_episode and e.published and not s.archived and public.mini_verified_adult(s.owner_id)
 and public.mini_verified_adult(e.contributor_id)
 and (e.contributor_id=s.owner_id or exists(select 1 from public.pro_pod_contributors c where c.series_id=s.id and c.user_id=e.contributor_id and c.state='accepted'))
 and m.creator_id=e.contributor_id and m.status='approved' and m.audio_path is not null and public.mini_creator_public(m.creator_id))
$$;
revoke all on function public.pro_pod_episode_visible(uuid) from public,anon,authenticated;
grant execute on function public.pro_pod_episode_visible(uuid) to authenticated;
create policy pro_pod_series_read on public.pro_pod_series for select to authenticated using(public.pro_pod_role(id) is not null);
create policy pro_pod_contributors_read on public.pro_pod_contributors for select to authenticated using(public.mini_verified_adult(auth.uid()) and (user_id=auth.uid() or public.pro_pod_role(series_id) in ('owner','host')));
create policy pro_pod_episodes_read on public.pro_pod_episodes for select to authenticated using(public.pro_pod_role(series_id) is not null);
create policy pro_pod_listeners_read on public.pro_pod_listeners for select to authenticated using(user_id=auth.uid() and public.mini_verified_adult(auth.uid()));
create policy pro_pod_polls_read on public.pro_pod_polls for select to authenticated using(public.pro_pod_episode_visible(episode_id) or exists(select 1 from public.pro_pod_episodes e where e.id=episode_id and public.pro_pod_role(e.series_id) in ('owner','host')));
create policy pro_pod_votes_read on public.pro_pod_votes for select to authenticated using(user_id=auth.uid() and public.mini_verified_adult(auth.uid()));
create policy pro_pod_reactions_read on public.pro_pod_reactions for select to authenticated using(user_id=auth.uid() and public.mini_verified_adult(auth.uid()));

create function public.pro_create_pod_series(p_title text,p_description text default '') returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result uuid;
begin
 if not coalesce(public.mini_verified_adult(actor),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pod-create:'||actor::text,0));
 if (select count(*) from public.pro_pod_series where owner_id=actor and not archived)>=20 then raise exception 'Series limit reached' using errcode='22023'; end if;
 insert into public.pro_pod_series(owner_id,title,description) values(actor,btrim(p_title),coalesce(p_description,'')) returning id into result; return result;
end $$;
revoke all on function public.pro_create_pod_series(text,text) from public,anon,authenticated;
grant execute on function public.pro_create_pod_series(text,text) to authenticated;

-- Owner grants an invitation, never consent on the invited person's behalf.
create function public.pro_invite_pod_contributor(p_series uuid,p_user uuid,p_role text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if public.pro_pod_role(p_series) is distinct from 'owner' or p_user is null or p_user=auth.uid()
 or p_role is null or p_role not in ('host','guest','remove')
 or (p_role<>'remove' and not coalesce(public.mini_verified_adult(p_user),false)) then raise exception 'Owner and eligible contributor required' using errcode='42501'; end if;
 if p_role='remove' then
  update public.pro_pod_contributors set state='removed' where series_id=p_series and user_id=p_user;
  if not found then return false; end if;
  update public.pro_pod_episodes set published=false,published_at=null where series_id=p_series and contributor_id=p_user;
  return true;
 end if;
 insert into public.pro_pod_contributors(series_id,user_id,role,state) values(p_series,p_user,p_role,'invited')
 on conflict(series_id,user_id) do update set role=excluded.role,state='invited';
 return true;
end $$;
revoke all on function public.pro_invite_pod_contributor(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pro_invite_pod_contributor(uuid,uuid,text) to authenticated;
create function public.pro_accept_pod_invite(p_series uuid,p_accept boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.mini_verified_adult(auth.uid()),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 update public.pro_pod_contributors set state=case when p_accept then 'accepted' else 'removed' end
 where series_id=p_series and user_id=auth.uid() and state='invited'
 and exists(select 1 from public.pro_pod_series s where s.id=p_series and not s.archived);
 return found;
end $$;
revoke all on function public.pro_accept_pod_invite(uuid,boolean) from public,anon,authenticated;
grant execute on function public.pro_accept_pod_invite(uuid,boolean) to authenticated;

create function public.pro_create_pod_episode(p_series uuid,p_audio_mini uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result uuid;
begin
 if public.pro_pod_role(p_series) is null or not exists(select 1 from public.mini_lessons m where m.id=p_audio_mini and m.creator_id=actor and m.audio_path is not null)
 then raise exception 'Contributor-owned audio required' using errcode='42501'; end if;
 insert into public.pro_pod_episodes(series_id,contributor_id,audio_mini_id) values(p_series,actor,p_audio_mini)
 on conflict(series_id,audio_mini_id) do nothing returning id into result;
 if result is null then select id into result from public.pro_pod_episodes where series_id=p_series and audio_mini_id=p_audio_mini and contributor_id=actor; end if;
 return result;
end $$;
revoke all on function public.pro_create_pod_episode(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pro_create_pod_episode(uuid,uuid) to authenticated;
create function public.pro_publish_pod_episode(p_episode uuid,p_publish boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare e public.pro_pod_episodes%rowtype; actor_role text;
begin
 select * into e from public.pro_pod_episodes where id=p_episode for update;
 if not found then raise exception 'Episode unavailable' using errcode='42501'; end if;
 actor_role:=public.pro_pod_role(e.series_id);
 if actor_role is null or (actor_role not in ('owner','host') and (p_publish or e.contributor_id<>auth.uid()))
 then raise exception 'Host required' using errcode='42501'; end if;
 if p_publish and (not coalesce(public.mini_verified_adult(e.contributor_id),false)
 or not exists(select 1 from public.pro_pod_series s where s.id=e.series_id and (s.owner_id=e.contributor_id or exists(
 select 1 from public.pro_pod_contributors c where c.series_id=s.id and c.user_id=e.contributor_id and c.state='accepted')))
 or not exists(select 1 from public.mini_lessons m where m.id=e.audio_mini_id and m.creator_id=e.contributor_id and m.status='approved' and m.audio_path is not null and public.mini_creator_public(m.creator_id)))
 then raise exception 'Approved audio required' using errcode='42501'; end if;
 update public.pro_pod_episodes set published=coalesce(p_publish,false),published_at=case when p_publish then coalesce(published_at,now()) else null end where id=p_episode; return true;
end $$;
revoke all on function public.pro_publish_pod_episode(uuid,boolean) from public,anon,authenticated;
grant execute on function public.pro_publish_pod_episode(uuid,boolean) to authenticated;

-- Expose approved Mini titles/IDs only; canonical Mini playback enforces media permissions.
create function public.pro_list_pod_episodes(p_series uuid default null,p_limit integer default 30,p_offset integer default 0)
returns table(id uuid,series_id uuid,series_title text,title text,audio_mini_id uuid,published_at timestamptz)
language sql stable security definer set search_path='' as $$
 select e.id,s.id,s.title,m.title,m.id,e.published_at from public.pro_pod_episodes e
 join public.pro_pod_series s on s.id=e.series_id join public.mini_lessons m on m.id=e.audio_mini_id
 where (p_series is null or s.id=p_series) and public.pro_pod_episode_visible(e.id)
 order by e.published_at desc,e.id limit least(greatest(coalesce(p_limit,30),1),100) offset least(greatest(coalesce(p_offset,0),0),10000)
$$;
revoke all on function public.pro_list_pod_episodes(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.pro_list_pod_episodes(uuid,integer,integer) to authenticated;

create function public.pro_follow_pod(p_series uuid,p_follow boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not coalesce(public.mini_verified_adult(auth.uid()),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 if p_follow then
  if not exists(select 1 from public.pro_pod_episodes e where e.series_id=p_series and public.pro_pod_episode_visible(e.id)) then raise exception 'Public episode required' using errcode='42501'; end if;
  insert into public.pro_pod_listeners(series_id,user_id) values(p_series,auth.uid()) on conflict do nothing;
 else delete from public.pro_pod_listeners where series_id=p_series and user_id=auth.uid(); end if;
 return true;
end $$;
revoke all on function public.pro_follow_pod(uuid,boolean) from public,anon,authenticated;
grant execute on function public.pro_follow_pod(uuid,boolean) to authenticated;

create function public.pro_create_pod_poll(p_episode uuid,p_question text,p_options text[]) returns uuid language plpgsql security definer set search_path='' as $$
declare series uuid; result uuid; opt text;
begin
 select series_id into series from public.pro_pod_episodes where id=p_episode;
 if not found or coalesce(public.pro_pod_role(series),'') not in ('owner','host') then raise exception 'Host required' using errcode='42501'; end if;
 if p_options is null or cardinality(p_options) not between 2 and 6 then raise exception 'Invalid options' using errcode='22023'; end if;
 foreach opt in array p_options loop
  if opt is null or char_length(btrim(opt)) not between 1 and 80 or opt ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+?254|0)[17][0-9]{8}|https?://|www\.' then raise exception 'Invalid option' using errcode='22023'; end if;
 end loop;
 if (select count(distinct lower(btrim(o))) from unnest(p_options) o)<>cardinality(p_options) then raise exception 'Duplicate options' using errcode='22023'; end if;
 insert into public.pro_pod_polls(episode_id,question,options) values(p_episode,btrim(p_question),p_options) returning id into result; return result;
end $$;
revoke all on function public.pro_create_pod_poll(uuid,text,text[]) from public,anon,authenticated;
grant execute on function public.pro_create_pod_poll(uuid,text,text[]) to authenticated;
create function public.pro_close_pod_poll(p_poll uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.pro_pod_polls p set closed=true where p.id=p_poll and exists(select 1 from public.pro_pod_episodes e where e.id=p.episode_id and public.pro_pod_role(e.series_id) in ('owner','host'));
 if not found then raise exception 'Host required' using errcode='42501'; end if; return true;
end $$;
revoke all on function public.pro_close_pod_poll(uuid) from public,anon,authenticated;
grant execute on function public.pro_close_pod_poll(uuid) to authenticated;
create function public.pro_vote_pod_poll(p_poll uuid,p_option smallint) returns boolean language plpgsql security definer set search_path='' as $$
declare p public.pro_pod_polls%rowtype;
begin
 select * into p from public.pro_pod_polls where id=p_poll for update;
 if not found or p.closed or not public.pro_pod_episode_visible(p.episode_id) or p_option is null or p_option not between 1 and cardinality(p.options)
 then raise exception 'Poll unavailable or option invalid' using errcode='42501'; end if;
 insert into public.pro_pod_votes(poll_id,user_id,option_index) values(p_poll,auth.uid(),p_option)
 on conflict(poll_id,user_id) do update set option_index=excluded.option_index; return true;
end $$;
revoke all on function public.pro_vote_pod_poll(uuid,smallint) from public,anon,authenticated;
grant execute on function public.pro_vote_pod_poll(uuid,smallint) to authenticated;
create function public.pro_pod_poll_results(p_poll uuid) returns table(option_index integer,option_text text,votes bigint)
language sql stable security definer set search_path='' as $$
 select o.n::integer,o.label,(select count(*) from public.pro_pod_votes v where v.poll_id=p.id and v.option_index=o.n)
 from public.pro_pod_polls p cross join lateral unnest(p.options) with ordinality o(label,n)
 where p.id=p_poll and public.pro_pod_episode_visible(p.episode_id) order by o.n
$$;
revoke all on function public.pro_pod_poll_results(uuid) from public,anon,authenticated;
grant execute on function public.pro_pod_poll_results(uuid) to authenticated;

create function public.pro_react_pod_episode(p_episode uuid,p_reaction text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.pro_pod_episode_visible(p_episode) then raise exception 'Episode unavailable' using errcode='42501'; end if;
 if p_reaction is null then delete from public.pro_pod_reactions where episode_id=p_episode and user_id=auth.uid();
 else insert into public.pro_pod_reactions(episode_id,user_id,reaction) values(p_episode,auth.uid(),p_reaction)
 on conflict(episode_id,user_id) do update set reaction=excluded.reaction; end if;
 return true;
end $$;
revoke all on function public.pro_react_pod_episode(uuid,text) from public,anon,authenticated;
grant execute on function public.pro_react_pod_episode(uuid,text) to authenticated;
