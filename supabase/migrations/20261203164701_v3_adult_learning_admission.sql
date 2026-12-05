-- P0 #2275: adult-only standalone classroom pilot; creator clearance is NOT
-- a learning permission. Preserve the canonical identity and room authorities.
begin;
alter table public.vs_identities add column live_adult_confirmed_at timestamptz;
-- The existing identity grants remain SELECT-only for authenticated users.
-- Only the self-scoped RPC below records the explicit learning attestation.

create function vibe_live.adult_learning_status(p_user uuid)
returns text language sql stable set search_path='' as $$
 select case
  when not exists (
    select 1 from public.profiles p
    join public.vs_identities i on i.auth_user_id=p.id and i.kind='person'
    where p.id=p_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
      and exists(select 1 from auth.identities a where a.user_id=p.id and a.provider='google')
  ) then 'blocked'
  when exists(select 1 from public.profiles p where p.id=p_user and p.date_of_birth>current_date-interval '18 years')
    or exists(select 1 from public.students s where s.profile_id=p_user and s.deleted_at is null
      and s.date_of_birth>current_date-interval '18 years')
    or exists(select 1 from public.independent_learner_identities l where l.user_id=p_user
      and (l.age_band='under_18' or l.account_state in ('restricted','guardian_review','suspended')))
    then 'blocked'
  when exists(select 1 from public.profiles p where p.id=p_user and p.date_of_birth<=current_date-interval '18 years')
    or exists(select 1 from public.vs_identities i where i.auth_user_id=p_user and i.kind='person'
      and i.live_adult_confirmed_at is not null)
    then 'eligible'
  else 'confirm'
 end;
$$;
revoke all on function vibe_live.adult_learning_status(uuid) from public,anon,authenticated;

create function public.vibe_live_learning_age(p_confirm boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare
 caller uuid := auth.uid();
 state text;
begin
 if caller is null then raise exception 'live_not_authorized' using errcode='42501'; end if;
 state:=vibe_live.adult_learning_status(caller);
 if p_confirm is true and state='confirm' then
   update public.vs_identities set live_adult_confirmed_at=coalesce(live_adult_confirmed_at,now())
     where auth_user_id=caller and kind='person';
   state:=vibe_live.adult_learning_status(caller);
 end if;
 return state;
end;
$$;
revoke all on function public.vibe_live_learning_age(boolean) from public,anon,authenticated;
grant execute on function public.vibe_live_learning_age(boolean) to authenticated;

create or replace function vibe_live.eligible_person(p_identity uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
   select 1 from public.vs_identities i
   where i.id=p_identity and i.kind='person'
     and vibe_live.adult_learning_status(i.auth_user_id)='eligible'
     and not exists(select 1 from public.students s where s.profile_id=i.auth_user_id and s.deleted_at is null)
     and not exists(select 1 from public.students s where s.id=i.id)
 );
$$;

-- Legacy linked learners retain their existing student authority; open rooms
-- also require the adult pilot check. School/tuition/homeschool modes retain
-- their original authorization and consent paths.
create function vibe_live.adult_open_participant(p_participant uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
  select 1 from public.students s where s.id=p_participant and s.deleted_at is null
    and vibe_live.adult_learning_status(s.profile_id)='eligible'
  union all
  select 1 from public.vs_identities i where i.id=p_participant and i.kind='person'
    and not exists(select 1 from public.students s where s.id=p_participant)
    and vibe_live.adult_learning_status(i.auth_user_id)='eligible'
 );
$$;
revoke all on function vibe_live.adult_open_participant(uuid) from public,anon,authenticated;
do $repair$
declare
 src text := pg_get_functiondef('vibe_live.can_join(uuid,uuid,text,uuid,uuid,uuid)'::regprocedure);
 prior text := 'AND vibe_live.host_allowed(p_host,p_mode,p_class,p_school,p_group)';
begin
 if (length(src)-length(replace(src,prior,'')))/length(prior)<>1 then
   raise exception 'Adult pilot: unexpected can_join predecessor';
 end if;
 execute replace(src,prior,'AND (p_mode<>''open'' OR vibe_live.adult_open_participant(p_student)) '||prior);
end;
$repair$;
commit;
