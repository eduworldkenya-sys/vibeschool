-- Preserve the canonical person identity in ended-room study follow-up.
-- Runs after universal Viber admission and archive delivery, including on
-- clean chronological replay. Do not create artificial students.
BEGIN;
ALTER TABLE vibe_live.study_recipients
 DROP CONSTRAINT study_recipients_student_id_fkey,
 ADD COLUMN person_identity_id uuid REFERENCES public.vs_identities(id) ON DELETE RESTRICT,
 ADD COLUMN legacy_student_id uuid GENERATED ALWAYS AS
   (CASE WHEN person_identity_id IS NULL THEN student_id END) STORED,
 ADD CONSTRAINT study_recipients_legacy_student_fkey
   FOREIGN KEY(legacy_student_id) REFERENCES public.students(id),
 ADD CONSTRAINT study_recipients_person_key_check
   CHECK(person_identity_id IS NULL OR person_identity_id=student_id);

CREATE FUNCTION vibe_live.bind_study_recipient_person()
 RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF NEW.person_identity_id IS NULL THEN RETURN NEW; END IF;
 IF NEW.person_identity_id IS DISTINCT FROM NEW.student_id
    OR NOT vibe_live.eligible_person(NEW.person_identity_id)
    OR NOT EXISTS(
      SELECT 1 FROM vibe_live.study_assignments a
      JOIN vibe_live.sessions s ON s.id=a.source_session_id AND s.teacher_id=a.owner_id
      JOIN vibe_live.participants p ON p.session_id=s.id AND p.student_id=NEW.student_id
      JOIN vibe_live.waiting_requests w ON w.session_id=s.id AND w.student_id=p.student_id
      WHERE a.id=NEW.assignment_id AND a.mode='open' AND s.mode='open'
        AND (s.status='ended' OR s.expires_at<=now())
        AND a.revoked_at IS NULL
        AND p.person_identity_id=NEW.person_identity_id
        AND w.person_identity_id=NEW.person_identity_id AND w.status='admitted'
        AND vibe_live.can_join(p.student_id,a.owner_id,a.mode,a.class_id,a.school_id,a.group_id)
    ) THEN
   RAISE EXCEPTION 'live_not_authorized' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION vibe_live.bind_study_recipient_person() FROM public,anon,authenticated,service_role;
CREATE TRIGGER study_recipients_bind_person BEFORE INSERT OR UPDATE OF assignment_id,student_id,person_identity_id
 ON vibe_live.study_recipients FOR EACH ROW EXECUTE FUNCTION vibe_live.bind_study_recipient_person();

-- Extend the existing study command and retain its current public wrapper,
-- owner/material/revision checks, membership, revocation and answer privacy.
DO $migration$
DECLARE src text:=pg_get_functiondef('vibe_live.study_command(text,uuid,uuid,jsonb)'::regprocedure);
 old text; replacement text;
BEGIN
 old:=$a$insert into vibe_live.study_recipients(assignment_id,student_id)
  select p_id,st.id from public.students st where vibe_live.can_join(st.id,caller,mode_value,p_class,school,group_value)
    and (mode_value<>'open' or exists(select 1 from vibe_live.participants p where p.session_id=source_room_id and p.student_id=st.id));$a$;
 replacement:=$b$insert into vibe_live.study_recipients(assignment_id,student_id,person_identity_id)
  select p_id,st.id,null::uuid from public.students st where vibe_live.can_join(st.id,caller,mode_value,p_class,school,group_value)
    and (mode_value<>'open' or exists(select 1 from vibe_live.participants p where p.session_id=source_room_id and p.student_id=st.id))
  union all
  select p_id,p.student_id,p.person_identity_id
    from vibe_live.participants p
    join vibe_live.waiting_requests w on w.session_id=p.session_id and w.student_id=p.student_id
    where mode_value='open' and p.session_id=source_room_id
      and p.person_identity_id=p.student_id and w.person_identity_id=p.person_identity_id
      and w.status='admitted'
      and vibe_live.can_join(p.student_id,caller,mode_value,p_class,school,group_value);$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
   RAISE EXCEPTION 'Unexpected archive study recipient predecessor';
 END IF;
 src:=replace(src,old,replacement);
 old:=$a$if learner_count<>1 then raise exception 'live_not_authorized' using errcode='42501'; end if;$a$;
 replacement:=$b$if learner_count=0 and p_class is null then
   select i.id into learner from public.vs_identities i
     where i.auth_user_id=caller and vibe_live.eligible_person(i.id);
 end if;
 if learner is null or learner_count>1 then raise exception 'live_not_authorized' using errcode='42501'; end if;$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
   RAISE EXCEPTION 'Unexpected study learner resolution predecessor';
 END IF;
 EXECUTE replace(src,old,replacement);
END;
$migration$;

-- The archive's existing teacher-only display-name projection must consume
-- the canonical participant directory rather than assume a school record.
DO $migration$
DECLARE src text:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old text:=$a$select st.name from public.students st where st.id=p.student_id and st.deleted_at is null$a$;
BEGIN
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
   RAISE EXCEPTION 'Unexpected archive participant display predecessor';
 END IF;
 EXECUTE replace(src,old,replace(old,'public.students','vibe_live.participant_directory'));
END;
$migration$;
COMMIT;
