-- Read-only production/reconstruction contract for V3 person identity repair.
do $identity$ declare v_bad integer; v_def text; begin
  if to_regprocedure('public.vs_provision_person_identity(uuid)') is null then
    raise exception 'missing canonical person identity provisioner';
  end if;
  if to_regprocedure('public.vs_ensure_my_person_identity()') is null then
    raise exception 'missing self-scoped identity repair RPC';
  end if;

  if has_function_privilege('anon','public.vs_provision_person_identity(uuid)','EXECUTE')
     or has_function_privilege('authenticated','public.vs_provision_person_identity(uuid)','EXECUTE') then
    raise exception 'internal identity provisioner is exposed to application roles';
  end if;
  if has_function_privilege('anon','public.vs_ensure_my_person_identity()','EXECUTE')
     or not has_function_privilege('authenticated','public.vs_ensure_my_person_identity()','EXECUTE') then
    raise exception 'self identity repair RPC has incorrect grants';
  end if;

  select lower(pg_get_functiondef('public.vs_provision_person_identity(uuid)'::regprocedure)) into v_def;
  if position('on conflict (auth_user_id) do nothing' in v_def)=0
     or position('kind' in v_def)=0
     or position('username' in v_def)>0 then
    raise exception 'provisioner must be idempotent and must not assign usernames';
  end if;

  select lower(pg_get_functiondef('public.vs_ensure_my_person_identity()'::regprocedure)) into v_def;
  if position('auth.uid()' in v_def)=0
     or position('get_my_auth_access_state' in v_def)=0
     or position('account_status' in v_def)=0
     or position('is_anonymized' in v_def)=0 then
    raise exception 'self repair lacks actor, status, or anonymization checks';
  end if;

  select lower(pg_get_functiondef('public.handle_new_user()'::regprocedure)) into v_def;
  if position('vs_provision_person_identity(new.id)' in v_def)=0 then
    raise exception 'new auth user trigger does not provision the canonical person';
  end if;
  if position('role' in v_def)=0 or position('role-unclaimed' in v_def)=0 then
    raise exception 'new user role-unclaimed behavior is missing';
  end if;

  select count(*) into v_bad
  from auth.users u join public.profiles p on p.id=u.id
  left join public.vs_identities i on i.auth_user_id=u.id and i.kind='person'
  where u.email_confirmed_at is not null
    and p.account_status::text='active'
    and not coalesce(p.is_anonymized,false)
    and (u.raw_app_meta_data->>'provider'='google' or exists (
      select 1 from auth.identities ai where ai.user_id=u.id and ai.provider='google'
        and lower(coalesce(ai.identity_data->>'email_verified','false'))='true'
    ))
    and i.id is null;
  if v_bad<>0 then raise exception 'active verified Google accounts missing person identity: %',v_bad; end if;

  select count(*) into v_bad
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public'
    and p.proname = any(array[
      'vibezone_create_opportunity','vibezone_update_opportunity','vibezone_publish_opportunity',
      'vibezone_close_opportunity','vibezone_set_opportunity_saved','vibezone_list_saved_opportunities',
      'vibezone_contact_opportunity'
    ])
    and has_function_privilege('anon',p.oid,'EXECUTE');
  if v_bad<>0 then raise exception 'opportunity mutation RPC exposed to anon'; end if;
end $identity$;
