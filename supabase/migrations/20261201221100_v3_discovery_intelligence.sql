-- V3 discovery adapter; canonical online preferences and Mini recommendation inputs.
-- Only normalized, curated educational search topics are retained, never raw queries.
-- access: service-only public.v3_discovery_search_topics
-- authorization-test: public.v3_discovery_search_topics scripts/test-v3-ads-intelligence.mjs
create table public.v3_discovery_search_topics (
 user_id uuid not null references public.profiles(id) on delete cascade,
 topic text not null check (topic in ('history','agriculture','physics','literature','mathematics','english','kiswahili','science','creative arts','general knowledge')),
 consent_epoch timestamptz not null,
 searched_on date not null default current_date,
 primary key(user_id,topic,consent_epoch,searched_on)
);
alter table public.v3_discovery_search_topics enable row level security;
revoke all on public.v3_discovery_search_topics from public,anon,authenticated,service_role;

create function public.v3_discovery_context()
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.vibe_online_intelligence%rowtype; interests jsonb:='[]'; history jsonb:='[]'; dismissed jsonb:='[]'; enabled boolean:=false;
begin
 if u is null or not public.mini_active_account(u) then raise exception 'Account required' using errcode='42501'; end if;
 select * into r from public.vibe_online_intelligence where user_id=u;
 enabled:=coalesce(r.enabled,false) and r.enabled_since is not null and public.mini_adult_signal_allowed(u) and exists(select 1 from public.vibe_online_intelligence_config cfg where cfg.singleton and cfg.enabled);
 if enabled then
  select coalesce(jsonb_agg(topic),'[]') into history from (select distinct topic from public.v3_discovery_search_topics where user_id=u and consent_epoch=r.enabled_since and searched_on>=current_date-30) q;
  select coalesce(jsonb_agg(distinct topic),'[]') into interests from (
   select lower(i->>'topic') as topic from jsonb_array_elements(r.interests) i where (i->>'weight')::numeric>0
   union
   select lower(m.subject) from public.mini_learning_signals s join public.mini_lessons m on m.id=s.mini_id where s.user_id=u and s.signal='understood' and s.created_at>=greatest(r.enabled_since,now()-interval '30 days') and m.status='approved' and public.mini_public_version(m.creator_id,m.publication_method) and not exists(select 1 from public.vibechat_blocks b where (b.blocker_id=u and b.blocked_id=m.creator_id) or (b.blocked_id=u and b.blocker_id=m.creator_id))
   union
   select lower(m.subject) from public.mini_interactions s join public.mini_lessons m on m.id=s.mini_id where s.user_id=u and s.kind='save' and s.created_at>=greatest(r.enabled_since,now()-interval '30 days') and m.status='approved' and public.mini_public_version(m.creator_id,m.publication_method) and not exists(select 1 from public.vibechat_blocks b where (b.blocker_id=u and b.blocked_id=m.creator_id) or (b.blocked_id=u and b.blocker_id=m.creator_id))
   union select value from jsonb_array_elements_text(history)
  ) q where topic is not null;
  select coalesce(jsonb_agg(distinct s.mini_id),'[]') into dismissed from public.mini_learning_signals s where s.user_id=u and s.signal='not_interested' and s.created_at>=greatest(r.enabled_since,now()-interval '30 days');
 end if;
 return jsonb_build_object('enabled',enabled,'interests',interests,'searchHistory',history,'dismissed',dismissed);
end $$;
revoke all on function public.v3_discovery_context() from public,anon,authenticated,service_role;
grant execute on function public.v3_discovery_context() to authenticated;

create function public.v3_discovery_search(p_topic text)
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.vibe_online_intelligence%rowtype; t text:=lower(btrim(p_topic));
begin
 if u is null or not public.mini_adult_signal_allowed(u) or not exists(select 1 from public.vibe_online_intelligence_config cfg where cfg.singleton and cfg.enabled) then return false; end if;
 select * into r from public.vibe_online_intelligence where user_id=u for update;
 if not found or not r.enabled or r.enabled_since is null then return false; end if;
 if t is null or t not in ('history','agriculture','physics','literature','mathematics','english','kiswahili','science','creative arts','general knowledge') then raise exception 'Invalid educational topic' using errcode='22023'; end if;
 delete from public.v3_discovery_search_topics where user_id=u and (consent_epoch<>r.enabled_since or searched_on<current_date-30);
 insert into public.v3_discovery_search_topics(user_id,topic,consent_epoch) values(u,t,r.enabled_since) on conflict do nothing;
 return found;
end $$;
revoke all on function public.v3_discovery_search(text) from public,anon,authenticated,service_role;
grant execute on function public.v3_discovery_search(text) to authenticated;

create function public.v3_discovery_preferences(p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result jsonb;
begin
 if u is null or not public.mini_active_account(u) then raise exception 'Account required' using errcode='42501'; end if;
 if p_action='reset' or (p_action='preferences' and p_payload->'enabled'='false'::jsonb) then
  result:=public.vibe_online_intelligence_apply('reset','{}');
  delete from public.v3_discovery_search_topics where user_id=u;
  return result;
 end if;
 if p_action<>'preferences' or not public.mini_adult_signal_allowed(u) then raise exception 'Verified adult required' using errcode='42501'; end if;
 return public.vibe_online_intelligence_apply('preferences',p_payload);
end $$;
revoke all on function public.v3_discovery_preferences(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.v3_discovery_preferences(text,jsonb) to authenticated;

-- Only approved public content and no blocked creators, even for own unpublished posts.
create function public.v3_discovery_candidates()
returns table(id uuid,creator_id uuid,creator_label text,title text,subject text,quality_score smallint,like_count integer,save_count integer,learned_count integer,published_at timestamptz)
language sql stable security definer set search_path='' as $$
 select q.id,q.creator_id,q.creator_label,q.title,q.subject,q.quality_score,q.like_count,q.save_count,q.learned_count,q.published_at from (
 select m.id,m.creator_id,m.creator_label,m.title,m.subject,m.quality_score,m.like_count,m.save_count,m.learned_count,m.published_at,row_number() over(partition by m.creator_id order by m.published_at desc,m.id) as creator_slot
 from public.mini_lessons m
 where auth.uid() is not null and public.mini_active_account(auth.uid()) and m.status='approved' and m.published_at is not null and public.mini_public_version(m.creator_id,m.publication_method)
 and not exists(select 1 from public.vibechat_blocks b where (b.blocker_id=auth.uid() and b.blocked_id=m.creator_id) or (b.blocked_id=auth.uid() and b.blocker_id=m.creator_id))
 ) q where q.creator_slot<=8 order by q.published_at desc,q.id limit 120
$$;
revoke all on function public.v3_discovery_candidates() from public,anon,authenticated,service_role;
grant execute on function public.v3_discovery_candidates() to authenticated;

-- Deduplicated opt-in discovery receipts; no content IDs, demographics or raw query.
-- access: service-only public.v3_discovery_receipts
-- authorization-test: public.v3_discovery_receipts scripts/test-v3-ads-intelligence.mjs
create table public.v3_discovery_receipts (
 user_id uuid not null references public.profiles(id) on delete cascade,
 consent_epoch timestamptz not null,
 viewed_on date not null default current_date,
 primary key(user_id,consent_epoch,viewed_on)
);
alter table public.v3_discovery_receipts enable row level security;
revoke all on public.v3_discovery_receipts from public,anon,authenticated,service_role;
create function public.v3_discovery_record_view()
returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.vibe_online_intelligence%rowtype;
begin
 if u is null or not public.mini_adult_signal_allowed(u) or not exists(select 1 from public.vibe_online_intelligence_config cfg where cfg.singleton and cfg.enabled) then return false; end if;
 select * into r from public.vibe_online_intelligence where user_id=u for update;
 if not found or not r.enabled or r.enabled_since is null then return false; end if;
 delete from public.v3_discovery_receipts where user_id=u and (consent_epoch<>r.enabled_since or viewed_on<current_date-30);
 insert into public.v3_discovery_receipts(user_id,consent_epoch) values(u,r.enabled_since) on conflict do nothing;
 return found;
end $$;
revoke all on function public.v3_discovery_record_view() from public,anon,authenticated,service_role;
grant execute on function public.v3_discovery_record_view() to authenticated;

-- Internal aggregate, suppressed below ten distinct eligible accounts.
create function public.v3_discovery_analytics()
returns jsonb language sql stable security definer set search_path='' as $$
 select case when count(distinct d.user_id)>=10 then jsonb_build_object('eligibleReaders',count(distinct d.user_id),'readerDays',count(*)) else jsonb_build_object('suppressed',true) end
 from public.v3_discovery_receipts d join public.vibe_online_intelligence r on r.user_id=d.user_id and r.enabled and r.enabled_since=d.consent_epoch
 where d.viewed_on>=current_date-30 and public.mini_adult_signal_allowed(d.user_id)
 and exists(select 1 from public.vibe_online_intelligence_config cfg where cfg.singleton and cfg.enabled)
$$;
revoke all on function public.v3_discovery_analytics() from public,anon,authenticated,service_role;
grant execute on function public.v3_discovery_analytics() to service_role;

-- Canonical reset/opt-out from any route also clears V3-derived records.
create function public.v3_discovery_purge_on_reset()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.enabled or new.enabled_since is distinct from old.enabled_since then
  delete from public.v3_discovery_search_topics where user_id=new.user_id;
  delete from public.v3_discovery_receipts where user_id=new.user_id;
 end if;
 return new;
end $$;
revoke all on function public.v3_discovery_purge_on_reset() from public,anon,authenticated,service_role;
create trigger v3_discovery_purge after update of enabled,enabled_since on public.vibe_online_intelligence
for each row execute function public.v3_discovery_purge_on_reset();
