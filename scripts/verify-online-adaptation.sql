-- Run against a disposable Supabase database AFTER the candidate migration.
begin read only;
do $verify$
declare name text; rel regclass; fn regprocedure;
begin
  foreach name in array array['vibe_online_intelligence_config','vibe_online_intelligence','vibe_online_verified_quiz_map','vibe_online_followup_map'] loop
    rel:=to_regclass('public.'||name);
    if rel is null then raise exception 'Missing table: %',name; end if;
    if not exists(select 1 from pg_class c where c.oid=rel and c.relrowsecurity) then raise exception 'RLS disabled: %',name; end if;
    if has_table_privilege('anon',rel,'SELECT') or has_table_privilege('anon',rel,'INSERT') or has_table_privilege('authenticated',rel,'INSERT') or has_table_privilege('authenticated',rel,'UPDATE') or has_table_privilege('authenticated',rel,'DELETE') then raise exception 'Unexpected browser table permission: %',name; end if;
    if name<>'vibe_online_followup_map' and has_table_privilege('authenticated',rel,'SELECT') then raise exception 'Private data accessible: %',name; end if;
  end loop;
  foreach name in array array['vibe_online_intelligence_verified_event(uuid,text,jsonb)','vibe_online_register_verified_quiz(uuid,text,smallint)','vibe_online_prune_memory()'] loop
    fn:=to_regprocedure('public.'||name);
    if fn is null then raise exception 'Missing function: %',name; end if;
    if has_function_privilege('anon',fn,'EXECUTE') or has_function_privilege('authenticated',fn,'EXECUTE') or not has_function_privilege('service_role',fn,'EXECUTE') then raise exception 'Incorrect service-only grant: %',name; end if;
  end loop;
  foreach name in array array['vibe_online_intelligence_apply(text,jsonb)','vibe_online_sync_assessments()','vibe_online_followup_catalogue(uuid)','vibe_online_record_followup(uuid)'] loop
    fn:=to_regprocedure('public.'||name);
    if fn is null then raise exception 'Missing function: %',name; end if;
    if has_function_privilege('anon',fn,'EXECUTE') or not has_function_privilege('authenticated',fn,'EXECUTE') then raise exception 'Incorrect authenticated RPC grant: %',name; end if;
  end loop;
  if exists(select 1 from pg_proc where oid='public.vibe_online_followup_catalogue(uuid)'::regprocedure and prosecdef) then raise exception 'Catalogue must preserve invoker RLS'; end if;
  if public.vibe_online_exact_quiz_result(E'Example?\nA. One\nB. Two','A. One','A. One') is distinct from true then raise exception 'Correct quiz result failed'; end if;
  if public.vibe_online_exact_quiz_result(E'Example?\nA. One\nB. Two','A. One','B. Two') is distinct from false then raise exception 'Incorrect quiz result failed'; end if;
  if public.vibe_online_exact_quiz_result(E'Example?\nA. One\nB. Two','A. One','Unscored answer') is not null then raise exception 'Free text was scored'; end if;
  if public.vibe_online_exact_quiz_result(E'Example?\nA. One\nC. Three','A. One','A. One') is not null then raise exception 'Ambiguous choices were scored'; end if;
  raise notice 'RLS, role grants, catalogue authority and basic SQL scorer checks passed';
end;
$verify$;
rollback;
