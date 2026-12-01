-- VibeSchool Pro extends the canonical global profile row; it does not create
-- a second account/profile table. Professional visibility is distinct from the
-- wider Global profile switch so opting in here cannot publish old content.
alter table public.global_public_profiles
  add column professional_public boolean not null default false,
  add column professional_headline text,
  add column professional_skills text,
  add column professional_location text,
  add column professional_available boolean not null default false,
  add column professional_rate text,
  add column professional_link text;

alter table public.global_public_profiles
  add constraint global_public_profiles_professional_public_ck
    check (not professional_public or (username is not null and display_name is not null)),
  add constraint global_public_profiles_professional_headline_ck
    check (professional_headline is null or char_length(professional_headline) <= 100),
  add constraint global_public_profiles_professional_skills_ck
    check (professional_skills is null or char_length(professional_skills) <= 250),
  add constraint global_public_profiles_professional_location_ck
    check (professional_location is null or char_length(professional_location) <= 80),
  add constraint global_public_profiles_professional_rate_ck
    check (professional_rate is null or char_length(professional_rate) <= 80),
  add constraint global_public_profiles_professional_link_ck
    check (professional_link is null or (char_length(professional_link) <= 2048 and professional_link ~ '^https?://')),
  add constraint global_public_profiles_professional_contact_ck
    check (not professional_public or (
      coalesce(display_name, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_headline, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_skills, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_rate, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_link, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
    ));

create index global_public_profiles_professional_discovery_idx
  on public.global_public_profiles(updated_at desc, profile_id)
  where professional_public = true;

-- Prevent direct authenticated table writes from publishing a profile before
-- the canonical person identity has a claimed username and an active account.
create function public.global_guard_professional_profile_visibility()
returns trigger language plpgsql security definer set search_path = public, auth, pg_temp as $$
declare v_username text; v_active boolean;
begin
  if not new.professional_public then return new; end if;
  select i.username into v_username
  from public.vs_identities i
  where i.auth_user_id = new.profile_id and i.kind = 'person';
  if v_username is null or new.username is distinct from v_username then
    raise exception 'Claim your canonical username before publishing a professional profile' using errcode='23514';
  end if;
  select p.account_status = 'active'::public.account_status and not p.is_anonymized
    into v_active from public.profiles p where p.id = new.profile_id;
  if coalesce(v_active, false) is not true then
    raise exception 'Account is not eligible to publish a professional profile' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.global_guard_professional_profile_visibility() from public, anon, authenticated;
create trigger global_public_profiles_professional_visibility_guard
before insert or update on public.global_public_profiles
for each row execute function public.global_guard_professional_profile_visibility();

-- These reads expose only fields intended for an opted-in professional page.
-- Account IDs, emails, bio, institution, county and the free-form location
-- input are intentionally omitted from these results.
create function public.global_discover_professional_profiles(p_query text default '', p_limit integer default 20)
returns table(username text, display_name text, avatar_url text, headline text, skills text,
  available boolean, rate text, link text, is_following boolean)
language sql stable security definer set search_path = public, auth, pg_temp as $$
  select i.username, pp.display_name, pp.avatar_url,
    pp.professional_headline, pp.professional_skills, pp.professional_available,
    pp.professional_rate, pp.professional_link,
    exists(select 1 from public.global_profile_follows f
      where f.follower_id = auth.uid() and f.followed_id = pp.profile_id)
  from public.global_public_profiles pp
  join public.vs_identities i on i.auth_user_id = pp.profile_id and i.kind = 'person'
  join public.profiles p on p.id = pp.profile_id
  where pp.professional_public = true and i.username is not null
    and pp.username = i.username and pp.display_name is not null
    and p.account_status = 'active'::public.account_status and p.is_anonymized = false
    and (length(btrim(coalesce(p_query, ''))) = 0
      or position(lower(left(btrim(p_query), 80)) in lower(i.username)) > 0
      or position(lower(left(btrim(p_query), 80)) in lower(pp.display_name)) > 0
      or position(lower(left(btrim(p_query), 80)) in lower(coalesce(pp.professional_headline, ''))) > 0
      or position(lower(left(btrim(p_query), 80)) in lower(coalesce(pp.professional_skills, ''))) > 0)
  order by pp.updated_at desc, i.username asc
  limit least(greatest(coalesce(p_limit, 20), 1), 30)
$$;
revoke all on function public.global_discover_professional_profiles(text, integer) from public;
grant execute on function public.global_discover_professional_profiles(text, integer) to anon, authenticated;

create function public.global_get_public_professional_profile(p_username text)
returns table(username text, display_name text, avatar_url text, headline text, skills text,
  available boolean, rate text, link text, is_following boolean)
language sql stable security definer set search_path = public, auth, pg_temp as $$
  select i.username, pp.display_name, pp.avatar_url,
    pp.professional_headline, pp.professional_skills, pp.professional_available,
    pp.professional_rate, pp.professional_link,
    exists(select 1 from public.global_profile_follows f
      where f.follower_id = auth.uid() and f.followed_id = pp.profile_id)
  from public.global_public_profiles pp
  join public.vs_identities i on i.auth_user_id = pp.profile_id and i.kind = 'person'
  join public.profiles p on p.id = pp.profile_id
  where lower(i.username) = lower(btrim(p_username))
    and pp.professional_public = true and pp.username = i.username
    and p.account_status = 'active'::public.account_status and p.is_anonymized = false
  limit 1
$$;
revoke all on function public.global_get_public_professional_profile(text) from public;
grant execute on function public.global_get_public_professional_profile(text) to anon, authenticated;

-- Existing follow storage remains canonical. A public professional profile is
-- eligible for the same follow action without changing generic profile rules.
create or replace function public.global_follow_profile(p_username text)
returns boolean language plpgsql security definer set search_path = public, auth, pg_temp as $$
declare v_target uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select pp.profile_id into v_target
  from public.global_public_profiles pp
  join public.profiles p on p.id = pp.profile_id
  where lower(pp.username) = lower(btrim(p_username))
    and (pp.is_public = true or pp.professional_public = true)
    and p.account_status = 'active'::public.account_status and p.is_anonymized = false;
  if v_target is null then raise exception 'Public profile not found'; end if;
  if v_target = auth.uid() then raise exception 'You cannot follow your own profile'; end if;
  insert into public.global_profile_follows(follower_id, followed_id)
    values(auth.uid(), v_target) on conflict do nothing;
  return true;
end $$;
revoke all on function public.global_follow_profile(text) from public;
grant execute on function public.global_follow_profile(text) to authenticated;

comment on column public.global_public_profiles.professional_public is 'Independent opt-in for VibeSchool Pro professional discovery; defaults private.';
comment on column public.global_public_profiles.professional_location is 'Owner-only free-form location; intentionally excluded from public professional RPCs.';
