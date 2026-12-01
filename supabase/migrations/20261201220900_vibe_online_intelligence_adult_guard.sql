-- Reference #2255: harden the existing RPC in place; no separately callable unguarded core.
-- Preserve the existing canonical profile, global default-off flag and signature.
create or replace function public.vibe_online_intelligence_apply(p_action text, p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
 uid uuid := auth.uid(); r public.vibe_online_intelligence%rowtype;
 t text; old_item jsonb; item jsonb; next_items jsonb; delta numeric; w numeric; stamp timestamptz := statement_timestamp();
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if not exists(select 1 from public.profiles p where p.id=uid and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then raise exception 'Account unavailable' using errcode='42501'; end if;
 if p_action not in ('get','preferences','signal','tool','reset') or p_action is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4096 then raise exception 'Invalid action' using errcode='22023'; end if;
 -- Owner withdrawal is always allowed, including after clearance revocation or global shutdown.
 if p_action='preferences' and p_payload->'enabled'='false'::jsonb then
   p_action:='reset'; p_payload:='{}'::jsonb;
 end if;
 -- All legacy clients and direct PostgREST calls share the verified-adult boundary.
 -- Never expose an earlier behavioral profile to a now-ineligible account.
 if p_action<>'reset' and not coalesce(public.mini_verified_adult(uid),false) then
   if p_action='get' then
     return jsonb_build_object('enabled',false,'interests','[]'::jsonb,'teachingFormat','mixed','learningLevel','any','language','','evidence','[]'::jsonb,'decisions','[]'::jsonb,'toolUsage','[]'::jsonb);
   end if;
   raise exception 'Verified adult required for behavioral personalization' using errcode='42501';
 end if;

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
revoke all on function public.vibe_online_intelligence_apply(text,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.vibe_online_intelligence_apply(text,jsonb) to authenticated;
