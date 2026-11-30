-- Candidate migration: reviewed separately before installation.
-- Keep school publication authority intact. One listing per existing account.
begin;
alter table public.vibetutor_tutors
 add column if not exists online_published boolean not null default false;

-- Authenticated owners may manage their own rows under existing RLS, but a
-- listing created solely for Online must never acquire legacy tuition authority.
-- Source cannot be converted between Online-only and legacy by a client.
create or replace function public.vibetutor_guard_online_listing()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if (old.source is not distinct from 'online_vibetutor') <>
     (new.source is not distinct from 'online_vibetutor') then
   raise exception 'Listing surface cannot be changed' using errcode='42501';
  end if;
 end if;
 if new.source is not distinct from 'online_vibetutor' then
  if new.status <> 'paused' or new.teaching_mode <> 'online' then
   raise exception 'Online-only listings cannot grant school publication' using errcode='42501';
  end if;
  if new.online_published and not public.mini_verified_adult(new.profile_id) then
   raise exception 'Public creator age eligibility required' using errcode='42501';
  end if;
 elsif new.online_published then
  raise exception 'Online-only publication flag requires an Online listing' using errcode='42501';
 elsif new.status='published' and not exists(select 1 from public.profiles p where p.id=new.profile_id and p.role::text='teacher' and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then
  raise exception 'Legacy school tutor publication requires an active teacher' using errcode='42501';
 end if;
 return new;
end;
$$;
drop trigger if exists vibetutor_guard_online_listing on public.vibetutor_tutors;
create trigger vibetutor_guard_online_listing before insert or update
 on public.vibetutor_tutors for each row execute function public.vibetutor_guard_online_listing();
revoke all on function public.vibetutor_guard_online_listing() from public,anon,authenticated;

-- Existing school listings remain available to Online where they already
-- support remote lessons. Only the public fields needed by Online are exposed.
-- New Online creators must meet the existing verified-adult clearance for public
-- discovery; this is an age/account safety control, not a profession check.
-- The clearance is re-evaluated on every read, including after revocation.
create or replace view public.vibetutor_online_public_tutors
 with (security_invoker=false,security_barrier=true) as
 select t.profile_id,t.display_name,t.subjects,t.teaching_mode,t.rate_kes,
        t.available_days,t.bio,t.created_at,t.avatar_url
 from public.vibetutor_public_tutors t
 join public.profiles p on p.id=t.profile_id
 where t.teaching_mode in ('online','either') and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
 union all
 select t.profile_id,t.display_name,t.subjects,t.teaching_mode,t.rate_kes,
        t.available_days,t.bio,t.created_at,null::text as avatar_url
 from public.vibetutor_tutors t
 join public.profiles p on p.id=t.profile_id
 join public.mini_creator_clearances c on c.profile_id=t.profile_id
 where t.source='online_vibetutor' and t.status='paused' and t.online_published
   and t.teaching_mode='online' and p.account_status::text='active'
   and p.is_anonymized=false
   and c.revoked_at is null
   and c.verified_birthdate <= (current_date - interval '18 years')::date;
revoke all on public.vibetutor_online_public_tutors from public,anon,authenticated;
grant select on public.vibetutor_online_public_tutors to anon,authenticated;
commit;
