-- Canonical V3 account eligibility is independent of OAuth provider and
-- institutional roles. Replace the existing private account predicate only.
-- Owner checks, publishing confirmation, usernames, and VibeChat's separate
-- age, guardian, contact and blocking rules remain unchanged.
begin;
create or replace function private.vibezone_v3_account_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user_id is not null
    and p_user_id = auth.uid()
    and exists (
      select 1 from public.profiles p
      join public.vs_identities i on i.auth_user_id = p.id and i.kind = 'person'
      join auth.users u on u.id = p.id
      where p.id = p_user_id and p.account_status::text = 'active'
        and p.is_anonymized is false
        and nullif(btrim(u.email), '') is not null
        and u.email_confirmed_at is not null
    );
$$;
revoke all on function private.vibezone_v3_account_active(uuid) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
