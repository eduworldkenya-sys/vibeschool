begin;

-- Extend the canonical auth-linked profile row. No parallel account or
-- preferences table is introduced; access remains bound to auth.uid().
alter table public.profiles
  add column if not exists preferences jsonb not null default '{}'::jsonb;

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.profiles'::regclass
      and conname='profiles_preferences_object_check'
  ) then
    alter table public.profiles
      add constraint profiles_preferences_object_check
      check (jsonb_typeof(preferences)='object');
  end if;
end
$migration$;

-- profiles_update_own is already scoped to id = auth.uid(). Keep the new
-- editable column explicit and preserve all existing authority-column grants.
grant select (preferences), update (preferences)
  on table public.profiles to authenticated;

comment on column public.profiles.preferences is
  'Allowlisted personal VibeSchool presentation and notification preferences; owned by auth.uid().';

commit;
