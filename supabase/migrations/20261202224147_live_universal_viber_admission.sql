-- Extend the existing admission and participant records to use the canonical
-- person identity for standalone adults. The old student_id wire key is kept
-- for compatibility; its typed foreign keys identify the actual authority.
-- This is the admission slice only. Do not release until downstream classroom,
-- presence, assessment, messaging, media and guardian acceptance pass.
begin;

create function vibe_live.eligible_person(p_identity uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
   select 1 from public.vs_identities i
   join public.profiles p on p.id=i.auth_user_id
   where i.id=p_identity and i.kind='person'
     and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
     and public.mini_verified_adult(p.id)
     and (p.date_of_birth is null or p.date_of_birth <= current_date - interval '18 years')
     -- A linked learner must continue through their existing safeguarding path.
     and not exists(select 1 from public.students s where s.profile_id=p.id and s.deleted_at is null)
     and not exists(select 1 from public.students s where s.id=i.id)
     and not exists(select 1 from public.independent_learner_identities l
       where l.user_id=p.id and (l.age_band='under_18' or l.account_state in ('guardian_review','suspended')))
 );
$$;
revoke all on function vibe_live.eligible_person(uuid) from public,anon,authenticated;

-- One key in the existing room tables, with an explicit FK to either a real
-- student or a canonical person. No artificial student or new membership table.
alter table vibe_live.waiting_requests drop constraint waiting_requests_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint waiting_requests_legacy_student_fkey foreign key(legacy_student_id) references public.students(id),
 add constraint waiting_requests_person_key_check check(person_identity_id is null or person_identity_id=student_id);

alter table vibe_live.participants drop constraint participants_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint participants_legacy_student_fkey foreign key(legacy_student_id) references public.students(id) on delete restrict,
 add constraint participants_person_key_check check(person_identity_id is null or person_identity_id=student_id);

create function vibe_live.bind_participant_identity()
returns trigger language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.students s where s.id=new.student_id) then
   if new.person_identity_id is not null then raise exception 'live_identity_conflict' using errcode='23514'; end if;
 elsif vibe_live.eligible_person(new.student_id) then
   if new.person_identity_id is not null and new.person_identity_id<>new.student_id then
     raise exception 'live_identity_conflict' using errcode='23514';
   end if;
   -- Standalone identities are never valid in institutional rooms.
   if not exists(select 1 from vibe_live.sessions r where r.id=new.session_id and r.mode='open') then
     raise exception 'live_not_authorized' using errcode='42501';
   end if;
   new.person_identity_id:=new.student_id;
 else
   raise exception 'live_not_authorized' using errcode='42501';
 end if;
 return new;
end;
$$;
revoke all on function vibe_live.bind_participant_identity() from public,anon,authenticated;
create trigger waiting_requests_bind_person before insert or update of student_id,person_identity_id
 on vibe_live.waiting_requests for each row execute function vibe_live.bind_participant_identity();
create trigger participants_bind_person before insert or update of student_id,person_identity_id
 on vibe_live.participants for each row execute function vibe_live.bind_participant_identity();

-- A private read-only projection for existing host waiting and roster results,
-- not a second identity registry or an externally accessible directory.
create view vibe_live.participant_directory with (security_invoker=true) as
 select s.id,s.profile_id,s.name,s.deleted_at from public.students s
 union all
 select i.id,i.auth_user_id,coalesce(nullif(btrim(i.display_name),''),'Viber'),null::timestamptz
 from public.vs_identities i where vibe_live.eligible_person(i.id);
revoke all on vibe_live.participant_directory from public,anon,authenticated;

-- Keep all existing room-specific checks, adding the person branch only for
-- open classrooms. The existing definer and its grants remain unchanged.
do $repair$
declare
 src text;
 prior text;
 next_text text;
begin
 src:=pg_get_functiondef('vibe_live.can_join(uuid,uuid,text,uuid,uuid,uuid)'::regprocedure);
 prior:='vibe_live.eligible_student(p_student)';
 next_text:='(vibe_live.eligible_student(p_student) OR (p_mode=''open'' AND vibe_live.eligible_person(p_student)))';
 if (length(src)-length(replace(src,prior,'')))/length(prior)<>1 then
   raise exception 'Universal Viber: unexpected can_join predecessor';
 end if;
 execute replace(src,prior,next_text);

 src:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 prior:='if learner_count<>1 then learner:=null; end if;';
 next_text:=prior||$body$
 if learner is null and learner_count=0 and p_class_id is null then
   select i.id into learner from public.vs_identities i
   where i.auth_user_id=caller and vibe_live.eligible_person(i.id);
 end if;
$body$;
 if (length(src)-length(replace(src,prior,'')))/length(prior)<>1 then
   raise exception 'Universal Viber: unexpected account resolution predecessor';
 end if;
 src:=replace(src,prior,next_text);

 prior:='from vibe_live.waiting_requests w join public.students s on s.id=w.student_id and s.deleted_at is null';
 if (length(src)-length(replace(src,prior,'')))/length(prior)<>1 then
   raise exception 'Universal Viber: unexpected waiting projection predecessor';
 end if;
 src:=replace(src,prior,replace(prior,'public.students','vibe_live.participant_directory'));

 prior:='from vibe_live.participants p join public.students s on s.id=p.student_id and s.deleted_at is null';
 if position(prior in src)=0 then
   raise exception 'Universal Viber: missing roster projection predecessor';
 end if;
 src:=replace(src,prior,replace(prior,'public.students','vibe_live.participant_directory'));
 execute src;
end;
$repair$;

commit;
