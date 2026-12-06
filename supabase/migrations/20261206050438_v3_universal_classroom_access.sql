-- P0 #2348: separate ordinary invited learning from adult-only authority.
-- Preserve institutional room ACLs, genuine restrictions, existing identities,
-- past room registrations, and existing adult/creator functions.
begin;

create function vibe_live.ordinary_classroom_person(p_identity uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
  select 1 from public.vs_identities i
  join public.profiles p on p.id=i.auth_user_id
  where i.id=p_identity and i.kind='person'
    and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
    and (exists(select 1 from auth.identities a where a.user_id=p.id and a.provider='google')
         or private.v3_legacy_email_account(p.id))
    and private.v3_new_account_ready(p.id)
    and (select count(*) from public.vs_identities x where x.auth_user_id=p.id and x.kind='person')=1
    and not exists(select 1 from public.students s where s.id=i.id)
    -- Preserve the pilot's known-minor and explicit guardian safeguards. Age
    -- unknown alone is not a denial or an assertion that someone is an adult.
    and not exists(select 1 from private.v3_onboarding_receipts r where r.user_id=p.id and r.underage_declared_at is not null)
    and (p.date_of_birth is null or p.date_of_birth<=current_date-interval '18 years')
    and not exists(select 1 from public.students s where s.profile_id=p.id and s.deleted_at is null
      and s.date_of_birth>current_date-interval '18 years')
    and not exists(select 1 from public.independent_learner_identities l where l.user_id=p.id
      and (l.age_band='under_18' or l.account_state in ('guardian_review','suspended')
       or (l.account_state='restricted' and not coalesce((
         l.age_band='unconfirmed' and l.created_at=l.updated_at
         and l.learner_email_verified_at is not null and l.guardian_consent_request_id is null
         and l.grade_label is null
         and exists(select 1 from auth.users u join auth.identities a on a.user_id=u.id
            where u.id=l.user_id and u.email_confirmed_at is not null
              and l.learner_email_verified_at=u.email_confirmed_at
              and nullif(trim(u.email),'') is not null and a.provider='google'
              and a.identity_data->>'email_verified'='true'
              and lower(trim(a.identity_data->>'email'))=lower(trim(u.email)))
         and not exists(select 1 from public.learner_guardian_consent_requests g where g.learner_user_id=l.user_id)
         and not exists(select 1 from public.vs_managed_learners ml join public.vs_identities j on j.id=ml.learner_identity_id where j.auth_user_id=l.user_id)
       ),false))))
 );
$$;
revoke all on function vibe_live.ordinary_classroom_person(uuid) from public,anon,authenticated;

-- Exactly one participant key per account and stored room. Historical open-room
-- rows retain their key; ambiguous or revoked historical keys fail closed.
-- A new open room always uses the canonical person, never a school alias.
create function vibe_live.room_participant_key(p_user uuid,p_room uuid,p_mode text)
returns uuid language plpgsql stable set search_path='' as $$
declare person_key uuid; existing_key uuid; n integer;
begin
 if p_user is null then return null; end if;
 if p_mode in ('school','tuition','homeschool') then
   select count(*),min(s.id::text)::uuid into n,existing_key from public.students s
   where s.profile_id=p_user and vibe_live.eligible_student(s.id);
   return case when n=1 then existing_key end;
 end if;
 if p_mode is distinct from 'open' then return null; end if;
 select count(*),min(i.id::text)::uuid into n,person_key from public.vs_identities i
 where i.auth_user_id=p_user and vibe_live.ordinary_classroom_person(i.id);
 if n<>1 then return null; end if;
 if p_room is not null then
   select count(*),min(k.student_id::text)::uuid into n,existing_key
   from (select student_id from vibe_live.waiting_requests where session_id=p_room
         union select student_id from vibe_live.participants where session_id=p_room) k
   where exists(select 1 from public.students s where s.id=k.student_id and s.profile_id=p_user)
      or exists(select 1 from public.vs_identities i where i.id=k.student_id and i.auth_user_id=p_user);
   if n>1 then return null; end if;
   if n=1 then
     if existing_key=person_key then return person_key; end if;
     if vibe_live.eligible_student(existing_key) and vibe_live.adult_open_participant(existing_key)
       then return existing_key; end if;
     return null;
   end if;
 end if;
 return person_key;
end;
$$;
revoke all on function vibe_live.room_participant_key(uuid,uuid,text) from public,anon,authenticated;

-- Keep the current username projection and private view ACL.
create or replace view vibe_live.participant_directory with (security_invoker=true) as
 select s.id,s.profile_id,s.name,s.deleted_at from public.students s
 union all
 select i.id,i.auth_user_id,coalesce(nullif(btrim(i.username),''),nullif(btrim(i.display_name),''),'Viber'),null::timestamptz
 from public.vs_identities i
 where vibe_live.eligible_person(i.id) or vibe_live.ordinary_classroom_person(i.id);
revoke all on vibe_live.participant_directory from public,anon,authenticated;

create or replace function vibe_live.can_join(p_student uuid,p_host uuid,p_mode text,p_class uuid,p_school uuid,p_group uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (case when p_mode='open' then
   vibe_live.ordinary_classroom_person(p_student)
   or (vibe_live.eligible_student(p_student) and vibe_live.adult_open_participant(p_student))
   else vibe_live.eligible_student(p_student) end)
  and vibe_live.host_allowed(p_host,p_mode,p_class,p_school,p_group)
  and (
   (p_mode='school' and exists(select 1 from public.student_classes sc where sc.student_id=p_student and sc.class_id=p_class and sc.school_id=p_school and sc.is_current))
   or (p_mode='tuition' and exists(select 1 from public.vibetutor_student_invitations i where i.student_id=p_student and i.tutor_id=p_host and i.status='accepted'
     and (p_group is null or exists(select 1 from public.vibetutor_private_group_members gm where gm.group_id=p_group and gm.invitation_id=i.id))))
   or (p_mode='homeschool' and exists(select 1 from public.parent_student_links l where l.parent_id=p_host and l.student_id=p_student))
   or (p_mode='open' and p_group is null)
  );
$$;

create or replace function vibe_live.can_receive_invalidation(p_topic text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
  and exists(select 1 from public.profiles u where u.id=auth.uid() and u.account_status::text='active' and not coalesce(u.is_anonymized,false))
  and exists(select 1 from vibe_live.sessions r
   where p_topic='vibe-live:'||r.id::text and r.status in ('active','paused') and r.expires_at>now()
     and ((r.teacher_id=auth.uid() and vibe_live.host_allowed(r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id))
     or exists(select 1 from vibe_live.participants p where p.session_id=r.id
       and p.student_id=vibe_live.room_participant_key(auth.uid(),r.id,r.mode)
       and vibe_live.can_join(p.student_id,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id)
       and (r.mode<>'open' or exists(select 1 from vibe_live.waiting_requests w where w.session_id=r.id and w.student_id=p.student_id and w.status='admitted'))))
  );
$$;

-- Reuse the existing binding triggers (including admission and room ACLs).
create or replace function vibe_live.bind_participant_identity()
returns trigger language plpgsql set search_path='' as $$
declare mode_key text; profile_key uuid;
begin
 select r.mode into mode_key from vibe_live.sessions r where r.id=new.session_id;
 if exists(select 1 from public.students s where s.id=new.student_id) then
   if new.person_identity_id is not null then raise exception 'live_identity_conflict' using errcode='23514'; end if;
   select s.profile_id into profile_key from public.students s where s.id=new.student_id;
 elsif vibe_live.ordinary_classroom_person(new.student_id) then
   if new.person_identity_id is not null and new.person_identity_id<>new.student_id then raise exception 'live_identity_conflict' using errcode='23514'; end if;
   if mode_key is distinct from 'open' then raise exception 'live_not_authorized' using errcode='42501'; end if;
   select i.auth_user_id into profile_key from public.vs_identities i where i.id=new.student_id;
   new.person_identity_id:=new.student_id;
 else raise exception 'live_not_authorized' using errcode='42501';
 end if;
 if mode_key='open' and vibe_live.room_participant_key(profile_key,new.session_id,mode_key) is distinct from new.student_id
 then raise exception 'live_identity_conflict' using errcode='23514'; end if;
 return new;
end;
$$;

-- Patch canonical engines in place, with exact predecessor guards; no parallel
-- RPC or new external grant. A changed predecessor aborts the transaction.
do $repair$
declare src text; needle text; patch text; section text; revised text; a integer; b integer;
begin
 src:=pg_get_functiondef('vibe_live.bind_downstream_person()'::regprocedure);
 needle:='not vibe_live.eligible_person(participant_key)';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected downstream identity predecessor'; end if;
 execute replace(src,needle,'not vibe_live.ordinary_classroom_person(participant_key)');

 src:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 needle:=$old$select count(*), min(s.id::text)::uuid into learner_count,learner
 from public.students s where s.profile_id=caller and vibe_live.eligible_student(s.id);
 if learner_count<>1 then learner:=null; end if;
 if learner is null and learner_count=0 and p_class_id is null then
   select i.id into learner from public.vs_identities i
   where i.auth_user_id=caller and vibe_live.eligible_person(i.id);
 end if;$old$;
 patch:=$new$learner:=vibe_live.room_participant_key(caller,null,case when p_class_id is null then 'open' else 'school' end);
 if learner is null and p_class_id is null then
   learner:=vibe_live.room_participant_key(caller,null,'school');
 end if;$new$;
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected command identity predecessor'; end if;
 src:=replace(src,needle,patch);
 needle:='-- Permissions follow the stored room, never a client-provided classroom type.';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected stored room predecessor'; end if;
 src:=replace(src,needle,needle||chr(10)||' learner:=vibe_live.room_participant_key(caller,room.id,room.mode);');
 -- Resolve discovery and archive rows independently; never choose a school
 -- identity for a new open room merely because the user has a school role.
 a:=position('if p_action=''list'' then' in src); b:=position('if p_action=''start'' then' in src);
 if a=0 or b<=a then raise exception 'Unexpected room listing predecessor'; end if;
 section:=substring(src from a for b-a);
 revised:=replace(section,'can_join(learner,x.teacher_id','can_join(vibe_live.room_participant_key(caller,x.id,x.mode),x.teacher_id');
 revised:=replace(revised,'can_join(learner,r.teacher_id','can_join(vibe_live.room_participant_key(caller,r.id,r.mode),r.teacher_id');
 revised:=replace(revised,'session_id=x.id and w.student_id=learner','session_id=x.id and w.student_id=vibe_live.room_participant_key(caller,x.id,x.mode)');
 revised:=replace(revised,'session_id=x.id and p.student_id=learner','session_id=x.id and p.student_id=vibe_live.room_participant_key(caller,x.id,x.mode)');
 revised:=replace(revised,'session_id=r.id and w.student_id=learner','session_id=r.id and w.student_id=vibe_live.room_participant_key(caller,r.id,r.mode)');
 revised:=replace(revised,'session_id=r.id and p.student_id=learner','session_id=r.id and p.student_id=vibe_live.room_participant_key(caller,r.id,r.mode)');
 if revised=section or position('can_join(learner,' in revised)>0 or position('student_id=learner' in revised)>0 then raise exception 'Incomplete mode-scoped listing patch'; end if;
 src:=overlay(src placing revised from a for b-a);
 -- Unknown age does not confer private adult-contact authority. Breakouts
 -- already reject open mode; keep that guard intact.
 needle:='dm_student:=learner;'||chr(10)||'     dm_sender:=''learner'';'||chr(10)||'   end if;';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected direct message predecessor'; end if;
 src:=replace(src,needle,needle||chr(10)||$new$
   if room.mode='open' and (not vibe_live.adult_open_participant(dm_student)
      or vibe_live.adult_learning_status(room.teacher_id)<>'eligible')
   then raise exception 'live_not_authorized' using errcode='42501'; end if;
$new$);
 execute src;

 src:=pg_get_functiondef('vibe_live.mesh_command(uuid,uuid,text,uuid,bigint,text,uuid)'::regprocedure);
 needle:='(select count(*) from vibe_live.participant_directory x where x.profile_id=caller and x.deleted_at is null)=1';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected mesh caller predecessor'; end if;
 src:=replace(src,needle,'st.id=vibe_live.room_participant_key(caller,p_room,live_room.mode)');
 needle:='(select count(*) from vibe_live.participant_directory x where x.profile_id=s.learner_user and x.deleted_at is null)=1';
 if (length(src)-length(replace(src,needle,'')))/length(needle)<>1 then raise exception 'Unexpected mesh seat predecessor'; end if;
 execute replace(src,needle,'st.id=vibe_live.room_participant_key(s.learner_user,p_room,live_room.mode)');
end;
$repair$;

create or replace function public.live_asset_room_access(p_session uuid,p_teacher_only boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from vibe_live.sessions s where s.id=p_session
  and vibe_live.host_allowed(s.teacher_id,s.mode,s.class_id,s.school_id,s.group_id)
  and (s.teacher_id=auth.uid() or (not p_teacher_only and exists(
   select 1 from vibe_live.participants p where p.session_id=s.id
   and p.student_id=vibe_live.room_participant_key(auth.uid(),s.id,s.mode)
   and vibe_live.can_join(p.student_id,s.teacher_id,s.mode,s.class_id,s.school_id,s.group_id)
   and (s.mode<>'open' or exists(select 1 from vibe_live.waiting_requests w where w.session_id=s.id and w.student_id=p.student_id and w.status='admitted'))
  ))));
$$;
commit;

