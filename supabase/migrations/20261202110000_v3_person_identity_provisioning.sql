-- Repair the missing provisioning edge between authenticated profiles and the
-- canonical person identity registry.  A person identity is not an app role,
-- does not publish profile data, and does not invent a username.
begin;

create or replace function public.vs_provision_person_identity(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_identity_id uuid;
  v_kind text;
begin
  if p_user_id is null
    or not exists(select 1 from auth.users u where u.id = p_user_id)
    or not exists(select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'Active account profile required' using errcode = '28000';
  end if;

  insert into public.vs_identities(auth_user_id, kind)
  values (p_user_id, 'person')
  on conflict (auth_user_id) do nothing;

  select i.id, i.kind into v_identity_id, v_kind
  from public.vs_identities i
  where i.auth_user_id = p_user_id;

  if v_identity_id is null or v_kind is distinct from 'person' then
    raise exception 'Canonical person identity unavailable' using errcode = '23514';
  end if;

  return v_identity_id;
end;
$$;
revoke all on function public.vs_provision_person_identity(uuid) from public, anon, authenticated;
grant execute on function public.vs_provision_person_identity(uuid) to postgres, service_role;

-- The authenticated repair is strictly self-scoped.  Status, anonymization,
-- role, guardian consent, and age policy remain owned by their existing rules.
create or replace function public.vs_ensure_my_person_identity()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_access jsonb;
  v_identity_id uuid;
  v_username text;
begin
  if v_user_id is null then
    raise exception 'Sign in required' using errcode = '28000';
  end if;

  v_access := public.get_my_auth_access_state();
  if v_access->>'account_status' is distinct from 'active'
     or v_access->>'is_anonymized' is distinct from 'false' then
    raise exception 'Account unavailable' using errcode = '28000';
  end if;

  v_identity_id := public.vs_provision_person_identity(v_user_id);
  select i.username into v_username
  from public.vs_identities i
  where i.id = v_identity_id;

  return jsonb_build_object('identity_id', v_identity_id, 'username', v_username);
end;
$$;
revoke all on function public.vs_ensure_my_person_identity() from public, anon;
grant execute on function public.vs_ensure_my_person_identity() to authenticated;

-- Keep the existing canonical username claim path as the only way a person
-- receives a handle.  Identity provisioning itself intentionally leaves it
-- null until the owner chooses a globally unique username.
create or replace function public.vs_claim_my_username(p_username text)
returns jsonb language plpgsql security definer set search_path=public,auth,pg_temp as $$
declare
 v_uid uuid:=auth.uid();
 v_username text:=lower(trim(leading '@' from trim(coalesce(p_username,''))));
 v_id uuid;
 v_old text;
 v_access jsonb;
begin
 if v_uid is null then raise exception 'Sign in required' using errcode='28000'; end if;
 if v_username !~ '^[a-z][a-z0-9_]{2,23}$' then
  raise exception 'Invalid username' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtext(v_username)::bigint);
 if exists(select 1 from public.vs_username_reservations where username=v_username) then
  raise exception 'Username unavailable' using errcode='23505';
 end if;
 v_access:=public.get_my_auth_access_state();
 if v_access->>'account_status' is distinct from 'active' or v_access->>'is_anonymized' is distinct from 'false' then
  raise exception 'Account unavailable' using errcode='28000';
 end if;
 if not exists(select 1 from public.profiles where id=v_uid) then
  raise exception 'Account profile missing' using errcode='28000';
 end if;
 if exists(select 1 from public.global_public_profiles where lower(trim(username))=v_username and profile_id<>v_uid) then
  raise exception 'Username unavailable' using errcode='23505';
 end if;
 if exists(select 1 from public.global_public_profiles where profile_id=v_uid and username is not null and lower(trim(username))<>v_username) then
  raise exception 'Existing public username must be retained' using errcode='23505';
 end if;
 perform public.vs_provision_person_identity(v_uid);
 select id,username into v_id,v_old from public.vs_identities where auth_user_id=v_uid for update;
 if v_old is not null and v_old<>v_username then
  raise exception 'Username already set' using errcode='22023';
 end if;
 update public.vs_identities set username=v_username,updated_at=now() where id=v_id;
 return jsonb_build_object('identity_id',v_id,'username',v_username);
exception when unique_violation then
 raise exception 'Username unavailable' using errcode='23505';
end;
$$;
revoke all on function public.vs_claim_my_username(text) from public,anon;
grant execute on function public.vs_claim_my_username(text) to authenticated;

-- Supabase's auth.users trigger is the provisioning origin.  Keep existing
-- role-unclaimed profile semantics; add only the canonical person identity.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  begin
    insert into public.profiles (id, full_name, role, account_status)
    values (
      new.id,
      coalesce(new.raw_user_meta_data->>'full_name', ''),
      null,
      'active'::account_status
    )
    on conflict (id) do nothing;

    perform public.vs_provision_person_identity(new.id);
  exception when others then
    begin
      insert into public.signup_provisioning_failures
        (user_id, email, attempted_role, error_message)
      values (new.id, new.email, null, sqlerrm);
    exception when others then null;
    end;
  end;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.handle_new_user() to postgres, service_role;
comment on function public.handle_new_user() is
  'New auth users receive an active, role-unclaimed profile and canonical person identity. User-editable metadata never assigns application authority.';

-- Repair only active, non-anonymized, confirmed Google accounts.  Existing
-- names and usernames are untouched; all inserted identities begin username-free.
do $$
declare
  v_user_id uuid;
begin
  for v_user_id in
    select u.id
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.email_confirmed_at is not null
      and p.account_status::text = 'active'
      and not coalesce(p.is_anonymized, false)
      and (
        u.raw_app_meta_data->>'provider' = 'google'
        or exists (
          select 1
          from auth.identities ai
          where ai.user_id = u.id
            and ai.provider = 'google'
            and lower(coalesce(ai.identity_data->>'email_verified', 'false')) = 'true'
        )
      )
  loop
    perform public.vs_provision_person_identity(v_user_id);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
commit;
