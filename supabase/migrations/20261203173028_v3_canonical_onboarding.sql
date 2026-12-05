-- #2348: onboarding receipts on the existing person/account authority.
-- Default disabled. Activation requires separately approved published policy versions.
begin;
create schema if not exists private;
create table private.v3_onboarding_release (
 singleton boolean primary key default true check(singleton),
 activated_at timestamptz,
 terms_version text, community_version text, privacy_version text,
 check(activated_at is null or (length(terms_version)>0 and length(community_version)>0 and length(privacy_version)>0 and terms_version is not null and community_version is not null and privacy_version is not null))
);
insert into private.v3_onboarding_release(singleton) values(true);
create table private.v3_onboarding_receipts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 profile_completed_at timestamptz,
 birth_date_checked_at timestamptz,
 underage_declared_at timestamptz
);
create table private.v3_onboarding_policy_events (
 user_id uuid not null references auth.users(id) on delete cascade,
 terms_version text not null, community_version text not null, privacy_version text not null,
 accepted_at timestamptz not null default now(),
 primary key(user_id,terms_version,community_version,privacy_version)
);
alter table private.v3_onboarding_release enable row level security;
alter table private.v3_onboarding_receipts enable row level security;
alter table private.v3_onboarding_policy_events enable row level security;
revoke all on private.v3_onboarding_release,private.v3_onboarding_receipts,private.v3_onboarding_policy_events from public,anon,authenticated;

-- Private tables are accessible only through the self-scoped RPCs; clients get no direct grants.
-- access: owner-only private.v3_onboarding_release
-- authorization-test: private.v3_onboarding_release scripts/test-v3-onboarding-db.mjs
-- access: owner-only private.v3_onboarding_receipts
-- authorization-test: private.v3_onboarding_receipts scripts/test-v3-onboarding-db.mjs
-- access: owner-only private.v3_onboarding_policy_events
-- authorization-test: private.v3_onboarding_policy_events scripts/test-v3-onboarding-db.mjs


-- Extend the #2346 authority, never create an alternate age predicate. A
-- declared minor cannot evade the existing confirmation RPC by retrying.
do $repair$
declare src text:=pg_get_functiondef('vibe_live.adult_learning_status(uuid)'::regprocedure);
 needle text:='when exists(select 1 from public.profiles p where p.id=p_user and p.date_of_birth>current_date-interval ''18 years'')';
begin
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected #2346 age authority predecessor'; end if;
 execute replace(src,needle,'when exists(select 1 from private.v3_onboarding_receipts r where r.user_id=p_user and r.underage_declared_at is not null) or '||substr(needle,6));
end;
$repair$;

-- Preserve the canonical age authority while preventing the legacy confirmation
-- endpoint from bypassing DOB validation after account onboarding activation.
create function private.v3_record_learning_age_confirmation(p_user uuid)
returns text language plpgsql set search_path='' as $$
declare state text;
begin
 if p_user is null or p_user is distinct from auth.uid() then raise exception 'live_not_authorized' using errcode='42501'; end if;
 state:=vibe_live.adult_learning_status(p_user);
 if state='confirm' then
  update public.vs_identities set live_adult_confirmed_at=coalesce(live_adult_confirmed_at,now()) where auth_user_id=p_user and kind='person';
 end if;
 return vibe_live.adult_learning_status(p_user);
end;
$$;
revoke all on function private.v3_record_learning_age_confirmation(uuid) from public,anon,authenticated;

create or replace function public.vibe_live_learning_age(p_confirm boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); state text;
begin
 if caller is null then raise exception 'live_not_authorized' using errcode='42501'; end if;
 state:=vibe_live.adult_learning_status(caller);
 if p_confirm is true and state='confirm' and not exists(select 1 from private.v3_onboarding_release where singleton and activated_at is not null) then
  return private.v3_record_learning_age_confirmation(caller);
 end if;
 return state;
end;
$$;

create function private.v3_onboarding_caller() returns uuid language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); access jsonb;
begin
 if caller is null then raise exception 'Sign in required' using errcode='42501'; end if;
 access:=public.get_my_auth_access_state();
 if access->>'account_status' is distinct from 'active' or access->>'is_anonymized' is distinct from 'false'
 or not exists(select 1 from auth.users u join auth.identities a on a.user_id=u.id where u.id=caller and u.email_confirmed_at is not null and a.provider='google' and a.identity_data->>'email_verified'='true' and lower(trim(a.identity_data->>'email'))=lower(trim(u.email)))
 then raise exception 'Account unavailable' using errcode='42501'; end if;
 perform public.vs_ensure_my_person_identity();
 return caller;
end;$$;
revoke all on function private.v3_onboarding_caller() from public,anon,authenticated;

create function public.v3_onboarding_state() returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid; cfg private.v3_onboarding_release%rowtype; receipt private.v3_onboarding_receipts%rowtype;
 is_new boolean; age_state text; missing_name boolean; missing_username boolean; missing_birth boolean; missing_policies boolean; initial_complete boolean; name text;
begin
 caller:=private.v3_onboarding_caller();
 select * into strict cfg from private.v3_onboarding_release where singleton;
 if cfg.activated_at is null then return jsonb_build_object('enabled',false); end if;
 select * into receipt from private.v3_onboarding_receipts where user_id=caller;
 select u.created_at>=cfg.activated_at,p.full_name into is_new,name from auth.users u join public.profiles p on p.id=u.id where u.id=caller;
 age_state:=public.vibe_live_learning_age(false);
 if age_state='blocked' then return jsonb_build_object('enabled',true,'blocked',true); end if;
 missing_name:=coalesce(is_new,false) and receipt.profile_completed_at is null;
 missing_username:=coalesce(is_new,false) and exists(select 1 from public.vs_identities i where i.auth_user_id=caller and i.username is null);
 missing_birth:=age_state='confirm' or (coalesce(is_new,false) and receipt.birth_date_checked_at is null and not exists(select 1 from public.profiles p where p.id=caller and p.date_of_birth<=current_date-interval '18 years'));
 missing_policies:=not exists(select 1 from private.v3_onboarding_policy_events e where e.user_id=caller and e.terms_version=cfg.terms_version and e.community_version=cfg.community_version and e.privacy_version=cfg.privacy_version);
 initial_complete:=not (missing_name or missing_username or missing_birth) and exists(select 1 from private.v3_onboarding_policy_events e where e.user_id=caller);
 return jsonb_build_object('enabled',true,'blocked',false,'newAccount',is_new,'initialComplete',initial_complete,'initialDisplayName',case when missing_name then coalesce(name,'') else '' end,'complete',not(missing_name or missing_username or missing_birth or missing_policies),'missing',jsonb_build_object('displayName',missing_name,'username',missing_username,'birthDate',missing_birth,'policies',missing_policies),'versions',jsonb_build_object('terms',cfg.terms_version,'community',cfg.community_version,'privacy',cfg.privacy_version));
end;$$;
revoke all on function public.v3_onboarding_state() from public,anon,authenticated;
grant execute on function public.v3_onboarding_state() to authenticated;

create function public.v3_onboarding_username_available(p_username text) returns boolean language plpgsql security definer set search_path='' as $$
declare caller uuid:=private.v3_onboarding_caller(); state jsonb; candidate text:=lower(trim(leading '@' from trim(coalesce(p_username,''))));
begin
 state:=public.v3_onboarding_state();
 if state->>'enabled' is distinct from 'true' or state->>'blocked'='true' or state#>>'{missing,username}' is distinct from 'true' or candidate !~ '^[a-z][a-z0-9_]{2,23}$' then return false; end if;
 return not exists(select 1 from public.vs_username_reservations where username=candidate)
 and not exists(select 1 from public.vs_identities where lower(username)=candidate and auth_user_id is distinct from caller)
 and not exists(select 1 from public.global_public_profiles where lower(trim(username))=candidate and profile_id<>caller);
end;$$;
revoke all on function public.v3_onboarding_username_available(text) from public,anon,authenticated;
grant execute on function public.v3_onboarding_username_available(text) to authenticated;

create function public.v3_complete_onboarding(p_display_name text default null,p_username text default null,p_birth_date date default null,p_versions jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare caller uuid:=private.v3_onboarding_caller(); state jsonb; cfg private.v3_onboarding_release%rowtype; claimed jsonb;
begin
 perform pg_advisory_xact_lock(hashtext('v3-onboarding:'||caller::text)::bigint);
 select * into strict cfg from private.v3_onboarding_release where singleton for share;
 state:=public.v3_onboarding_state();
 if state->>'enabled' is distinct from 'true' then raise exception 'Onboarding unavailable' using errcode='55000'; end if;
 if state->>'blocked'='true' then return jsonb_build_object('ok',false,'code','age_blocked'); end if;
 if state->>'complete'='true' then return jsonb_build_object('ok',true); end if;
 -- Reject forged/extra changes to existing profile fields by ignoring all fields
 -- not currently requested. Never persist the raw submitted DOB.
 if state#>>'{missing,birthDate}'='true' then
  if p_birth_date is null or p_birth_date>current_date or p_birth_date<current_date-interval '121 years' then raise exception 'Invalid birth date' using errcode='22023'; end if;
  if p_birth_date>current_date-interval '18 years' then
   insert into private.v3_onboarding_receipts(user_id,underage_declared_at) values(caller,now()) on conflict(user_id) do update set underage_declared_at=coalesce(private.v3_onboarding_receipts.underage_declared_at,excluded.underage_declared_at);
   return jsonb_build_object('ok',false,'code','age_blocked');
  end if;
 end if;
 if state#>>'{missing,policies}'='true' and p_versions is distinct from state->'versions' then raise exception 'Current policies must be accepted' using errcode='22023'; end if;
 if state#>>'{missing,displayName}'='true' and (p_display_name is null or length(trim(p_display_name)) not between 1 and 100) then raise exception 'Invalid display name' using errcode='22023'; end if;
 if state#>>'{missing,username}'='true' then
  if p_username is null then raise exception 'Username required' using errcode='22023'; end if;
  claimed:=public.vs_claim_my_username(p_username);
  if claimed->>'username' is distinct from lower(trim(leading '@' from trim(p_username))) then raise exception 'Username unavailable' using errcode='23505'; end if;
 end if;
 if state#>>'{missing,displayName}'='true' then
  update public.profiles set full_name=trim(p_display_name) where id=caller;
  update public.vs_identities set display_name=trim(p_display_name) where auth_user_id=caller and kind='person';
  insert into private.v3_onboarding_receipts(user_id,profile_completed_at) values(caller,now()) on conflict(user_id) do update set profile_completed_at=coalesce(private.v3_onboarding_receipts.profile_completed_at,excluded.profile_completed_at);
 end if;
 if state#>>'{missing,birthDate}'='true' then
  if private.v3_record_learning_age_confirmation(caller)<>'eligible' then raise exception 'Age eligibility unavailable' using errcode='42501'; end if;
  insert into private.v3_onboarding_receipts(user_id,birth_date_checked_at) values(caller,now()) on conflict(user_id) do update set birth_date_checked_at=coalesce(private.v3_onboarding_receipts.birth_date_checked_at,excluded.birth_date_checked_at);
 end if;
 if state#>>'{missing,policies}'='true' then
  insert into private.v3_onboarding_policy_events(user_id,terms_version,community_version,privacy_version) values(caller,cfg.terms_version,cfg.community_version,cfg.privacy_version) on conflict do nothing;
 end if;
 if public.v3_onboarding_state()->>'complete' is distinct from 'true' then raise exception 'Incomplete onboarding' using errcode='55000'; end if;
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function public.v3_complete_onboarding(text,text,date,jsonb) from public,anon,authenticated;
grant execute on function public.v3_complete_onboarding(text,text,date,jsonb) to authenticated;
-- Gate new accounts at the existing standalone classroom boundaries. Existing
-- accounts are not stopped mid-class by a new policy version.
create function private.v3_new_account_ready(p_user uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from private.v3_onboarding_release c where c.singleton and (
  c.activated_at is null or exists(select 1 from auth.users u where u.id=p_user and (
   u.created_at<c.activated_at or (
    vibe_live.adult_learning_status(u.id)='eligible'
    and exists(select 1 from public.vs_identities i where i.auth_user_id=u.id and i.kind='person' and i.username is not null)
    and exists(select 1 from private.v3_onboarding_receipts r where r.user_id=u.id and r.profile_completed_at is not null and (r.birth_date_checked_at is not null or exists(select 1 from public.profiles p where p.id=u.id and p.date_of_birth<=current_date-interval '18 years')))
    and exists(select 1 from private.v3_onboarding_policy_events e where e.user_id=u.id)
   )
  ))
 ));
$$;
revoke all on function private.v3_new_account_ready(uuid) from public,anon,authenticated;
do $repair$
declare src text; needle text;
begin
 src:=pg_get_functiondef('vibe_live.host_allowed(uuid,text,uuid,uuid,uuid)'::regprocedure);
 needle:='p_mode=''open'' and p_class is null and p_school is null and p_group is null';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected host authority predecessor'; end if;
 execute replace(src,needle,needle||' and private.v3_new_account_ready(p_host)');
 src:=pg_get_functiondef('vibe_live.eligible_person(uuid)'::regprocedure);
 needle:='vibe_live.adult_learning_status(i.auth_user_id)=''eligible''';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected person authority predecessor'; end if;
 execute replace(src,needle,needle||' and private.v3_new_account_ready(i.auth_user_id)');
 src:=pg_get_functiondef('vibe_live.adult_open_participant(uuid)'::regprocedure);
 needle:='vibe_live.adult_learning_status(s.profile_id)=''eligible''';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected participant authority predecessor'; end if;
 src:=replace(src,needle,needle||' and private.v3_new_account_ready(s.profile_id)');
 needle:='vibe_live.adult_learning_status(i.auth_user_id)=''eligible''';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected participant identity predecessor'; end if;
 execute replace(src,needle,needle||' and private.v3_new_account_ready(i.auth_user_id)');
end;
$repair$;
commit;
