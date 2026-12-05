-- P0 #2348/#2381: distinguish untouched automatic Google learner defaults
-- from actual safeguarding restrictions for the standalone adult pilot only.
-- Do not modify legacy learner rows, DOB, age bands, grants or room ACLs.
-- The existing self-scoped confirmation RPC remains the only attestation writer.
begin;
do $repair$
declare
 src text := pg_get_functiondef('vibe_live.adult_learning_status(uuid)'::regprocedure);
 needle text := 'l.account_state in (''restricted'',''guardian_review'',''suspended'')';
 replacement text := $predicate$
 (l.account_state in ('guardian_review','suspended') or
  (l.account_state='restricted' and not coalesce((
    l.age_band='unconfirmed'
    and l.created_at=l.updated_at
    and l.learner_email_verified_at is not null
    and l.guardian_consent_request_id is null
    and l.grade_label is null
    and exists(select 1 from auth.users u join auth.identities a on a.user_id=u.id
      where u.id=l.user_id and u.email_confirmed_at is not null
        and l.learner_email_verified_at=u.email_confirmed_at
        and nullif(trim(u.email),'') is not null
        and a.provider='google' and a.identity_data->>'email_verified'='true'
        and lower(trim(a.identity_data->>'email'))=lower(trim(u.email)))
    and not exists(select 1 from public.students s where s.profile_id=l.user_id)
    and not exists(select 1 from public.learner_guardian_consent_requests g where g.learner_user_id=l.user_id)
    and not exists(select 1 from public.vs_identities i join public.vs_managed_learners ml on ml.learner_identity_id=i.id where i.auth_user_id=l.user_id)
  ),false)))
 $predicate$;
begin
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then
   raise exception 'Unexpected pilot age authority predecessor';
 end if;
 -- Preserve the existing known-minor, account-state, legacy email and
 -- onboarding receipt checks; change only the narrow default predicate.
 execute replace(src,needle,replacement);
end;
$repair$;
commit;
