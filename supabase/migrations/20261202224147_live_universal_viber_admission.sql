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


-- Extend downstream records without removing referential integrity from legacy
-- learners. Only an admitted, currently eligible canonical person in this
-- room may use the alternative FK. Existing classroom RPCs remain authority.
create function vibe_live.bind_downstream_person()
returns trigger language plpgsql set search_path='' as $$
declare
 participant_key uuid := (to_jsonb(new)->>TG_ARGV[0])::uuid;
 room_key uuid := (to_jsonb(new)->>TG_ARGV[1])::uuid;
 profile_key uuid;
begin
 if participant_key is null or exists(select 1 from public.students s where s.id=participant_key) then
   if new.person_identity_id is not null then
     raise exception 'live_identity_conflict' using errcode='23514';
   end if;
   return new;
 end if;
 if TG_ARGV[1]='prompt_id' then
   select p.session_id into room_key from vibe_live.prompts p where p.id=room_key;
 end if;
 if TG_NARGS=3 then
   profile_key := (to_jsonb(new)->>TG_ARGV[2])::uuid;
 end if;
 if (new.person_identity_id is not null and new.person_identity_id<>participant_key)
   or not vibe_live.eligible_person(participant_key)
   or not exists(
     select 1 from vibe_live.participants p
     join vibe_live.sessions r on r.id=p.session_id and r.mode='open'
     join vibe_live.waiting_requests w on w.session_id=p.session_id and w.student_id=p.student_id and w.status='admitted'
     join public.vs_identities i on i.id=p.person_identity_id
     where p.session_id=room_key and p.student_id=participant_key and p.person_identity_id=participant_key
       and (TG_NARGS<>3 or i.auth_user_id=profile_key)
   ) then raise exception 'live_not_authorized' using errcode='42501'; end if;
 new.person_identity_id:=participant_key;
 return new;
end;
$$;
revoke all on function vibe_live.bind_downstream_person() from public,anon,authenticated,service_role;

alter table vibe_live.responses
 drop constraint responses_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint responses_legacy_student_fkey foreign key(legacy_student_id) references public.students(id) on delete restrict,
 add constraint responses_person_key_check check(person_identity_id is null or (student_id is not null and person_identity_id=student_id));
create trigger responses_bind_person before insert or update of student_id,prompt_id,person_identity_id
 on vibe_live.responses for each row execute function vibe_live.bind_downstream_person('student_id','prompt_id');

alter table vibe_live.class_messages
 drop constraint class_messages_sender_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then sender_student_id end) stored,
 add constraint class_messages_legacy_student_fkey foreign key(legacy_student_id) references public.students(id),
 add constraint class_messages_person_key_check check(person_identity_id is null or (sender_student_id is not null and person_identity_id=sender_student_id));
create trigger class_messages_bind_person before insert or update of sender_student_id,session_id,person_identity_id,sender_profile_id
 on vibe_live.class_messages for each row execute function vibe_live.bind_downstream_person('sender_student_id','session_id','sender_profile_id');

alter table vibe_live.class_reports
 drop constraint class_reports_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint class_reports_legacy_student_fkey foreign key(legacy_student_id) references public.students(id),
 add constraint class_reports_person_key_check check(person_identity_id is null or (student_id is not null and person_identity_id=student_id));
create trigger class_reports_bind_person before insert or update of student_id,session_id,person_identity_id
 on vibe_live.class_reports for each row execute function vibe_live.bind_downstream_person('student_id','session_id');

alter table vibe_live.private_messages
 drop constraint private_messages_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint private_messages_legacy_student_fkey foreign key(legacy_student_id) references public.students(id),
 add constraint private_messages_person_key_check check(person_identity_id is null or (student_id is not null and person_identity_id=student_id));
create trigger private_messages_bind_person before insert or update of student_id,session_id,person_identity_id
 on vibe_live.private_messages for each row execute function vibe_live.bind_downstream_person('student_id','session_id');

alter table vibe_live.dm_typing
 drop constraint dm_typing_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint dm_typing_legacy_student_fkey foreign key(legacy_student_id) references public.students(id),
 add constraint dm_typing_person_key_check check(person_identity_id is null or (student_id is not null and person_identity_id=student_id));
create trigger dm_typing_bind_person before insert or update of student_id,session_id,person_identity_id
 on vibe_live.dm_typing for each row execute function vibe_live.bind_downstream_person('student_id','session_id');

alter table vibe_live.workbook_entries
 drop constraint workbook_entries_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint workbook_entries_legacy_student_fkey foreign key(legacy_student_id) references public.students(id) on delete restrict,
 add constraint workbook_entries_person_key_check check(person_identity_id is null or (student_id is not null and person_identity_id=student_id));
create trigger workbook_entries_bind_person before insert or update of student_id,session_id,person_identity_id
 on vibe_live.workbook_entries for each row execute function vibe_live.bind_downstream_person('student_id','session_id');

alter table vibe_live.breakout_messages
 drop constraint breakout_messages_sender_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then sender_student_id end) stored,
 add constraint breakout_messages_legacy_student_fkey foreign key(legacy_student_id) references public.students(id),
 add constraint breakout_messages_person_key_check check(person_identity_id is null or (sender_student_id is not null and person_identity_id=sender_student_id));
create trigger breakout_messages_bind_person before insert or update of sender_student_id,session_id,person_identity_id,sender_profile_id
 on vibe_live.breakout_messages for each row execute function vibe_live.bind_downstream_person('sender_student_id','session_id','sender_profile_id');

alter table vibe_live.mesh_pilot_seats
 drop constraint mesh_pilot_seats_student_id_fkey,
 add column person_identity_id uuid references public.vs_identities(id) on delete restrict,
 add column legacy_student_id uuid generated always as (case when person_identity_id is null then student_id end) stored,
 add constraint mesh_pilot_seats_legacy_student_fkey foreign key(legacy_student_id) references public.students(id) on delete cascade,
 add constraint mesh_pilot_seats_person_key_check check(person_identity_id is null or (student_id is not null and person_identity_id=student_id));
create trigger mesh_pilot_seats_bind_person before insert or update of student_id,room_id,person_identity_id,learner_user
 on vibe_live.mesh_pilot_seats for each row execute function vibe_live.bind_downstream_person('student_id','room_id','learner_user');


-- Preserve the exact canonical RPC, VibeMesh admission/device/epoch checks,
-- and private invalidation authority; replace only identity projections.
do $downstream$
declare src text; old text; replacement text;
begin
 src:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 foreach old in array array[
   'left join public.students s on s.id=q.sender_student_id and s.deleted_at is null',
   'left join public.students s on s.id=m.sender_student_id and s.deleted_at is null',
   'join public.students s on s.id=q.student_id and s.deleted_at is null',
   'join public.students s on s.id=w.student_id and s.deleted_at is null',
   'select 1 from public.students s where s.id=dm_student'
 ] loop
   if position(old in src)=0 then raise exception 'Universal Viber: missing downstream command projection %',old; end if;
   src:=replace(src,old,replace(old,'public.students','vibe_live.participant_directory'));
 end loop;
 execute src;

 -- Preserve admission and tuition consent; an open canonical person with
 -- no tuition relationship uses the already-authorized room-local conversation.
 src:=pg_get_functiondef('private.vibechat_live_tuition_room(uuid,uuid)'::regprocedure);
 old:='select 1 from public.students s where s.id=p_student and auth.uid() in (r.teacher_id,s.profile_id)';
 if position(old in src)=0 then raise exception 'Universal Viber: missing private conversation eligibility';end if;
 execute replace(src,old,replace(old,'public.students','vibe_live.participant_directory'));

 src:=pg_get_functiondef('vibe_live.mesh_command(uuid,uuid,text,uuid,bigint,text,uuid)'::regprocedure);
 if (length(src)-length(replace(src,'public.students','')))/length('public.students')<>4 then
   raise exception 'Universal Viber: unexpected mesh identity predecessor';
 end if;
 execute replace(src,'public.students','vibe_live.participant_directory');

 src:=pg_get_functiondef('vibe_live.can_receive_invalidation(text)'::regprocedure);
 old:='JOIN public.students s ON s.id=p.student_id AND s.profile_id=auth.uid()';
 if position(old in src)=0 then raise exception 'Universal Viber: missing private invalidation projection';end if;
 src:=replace(src,old,replace(old,'public.students','vibe_live.participant_directory'));
 old:='AND (SELECT count(*) FROM public.students mine';
 if position(old in src)=0 then raise exception 'Universal Viber: missing private invalidation cardinality';end if;
 src:=replace(src,old,replace(old,'public.students','vibe_live.participant_directory'));
 old:='WHERE mine.profile_id=auth.uid() AND vibe_live.eligible_student(mine.id))=1';
 replacement:='WHERE mine.profile_id=auth.uid() AND (vibe_live.eligible_student(mine.id) OR (r.mode=''open'' AND vibe_live.eligible_person(mine.id))))=1';
 if position(old in src)=0 then raise exception 'Universal Viber: missing private invalidation eligibility';end if;
 execute replace(src,old,replacement);
end;
$downstream$;

commit;
