-- Account-level V3 preferences belong to the universal auth profile.
-- Existing notification preferences remain untouched.
alter table public.profiles
  add column if not exists account_preferences jsonb not null default '{}'::jsonb;

-- Match the existing owner-row policy while keeping the profile column allowlist narrow.
grant update (account_preferences) on table public.profiles to authenticated;

comment on column public.profiles.account_preferences is
  'Universal account preferences for V3 appearance, language and privacy settings.';
