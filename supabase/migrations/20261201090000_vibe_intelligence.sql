-- Isolated Online personalization; no raw searches, email, messages or recordings.
-- access: service-only public.vibe_online_intelligence_config
-- authorization-test: public.vibe_online_intelligence_config scripts/test-vibe-online-intelligence-db.mjs
create table if not exists public.vibe_online_intelligence_config (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false
);
alter table public.vibe_online_intelligence_config enable row level security;
revoke all on public.vibe_online_intelligence_config from public,anon,authenticated,service_role;
grant select,update on public.vibe_online_intelligence_config to service_role;
insert into public.vibe_online_intelligence_config(singleton,enabled) values(true,false) on conflict do nothing;

-- access: service-only public.vibe_online_intelligence
-- authorization-test: public.vibe_online_intelligence scripts/test-vibe-online-intelligence-db.mjs
create table if not exists public.vibe_online_intelligence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  interests jsonb not null default '[]'::jsonb check (jsonb_typeof(interests)='array' and jsonb_array_length(interests)<=12),
  teaching_format text not null default 'mixed' check (teaching_format in ('slides','whiteboard','discussion','mixed')),
  learning_level text not null default 'any' check (learning_level in ('any','beginner','intermediate','advanced')),
  language text not null default '' check (char_length(language)<=35),
  last_signal_at timestamptz,
  enabled_since timestamptz,
  last_tool_at timestamptz,
  tool_usage jsonb not null default '[]'::jsonb check (jsonb_typeof(tool_usage)='array' and jsonb_array_length(tool_usage)<=3),
  evidence jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence)='array' and jsonb_array_length(evidence)<=200),
  decisions jsonb not null default '[]'::jsonb check (jsonb_typeof(decisions)='array' and jsonb_array_length(decisions)<=40),
  updated_at timestamptz not null default now()
);
alter table public.vibe_online_intelligence enable row level security;
revoke all on public.vibe_online_intelligence from public, anon, authenticated;
-- All access via a fixed, authenticated RPC; no client writes to the table.
create or replace function public.vibe_online_intelligence_apply(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); r public.vibe_online_intelligence%rowtype;
 t text; old_item jsonb; item jsonb; next_items jsonb; delta numeric; w numeric; stamp timestamptz := statement_timestamp();
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.profiles p where p.id=uid and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then raise exception 'Account unavailable' using errcode='42501'; end if;
 if p_action not in ('get','preferences','signal','tool','reset') or p_action is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4096 then raise exception 'Invalid action' using errcode='22023'; end if;
 -- Direct PostgREST callers must not bypass server-side feature gating.
 -- Reset remains available even while the feature is disabled.
 if p_action<>'reset' and not exists(select 1 from public.vibe_online_intelligence_config where singleton and enabled) then raise exception 'Personalization unavailable' using errcode='42501'; end if;
 if p_action='get' then
   select * into r from public.vibe_online_intelligence where user_id=uid;
   if not found then return jsonb_build_object('enabled',false,'interests','[]'::jsonb,'teachingFormat','mixed','learningLevel','any','language','','evidence','[]'::jsonb,'decisions','[]'::jsonb,'toolUsage','[]'::jsonb); end if;
 else
   insert into public.vibe_online_intelligence(user_id) values(uid) on conflict do nothing;
   select * into r from public.vibe_online_intelligence where user_id=uid for update;
   if p_action='reset' then
     update public.vibe_online_intelligence set enabled=false,interests='[]',teaching_format='mixed',learning_level='any',language='',last_signal_at=null,enabled_since=null,last_tool_at=null,tool_usage='[]',evidence='[]',decisions='[]',updated_at=stamp where user_id=uid returning * into r;
   elsif p_action='preferences' then
     if jsonb_typeof(p_payload->'enabled') is distinct from 'boolean' or jsonb_typeof(p_payload->'topics') is distinct from 'array' or coalesce(p_payload->>'teachingFormat','') not in ('slides','whiteboard','discussion','mixed') or coalesce(p_payload->>'learningLevel','') not in ('any','beginner','intermediate','advanced') or jsonb_typeof(p_payload->'language') is distinct from 'string' or char_length(p_payload->>'language')>35 then raise exception 'Invalid preferences' using errcode='22023'; end if;
     if jsonb_array_length(p_payload->'topics')>12 then raise exception 'Too many topics' using errcode='22023'; end if;
     next_items:='[]';
     if (p_payload->>'enabled')::boolean then
       for item in select value from jsonb_array_elements(p_payload->'topics') loop
         if jsonb_typeof(item)<>'string' then raise exception 'Invalid topic' using errcode='22023'; end if;
         t:=lower(trim(item#>>'{}'));
         if char_length(t)<2 or char_length(t)>48 or t~'[^[:alnum:] ]' then raise exception 'Invalid topic' using errcode='22023'; end if;
         if not exists(select 1 from jsonb_array_elements(next_items) x where x->>'topic'=t) then
           select x into old_item from jsonb_array_elements(r.interests) x where x->>'topic'=t;
           next_items:=next_items || jsonb_build_array(coalesce(old_item,jsonb_build_object('topic',t,'weight',3,'updatedAt',stamp)));
         end if;
       end loop;
     end if;
     update public.vibe_online_intelligence set enabled=(p_payload->>'enabled')::boolean,interests=next_items,teaching_format=p_payload->>'teachingFormat',learning_level=p_payload->>'learningLevel',language=p_payload->>'language',
       enabled_since=case when (p_payload->>'enabled')::boolean then coalesce(r.enabled_since,stamp) else null end,
       tool_usage=case when (p_payload->>'enabled')::boolean then r.tool_usage else '[]'::jsonb end,
       evidence=case when (p_payload->>'enabled')::boolean then r.evidence else '[]'::jsonb end,
       decisions=case when (p_payload->>'enabled')::boolean then r.decisions else '[]'::jsonb end,
       last_signal_at=case when (p_payload->>'enabled')::boolean then r.last_signal_at else null end,
       last_tool_at=case when (p_payload->>'enabled')::boolean then r.last_tool_at else null end,updated_at=stamp where user_id=uid returning * into r;
   elsif p_action='tool' and r.enabled then
     t:=p_payload->>'tool';
     if t is null or t not in ('slides','whiteboard','discussion') then raise exception 'Invalid tool' using errcode='22023'; end if;
     if r.last_tool_at is null or r.last_tool_at <= stamp-interval '15 seconds' then
       select x into old_item from jsonb_array_elements(r.tool_usage) x where x->>'tool'=t;
       w:=case when old_item is null or (old_item->>'at')::numeric < extract(epoch from stamp-interval '30 days')*1000 then 1 else least(100,(old_item->>'count')::numeric+1) end;
       select coalesce(jsonb_agg(x),'[]'::jsonb) into next_items from jsonb_array_elements(r.tool_usage) x where x->>'tool'<>t;
       next_items:=next_items||jsonb_build_array(jsonb_build_object('tool',t,'count',w,'at',floor(extract(epoch from stamp)*1000)));
       update public.vibe_online_intelligence set tool_usage=next_items,last_tool_at=stamp,updated_at=stamp where user_id=uid returning * into r;
     end if;
   elsif p_action='signal' and r.enabled then
     delta:=case p_payload->>'kind' when 'search' then 1 when 'join_intent' then 2 when 'useful' then 4 when 'not_interested' then -4 else null end;
     if delta is null or jsonb_typeof(p_payload->'topics') is distinct from 'array' then raise exception 'Invalid signal' using errcode='22023'; end if;
     if jsonb_array_length(p_payload->'topics')>12 then raise exception 'Too many topics' using errcode='22023'; end if;
     if r.last_signal_at is null or r.last_signal_at <= stamp - interval '5 seconds' then
       next_items:='[]';
       for item in select value from jsonb_array_elements(r.interests) loop
         t:=item->>'topic';
         if (p_payload->'topics') ? t then
           w:=greatest(-20,least(20,(item->>'weight')::numeric * power(2::numeric,-greatest(0,extract(epoch from (stamp-(item->>'updatedAt')::timestamptz)))/2592000)+delta));
           item:=jsonb_build_object('topic',t,'weight',w,'updatedAt',stamp);
         end if;
         next_items:=next_items||jsonb_build_array(item);
       end loop;
       update public.vibe_online_intelligence set interests=next_items,last_signal_at=stamp,updated_at=stamp where user_id=uid returning * into r;
     end if;
   end if;
 end if;
 return jsonb_build_object('enabled',r.enabled,'interests',r.interests,'teachingFormat',r.teaching_format,'learningLevel',r.learning_level,'language',r.language,
   'toolUsage',case when r.enabled then r.tool_usage else '[]'::jsonb end,
   'evidence',case when r.enabled then (select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(r.evidence) x where (x->>'observedAt')::numeric>=extract(epoch from stamp-interval '90 days')*1000) else '[]'::jsonb end,
   'decisions',case when r.enabled then (select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(r.decisions) x where (x->>'at')::numeric>=extract(epoch from stamp-interval '90 days')*1000) else '[]'::jsonb end);
end; $$;
revoke all on function public.vibe_online_intelligence_apply(text,jsonb) from public, anon, authenticated;
grant execute on function public.vibe_online_intelligence_apply(text,jsonb) to authenticated;

-- Trusted canonical assessment/resource delivery adapter only. The caller must obtain
-- IDs, result and difficulty from server-verified source records; never from browser input.
-- Do not connect this RPC until the source authority and privacy policy are verified.
create or replace function public.vibe_online_intelligence_verified_event(p_user uuid,p_kind text,p_event jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare r public.vibe_online_intelligence%rowtype; stamp timestamptz:=statement_timestamp(); at_ms numeric; items jsonb; cap integer; time_key text; event_id text; skill_id text; clean jsonb;
begin
 if p_user is null or p_kind is null or p_kind not in ('evidence','decision') or p_event is null or jsonb_typeof(p_event)<>'object' or pg_column_size(p_event)>1024 then raise exception 'Invalid verified event' using errcode='22023'; end if;
 event_id:=p_event->>'id'; skill_id:=p_event->>'skill';
 if event_id is null or event_id !~ '^[a-zA-Z0-9_-]{1,100}$' or skill_id is null or skill_id !~ '^[a-zA-Z0-9_-]{1,100}$' then raise exception 'Invalid source identifiers' using errcode='22023'; end if;
 time_key:=case when p_kind='evidence' then 'observedAt' else 'at' end;
 if jsonb_typeof(p_event->time_key) is distinct from 'number' then raise exception 'Invalid event time' using errcode='22023'; end if;
 at_ms:=(p_event->>time_key)::numeric;
 if at_ms<>floor(at_ms) or at_ms>extract(epoch from stamp)*1000 or at_ms<extract(epoch from stamp-interval '90 days')*1000 then return false; end if;
 if not exists(select 1 from public.vibe_online_intelligence_config where singleton and enabled) then return false; end if;
 select * into r from public.vibe_online_intelligence where user_id=p_user for update;
 if not found or not r.enabled or r.enabled_since is null or at_ms<floor(extract(epoch from r.enabled_since)*1000) then return false; end if;
 if p_kind='evidence' then
   if jsonb_typeof(p_event->'correct') is distinct from 'boolean' or jsonb_typeof(p_event->'difficulty') is distinct from 'number' or coalesce(p_event->>'difficulty','') not in ('1','2','3') then raise exception 'Invalid evidence' using errcode='22023'; end if;
   clean:=jsonb_build_object('id',event_id,'skill',skill_id,'correct',p_event->'correct','difficulty',p_event->'difficulty','observedAt',at_ms); items:=r.evidence; cap:=200;
 else
   if coalesce(p_event->>'action','') not in ('review','practice','extend') then raise exception 'Invalid decision' using errcode='22023'; end if;
   clean:=jsonb_build_object('id',event_id,'skill',skill_id,'action',p_event->>'action','at',at_ms); items:=r.decisions; cap:=40;
 end if;
 if exists(select 1 from jsonb_array_elements(items) x where x->>'id'=event_id) then return false; end if;
 select coalesce(jsonb_agg(x order by (x->>time_key)::numeric desc),'[]'::jsonb) into items from (select x from jsonb_array_elements(items||jsonb_build_array(clean)) x where (x->>time_key)::numeric>=extract(epoch from stamp-interval '90 days')*1000 order by (x->>time_key)::numeric desc limit cap) kept;
 if p_kind='evidence' then update public.vibe_online_intelligence set evidence=items,updated_at=stamp where user_id=p_user;
 else update public.vibe_online_intelligence set decisions=items,updated_at=stamp where user_id=p_user; end if;
 return true;
end; $$;
revoke all on function public.vibe_online_intelligence_verified_event(uuid,text,jsonb) from public, anon, authenticated;
grant execute on function public.vibe_online_intelligence_verified_event(uuid,text,jsonb) to service_role;

-- Canonical live assessment evidence bridge. Map only reviewed, non-sensitive skills.
-- access: service-only public.vibe_online_verified_quiz_map
-- authorization-test: public.vibe_online_verified_quiz_map scripts/test-vibe-online-intelligence-db.mjs
create table if not exists public.vibe_online_verified_quiz_map (
 prompt_id uuid primary key references vibe_live.prompts(id) on delete cascade,
 skill_id text not null check (skill_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 difficulty smallint not null check (difficulty between 1 and 3),
 content_fingerprint text not null check (content_fingerprint ~ '^[0-9a-f]{32}$'),
 created_at timestamptz not null default now()
);
alter table public.vibe_online_verified_quiz_map enable row level security;
revoke all on public.vibe_online_verified_quiz_map from public, anon, authenticated;
grant select on public.vibe_online_verified_quiz_map to service_role;
create or replace function public.vibe_online_exact_quiz_result(p_body text,p_key text,p_answer text)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare line text; choice text; choices text[]:=array[]::text[]; expected text; key_text text;
begin
 if p_body is null or p_key is null or p_answer is null or char_length(p_body)>4000 then return null; end if;
 for line in select regexp_split_to_table(p_body,E'\\r?\\n') loop
   line:=btrim(line);
   if line ~ '^[A-Za-z][.):]' then
     expected:=chr(65+coalesce(array_length(choices,1),0));
     if coalesce(array_length(choices,1),0)>=6 or left(line,3)<>expected||'. ' then return null; end if;
     choice:=btrim(substr(line,4));
     if char_length(choice) not between 1 and 140 then return null; end if;
     choices:=array_append(choices,expected||'. '||choice);
   end if;
 end loop;
 if coalesce(array_length(choices,1),0)<2 then return null; end if;
 key_text:=btrim(split_part(p_key,E'\n\nExplanation: ',1));
 if not (key_text=any(choices)) or not (btrim(p_answer)=any(choices)) then return null; end if;
 return key_text=btrim(p_answer);
end; $$;
revoke all on function public.vibe_online_exact_quiz_result(text,text,text) from public, anon, authenticated;

-- Trusted editorial registration, not a public host action.
create or replace function public.vibe_online_register_verified_quiz(p_prompt uuid,p_skill text,p_difficulty smallint)
returns boolean language plpgsql security definer set search_path='' as $$
declare q vibe_live.prompts%rowtype;
begin
 if p_prompt is null or p_skill is null or p_skill !~ '^[a-zA-Z0-9_-]{1,100}$' or p_difficulty is null or p_difficulty not between 1 and 3 then raise exception 'Invalid quiz mapping' using errcode='22023'; end if;
 select prompt.* into q from vibe_live.prompts prompt join vibe_live.sessions room on room.id=prompt.session_id
 where prompt.id=p_prompt and prompt.kind='quiz' and room.mode='open' and room.class_id is null and room.school_id is null and room.group_id is null;
 if not found or public.vibe_online_exact_quiz_result(q.body,q.answer_key,btrim(split_part(q.answer_key,E'\n\nExplanation: ',1))) is distinct from true then return false; end if;
 insert into public.vibe_online_verified_quiz_map(prompt_id,skill_id,difficulty,content_fingerprint)
 values(q.id,p_skill,p_difficulty,md5(jsonb_build_array(q.body,q.answer_key)::text)) on conflict(prompt_id) do nothing;
 return found;
end; $$;
revoke all on function public.vibe_online_register_verified_quiz(uuid,text,smallint) from public, anon, authenticated;
grant execute on function public.vibe_online_register_verified_quiz(uuid,text,smallint) to service_role;

-- No caller-supplied IDs, answers, skill labels or scores. Resolve identity
-- from auth.uid(), and source records from the canonical private live schema.
create or replace function public.vibe_online_sync_assessments()
returns integer language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); r public.vibe_online_intelligence%rowtype; row_data record; imported integer:=0; stamp timestamptz:=statement_timestamp();
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.profiles p where p.id=uid and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then return 0; end if;
 select * into r from public.vibe_online_intelligence where user_id=uid for update;
 if not found or not r.enabled or r.enabled_since is null then return 0; end if;
 if not exists(select 1 from public.vibe_online_intelligence_config where singleton and enabled) then return 0; end if;
 for row_data in
   select q.id,m.skill_id,m.difficulty,a.submitted_at,
          public.vibe_online_exact_quiz_result(q.body,q.answer_key,a.body) as correct
   from public.students s
   join vibe_live.responses a on a.student_id=s.id
   join vibe_live.prompts q on q.id=a.prompt_id
   join vibe_live.sessions room on room.id=q.session_id
   join vibe_live.participants member on member.session_id=room.id and member.student_id=s.id
   join public.vibe_online_verified_quiz_map m on m.prompt_id=q.id
   where s.profile_id=uid and s.deleted_at is null and (select count(*) from public.students own where own.profile_id=uid and own.deleted_at is null)=1 and room.mode='open' and room.class_id is null
     and room.school_id is null and room.group_id is null and room.status='ended' and room.teacher_id<>uid
     and q.kind='quiz' and q.revealed and q.answer_key is not null
     and m.content_fingerprint=md5(jsonb_build_array(q.body,q.answer_key)::text)
     and a.submitted_at>=greatest(r.enabled_since,stamp-interval '90 days')
     and a.submitted_at<=stamp and a.submitted_at>=member.joined_at
     and public.vibe_online_exact_quiz_result(q.body,q.answer_key,a.body) is not null
     and not exists(select 1 from jsonb_array_elements(r.evidence) e where e->>'id'=q.id::text)
     and (jsonb_array_length(r.evidence)<200 or floor(extract(epoch from a.submitted_at)*1000)>coalesce((select min((e->>'observedAt')::numeric) from jsonb_array_elements(r.evidence) e),0))
   order by a.submitted_at desc,q.id limit 200
 loop
   if row_data.correct is not null then
    if public.vibe_online_intelligence_verified_event(uid,'evidence',jsonb_build_object(
       'id',row_data.id::text,'skill',row_data.skill_id,'difficulty',row_data.difficulty,'correct',row_data.correct,
       'observedAt',floor(extract(epoch from row_data.submitted_at)*1000))) then imported:=imported+1; end if;
   end if;
 end loop;
 return imported;
end; $$;
revoke all on function public.vibe_online_sync_assessments() from public, anon, authenticated;
grant execute on function public.vibe_online_sync_assessments() to authenticated;

-- Reviewed mapping of exact certified resource versions.
-- authorization-test: public.vibe_online_followup_map scripts/test-vibe-online-intelligence-db.mjs
create table if not exists public.vibe_online_followup_map (
 version_id uuid primary key references public.learning_resource_versions(id) on delete restrict,
 skill_id text not null check(skill_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
 difficulty smallint not null check(difficulty between 1 and 3)
);
alter table public.vibe_online_followup_map enable row level security;
revoke all on public.vibe_online_followup_map from public,anon,authenticated;
grant select on public.vibe_online_followup_map to authenticated;
grant select,insert,update,delete on public.vibe_online_followup_map to service_role;
create policy vibe_online_followup_read on public.vibe_online_followup_map for select to authenticated using (
 exists(select 1 from public.learning_resource_versions v join public.learning_resources r on r.id=v.resource_id
 where v.id=version_id and r.status='active' and r.visibility='public' and r.owner_type='platform'
 and r.asset_kind in ('learner_notes','worked_example','revision','remedial','enrichment')
 and v.lifecycle_status='certified' and v.certified_at is not null and v.rights_status in ('cleared','not_applicable'))
);
-- Invoker: canonical resource/version RLS always applies, in addition to explicit release gates.
create or replace function public.vibe_online_followup_catalogue(p_version uuid default null)
returns jsonb language sql security invoker set search_path='' as $$
 with profile as (select public.vibe_online_intelligence_apply('get') as p),
 skills as (select distinct e->>'skill' as skill from profile cross join lateral jsonb_array_elements(p->'evidence') e where p->>'enabled'='true'),
 choices as (
  select v.id,r.title,m.skill_id,m.difficulty,
   case when p_version is not null then jsonb_build_object('body',case when jsonb_typeof(v.payload->'content_text')='string' and btrim(v.payload->>'content_text')<>'' then v.payload->>'content_text' when jsonb_typeof(v.payload->'body')='string' then v.payload->>'body' else '' end) else null end as payload
  from public.vibe_online_followup_map m
  join skills s on s.skill=m.skill_id
  join public.learning_resource_versions v on v.id=m.version_id
  join public.learning_resources r on r.id=v.resource_id
  where auth.uid() is not null and (p_version is null or v.id=p_version)
    and r.status='active' and r.visibility='public' and r.owner_type='platform'
    and r.asset_kind in ('learner_notes','worked_example','revision','remedial','enrichment')
    and (r.grade is null or r.grade ~ '^(PP[12]|Grade ([1-9]|1[012])|Form [1-4])$')
    and v.lifecycle_status='certified' and v.certified_at is not null and v.rights_status in ('cleared','not_applicable')
    and char_length(btrim(case when jsonb_typeof(v.payload->'content_text')='string' and btrim(v.payload->>'content_text')<>'' then v.payload->>'content_text' when jsonb_typeof(v.payload->'body')='string' then v.payload->>'body' else '' end)) between 1 and 108000
  order by m.skill_id,m.difficulty,v.id limit 120
 ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'skill',skill_id,'level',difficulty,'payload',payload) order by skill_id,difficulty,id),'[]'::jsonb) from choices;
$$;
revoke all on function public.vibe_online_followup_catalogue(uuid) from public,anon,authenticated;
grant execute on function public.vibe_online_followup_catalogue(uuid) to authenticated;
-- Record a self-directed resource request, not a score or proof of reading.
create or replace function public.vibe_online_record_followup(p_version uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); m record; r public.vibe_online_intelligence%rowtype; stamp timestamptz:=statement_timestamp();
begin
 if uid is null or p_version is null then return false; end if;
 if not exists(select 1 from public.vibe_online_intelligence_config where singleton and enabled) then return false; end if;
 select * into r from public.vibe_online_intelligence where user_id=uid for update;
 if not found or not r.enabled or r.enabled_since is null then return false; end if;
 if not exists(select 1 from public.profiles p where p.id=uid and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then return false; end if;
 select x.skill_id,x.difficulty into m from public.vibe_online_followup_map x
 join public.learning_resource_versions v on v.id=x.version_id join public.learning_resources root on root.id=v.resource_id
 where x.version_id=p_version and root.status='active' and root.visibility='public' and root.owner_type='platform'
 and root.asset_kind in ('learner_notes','worked_example','revision','remedial','enrichment')
    and (root.grade is null or root.grade ~ '^(PP[12]|Grade ([1-9]|1[012])|Form [1-4])$')
 and v.lifecycle_status='certified' and v.certified_at is not null and v.rights_status in ('cleared','not_applicable')
 and char_length(btrim(case when jsonb_typeof(v.payload->'content_text')='string' and btrim(v.payload->>'content_text')<>'' then v.payload->>'content_text' when jsonb_typeof(v.payload->'body')='string' then v.payload->>'body' else '' end)) between 1 and 108000;
 if not found then return false; end if;
 if (select count(*) from jsonb_array_elements(r.evidence) e where e->>'skill'=m.skill_id and (e->>'observedAt')::numeric>=extract(epoch from stamp-interval '90 days')*1000)<3 then return false; end if;
 return public.vibe_online_intelligence_verified_event(uid,'decision',jsonb_build_object('id','resource-'||p_version::text,'skill',m.skill_id,'action',case m.difficulty when 1 then 'review' when 2 then 'practice' else 'extend' end,'at',floor(extract(epoch from stamp)*1000)));
end; $$;
revoke all on function public.vibe_online_record_followup(uuid) from public,anon,authenticated;
grant execute on function public.vibe_online_record_followup(uuid) to authenticated;

-- Explicit maintenance operation. No scheduler is created or enabled.
create or replace function public.vibe_online_prune_memory()
returns bigint language plpgsql security definer set search_path='' as $$
declare affected bigint; cutoff numeric:=extract(epoch from statement_timestamp()-interval '90 days')*1000;
begin
 update public.vibe_online_intelligence p set
 evidence=(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(p.evidence) x where (x->>'observedAt')::numeric>=cutoff),
 decisions=(select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(p.decisions) x where (x->>'at')::numeric>=cutoff)
 where exists(select 1 from jsonb_array_elements(p.evidence) x where (x->>'observedAt')::numeric<cutoff)
 or exists(select 1 from jsonb_array_elements(p.decisions) x where (x->>'at')::numeric<cutoff);
 get diagnostics affected = row_count; return affected;
end; $$;
revoke all on function public.vibe_online_prune_memory() from public,anon,authenticated;
grant execute on function public.vibe_online_prune_memory() to service_role;
