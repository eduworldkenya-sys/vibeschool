-- Additive archive metadata on the existing classroom command and row authority.
-- Existing records deliberately retain NULL timestamps when actual evidence is absent.
BEGIN;
ALTER TABLE vibe_live.sessions ADD COLUMN teaching_started_at timestamptz,
 ADD COLUMN ended_at timestamptz;
ALTER TABLE vibe_live.sessions ALTER COLUMN teaching_started_at SET DEFAULT clock_timestamp();
ALTER TABLE vibe_live.sessions ADD CONSTRAINT vibe_live_session_archive_time_order
 CHECK (ended_at IS NULL OR teaching_started_at IS NULL OR ended_at >= teaching_started_at);

DO $migration$
DECLARE
 src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old text; replacement text;
BEGIN
 -- This anchor follows the canonical teacher authorization and room row lock.
 SELECT (regexp_match(src, 'if p_action not in [(][^\n]+[)] and [(]room.status=''ended'' or room.expires_at<=now[(][)][)] then raise exception ''live_session_closed''; end if;'))[1] INTO old;
 IF old IS NULL OR (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
  RAISE EXCEPTION 'Unexpected canonical classroom closed guard';
 END IF;
 replacement := $body$
 if p_action='end' and room.status='ended' and is_teacher then
   -- Already committed: retain original version and authoritative timestamp.
   p_action := 'get';
 end if;
 $body$ || old;
 src := replace(src,old,replacement);

 old := $a$set status=case p_action when 'pause' then 'paused' when 'resume' then 'active' else 'ended' end,version=version+1$a$;
 replacement := $b$set status=case p_action when 'pause' then 'paused' when 'resume' then 'active' else 'ended' end,
    ended_at=case when p_action='end' then coalesce(room.ended_at,clock_timestamp()) else room.ended_at end,version=version+1$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
  RAISE EXCEPTION 'Unexpected canonical classroom end transition';
 END IF;
 src := replace(src,old,replacement);

 -- Preserve the legacy inventory start field; distinguish the new evidence fields.
 old := $a$'startedAt',x.created_at,'status','ended'$a$;
 replacement := $b$'startedAt',x.created_at,'status','ended',
     'teachingStartedAt',x.teaching_started_at,'endedAt',x.ended_at,
     'durationSeconds',case when x.teaching_started_at is not null and x.ended_at is not null
       then floor(extract(epoch from x.ended_at-x.teaching_started_at))::bigint else null end$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
  RAISE EXCEPTION 'Unexpected canonical past list projection';
 END IF;
 src := replace(src,old,replacement);

 SELECT (regexp_match(src, 'return result;[[:space:]]+end;[[:space:]]+[$]function[$]'))[1] INTO old;
 replacement := $b$
 -- Existing room authorization remains authoritative. An eligible non-attendee
 -- cannot read archive metadata or response records.
 if is_teacher or exists(select 1 from vibe_live.participants p
                         where p.session_id=room.id and p.student_id=learner) then
   result := result || jsonb_build_object('teachingStartedAt',room.teaching_started_at);
   if room.status='ended' or room.expires_at<=now() then
     result := result || jsonb_build_object('archive',jsonb_build_object(
       'sessionId',room.id,'title',room.title,'teachingStartedAt',room.teaching_started_at,
       'endedAt',room.ended_at,
       'durationSeconds',case when room.teaching_started_at is not null and room.ended_at is not null
         then floor(extract(epoch from room.ended_at-room.teaching_started_at))::bigint else null end,
       'joinedCount',case when is_teacher and jsonb_typeof(result->'participants')='array'
         then jsonb_array_length(result->'participants') else null end,
       'attendance',coalesce((select jsonb_agg(jsonb_build_object(
          'studentId',p.student_id,'joinedAt',p.joined_at,
          'lastSeenAt',to_jsonb(p)->'presence_last_seen_at',
          'leftAt',null,
          'observedAttendanceSeconds',case when to_jsonb(p)->>'presence_last_seen_at' is null then null else
            (select coalesce(floor(sum(extract(epoch from upper(span)-lower(span)))),0)::bigint
              from unnest((to_jsonb(p)->>'presence_intervals')::tstzmultirange) as span) end)
          order by p.joined_at,p.student_id)
          from vibe_live.participants p where p.session_id=room.id and
           (case when is_teacher then vibe_live.can_join(p.student_id,room.teacher_id,room.mode,room.class_id,room.school_id,room.group_id)
             else p.student_id=learner end)), '[]'::jsonb),
       'publishedItems',case when jsonb_typeof(result->'history')='array'
         then jsonb_array_length(result->'history') else null end,
       'responses',coalesce((select jsonb_agg(jsonb_build_object(
         'promptId',q.id,'studentId',a.student_id,'body',a.body,'submittedAt',a.submitted_at)
         order by q.lesson_position,a.submitted_at,a.student_id)
        from vibe_live.responses a join vibe_live.prompts q on q.id=a.prompt_id
        where q.session_id=room.id and
          (case when is_teacher then exists(select 1 from vibe_live.participants p
            where p.session_id=room.id and p.student_id=a.student_id
              and vibe_live.can_join(p.student_id,room.teacher_id,room.mode,room.class_id,room.school_id,room.group_id))
           else a.student_id=learner end)), '[]'::jsonb)
     ));
   end if;
 end if;
 return result;
end;
$function$$b$;
 IF old IS NULL OR (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN
  RAISE EXCEPTION 'Unexpected canonical classroom response projection';
 END IF;
 EXECUTE replace(src,old,replacement);
END;
$migration$;
COMMIT;
