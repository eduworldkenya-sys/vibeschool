-- Restore admission for existing, confirmed email accounts without opening a new
-- signup method. Canonical identity, age, account state and room controls remain.
-- Apply after 20261203173028_v3_canonical_onboarding.sql; that release stays disabled.
begin;
create function private.v3_legacy_email_account(p_user uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(
  select 1 from auth.users u join auth.identities a on a.user_id=u.id
  where u.id=p_user and u.created_at<timestamptz '2026-12-04 00:00:00+00'
    and u.email_confirmed_at is not null and nullif(trim(u.email),'') is not null
    and a.provider='email' and lower(trim(a.identity_data->>'email'))=lower(trim(u.email))
 );
$$;
revoke all on function private.v3_legacy_email_account(uuid) from public,anon,authenticated;
do $repair$
declare src text; needle text;
begin
 src:=pg_get_functiondef('vibe_live.adult_learning_status(uuid)'::regprocedure);
 needle:='and exists(select 1 from auth.identities a where a.user_id=p.id and a.provider=''google'')';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected classroom age authority predecessor'; end if;
 execute replace(src,needle,'and ('||substr(needle,5)||' or private.v3_legacy_email_account(p.id))');
 src:=pg_get_functiondef('private.v3_onboarding_caller()'::regprocedure);
 needle:='or not exists(select 1 from auth.users u join auth.identities a on a.user_id=u.id where u.id=caller and u.email_confirmed_at is not null and a.provider=''google'' and a.identity_data->>''email_verified''=''true'' and lower(trim(a.identity_data->>''email''))=lower(trim(u.email)))';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected onboarding account authority predecessor'; end if;
 execute replace(src,needle,'or not ('||substr(needle,8)||' or private.v3_legacy_email_account(caller))');
end;
$repair$;
commit;
