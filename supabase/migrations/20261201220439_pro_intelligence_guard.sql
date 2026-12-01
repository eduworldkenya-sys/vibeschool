-- Preserve the canonical RPC signature; guard behavioral actions even for direct legacy callers.
-- Explicit preferences and canonical education evidence are not inferred activity.
alter function public.vibe_online_intelligence_apply(text,jsonb) rename to vibe_online_intelligence_apply_core;
revoke all on function public.vibe_online_intelligence_apply_core(text,jsonb) from public,anon,authenticated,service_role;
create function public.vibe_online_intelligence_apply(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.mini_active_account(auth.uid()),false) then
  raise exception 'Active account required' using errcode='42501'; end if;
 if p_action in ('signal','tool') and not coalesce(public.mini_verified_adult(auth.uid()),false) then
  raise exception 'Verified adult required for behavioral signals' using errcode='42501'; end if;
 return public.vibe_online_intelligence_apply_core(p_action,p_payload);
end $$;
revoke all on function public.vibe_online_intelligence_apply(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vibe_online_intelligence_apply(text,jsonb) to authenticated;

-- Pro discovery uses the canonical intelligence engine; no new profiling table,
-- no raw searches, watch-time, sensitive inference, or global feature activation.
create function public.pro_intelligence_apply(p_action text,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare actor uuid:=auth.uid(); eligible boolean; profile jsonb;
begin
 if actor is null or not coalesce(public.mini_active_account(actor),false) then
  raise exception 'Active account required' using errcode='42501'; end if;
 if p_action is null or p_action not in ('get','preferences','signal','tool','reset')
 or p_payload is null or jsonb_typeof(p_payload)<>'object' or pg_column_size(p_payload)>4096
 then raise exception 'Invalid action' using errcode='22023'; end if;
 eligible:=coalesce(public.mini_verified_adult(actor),false);
 if p_action='reset' or (p_action='preferences' and p_payload->'enabled'='false'::jsonb) then
  profile:=public.vibe_online_intelligence_apply('reset','{}'::jsonb);
 elsif not eligible then
  if p_action<>'get' then raise exception 'Verified adult required for Pro personalization' using errcode='42501'; end if;
  profile:=jsonb_build_object('enabled',false,'interests','[]'::jsonb,'teachingFormat','mixed','learningLevel','any','language','','evidence','[]'::jsonb,'decisions','[]'::jsonb,'toolUsage','[]'::jsonb);
 else
  profile:=public.vibe_online_intelligence_apply(p_action,p_payload);
 end if;
 return jsonb_build_object('eligible',eligible,'profile',profile);
end $$;
revoke all on function public.pro_intelligence_apply(text,jsonb) from public,anon,authenticated;
grant execute on function public.pro_intelligence_apply(text,jsonb) to authenticated;
