-- Extend the canonical presence and classroom session authorities.
-- Requires 20261129200004_live_classroom_viber_presence; never synthesize old evidence.
BEGIN;
ALTER TABLE vibe_live.participants
 ADD COLUMN presence_departed_at timestamptz,
 ADD COLUMN presence_departures timestamptz[] NOT NULL DEFAULT '{}',
 ADD COLUMN presence_rejoins timestamptz[] NOT NULL DEFAULT '{}',
 ADD COLUMN presence_devices jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Device keys are opaque room-local observation tokens, not identities.
CREATE FUNCTION vibe_live.observe_archive_presence(p_room uuid,p_student uuid,p_action text,p_device text)
 RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog,vibe_live AS $fn$
DECLARE
 row_value vibe_live.participants%rowtype;
 device_key text := coalesce(p_device,'legacy');
 device_value jsonb;
 devices jsonb;
 stamp timestamptz;
 previous_seen timestamptz;
 previous_departed timestamptz;
 next_departed timestamptz;
BEGIN
 IF device_key<>'legacy' AND device_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
   RAISE EXCEPTION 'live_invalid_presence_device' USING errcode='22023';
 END IF;
 device_key:=lower(device_key);
 SELECT * INTO row_value FROM vibe_live.participants WHERE session_id=p_room AND student_id=p_student FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 stamp:=clock_timestamp();
 devices:=row_value.presence_devices;
 device_value:=devices->device_key;
 IF device_key='legacy' AND (SELECT count(*) FROM jsonb_object_keys(devices))=0 AND row_value.presence_last_seen_at IS NOT NULL THEN
   device_value:=jsonb_build_object('lastSeenAt',row_value.presence_last_seen_at,'leftAt',row_value.presence_departed_at);
 END IF;
 previous_seen:=(device_value->>'lastSeenAt')::timestamptz;
 previous_departed:=(device_value->>'leftAt')::timestamptz;
 IF p_action='leave' THEN
   IF device_value IS NULL OR previous_departed IS NOT NULL THEN RETURN; END IF;
   devices:=jsonb_set(devices,ARRAY[device_key],device_value||jsonb_build_object('leftAt',stamp),true);
   IF NOT EXISTS(SELECT 1 FROM jsonb_each(devices) d WHERE d.value->>'leftAt' IS NULL) THEN next_departed:=stamp; END IF;
   UPDATE vibe_live.participants SET presence_devices=devices,presence_departed_at=next_departed,
     presence_departures=CASE WHEN next_departed IS NOT NULL THEN array_append(row_value.presence_departures,stamp) ELSE row_value.presence_departures END
   WHERE session_id=p_room AND student_id=p_student;
   RETURN;
 END IF;
 IF p_action<>'join' AND (previous_departed IS NOT NULL OR row_value.presence_departed_at IS NOT NULL) THEN RETURN; END IF;
 IF device_value IS NULL AND (SELECT count(*) FROM jsonb_object_keys(devices))>=32 THEN
   RAISE EXCEPTION 'live_presence_device_limit' USING errcode='22023';
 END IF;
 IF previous_departed IS NOT NULL THEN previous_seen:=NULL; END IF;
 IF previous_seen IS NOT NULL AND previous_seen>stamp-interval '4 seconds' THEN RETURN; END IF;
 devices:=jsonb_set(devices,ARRAY[device_key],jsonb_build_object('lastSeenAt',stamp,'leftAt',null),true);
 UPDATE vibe_live.participants SET presence_devices=devices,
   presence_intervals=row_value.presence_intervals+tstzmultirange(tstzrange(
     CASE WHEN previous_seen>=stamp-interval '12 seconds' THEN previous_seen ELSE stamp END,stamp,'[]')),
   presence_last_seen_at=greatest(row_value.presence_last_seen_at,stamp),presence_departed_at=NULL,
   presence_rejoins=CASE WHEN row_value.presence_departed_at IS NOT NULL THEN array_append(row_value.presence_rejoins,stamp) ELSE row_value.presence_rejoins END
 WHERE session_id=p_room AND student_id=p_student;
END;
$fn$;
REVOKE ALL ON FUNCTION vibe_live.observe_archive_presence(uuid,uuid,text,text) FROM public,anon,authenticated,service_role;

ALTER TABLE vibe_live.sessions ADD COLUMN delivery_events jsonb,
 ADD COLUMN delivery_recording_started_at timestamptz,
 ADD COLUMN archive_reflection text,
 ADD COLUMN archive_reflection_revision integer NOT NULL DEFAULT 0;
ALTER TABLE vibe_live.sessions ALTER COLUMN delivery_recording_started_at SET DEFAULT clock_timestamp();
ALTER TABLE vibe_live.sessions ALTER COLUMN delivery_events SET DEFAULT '[]'::jsonb;

-- Keep a record of actual server-accepted presentation changes, not scroll ticks.
-- NULL means the recording period predates this migration.
CREATE FUNCTION vibe_live.record_delivery_transition() RETURNS trigger
 LANGUAGE plpgsql SET search_path = pg_catalog,vibe_live AS $fn$
DECLARE
  previous_prompt uuid := coalesce(OLD.presented_prompt_id,OLD.current_prompt);
  next_prompt uuid := coalesce(NEW.presented_prompt_id,NEW.current_prompt);
  prompt_kind text;
BEGIN
 IF next_prompt IS DISTINCT FROM previous_prompt AND next_prompt IS NOT NULL THEN
   SELECT kind INTO prompt_kind FROM vibe_live.prompts
    WHERE id=next_prompt AND session_id=NEW.id;
   IF FOUND THEN
     NEW.delivery_events := coalesce(OLD.delivery_events,'[]'::jsonb)
       || jsonb_build_array(jsonb_build_object('promptId',next_prompt,'kind',prompt_kind,
           'at',clock_timestamp(),'sequence',NEW.presented_seq));
   END IF;
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION vibe_live.record_delivery_transition() FROM public,anon,authenticated;
CREATE TRIGGER vibeclass_delivery_transition BEFORE UPDATE OF current_prompt,presented_prompt_id
 ON vibe_live.sessions FOR EACH ROW EXECUTE FUNCTION vibe_live.record_delivery_transition();

DO $migration$
DECLARE src text:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old text; replacement text;
BEGIN
 old:=$a$if p_action is null or p_action not in ($a$;
 replacement:=old||$a$'leave','archive_reflection_save',$a$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected whitelist'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$if p_action in ('join','answer','help','lower','ask','note','wait_request','wait_status','chat_report')$a$;
 replacement:=replace(old,$a$'join',$a$,$a$'join','leave',$a$);
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected learner authorization'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$and (r.status='ended' or r.expires_at<=now())$a$;
 replacement:=old||$b$
       and (p_payload->>'archiveQuery' is null or strpos(lower(r.title),lower(p_payload->>'archiveQuery'))>0)
       and (p_payload->>'archiveMode' is null or r.mode=p_payload->>'archiveMode')
       and (p_payload->>'archiveFrom' is null or (r.created_at at time zone 'UTC')::date >= (p_payload->>'archiveFrom')::date)
       and (p_payload->>'archiveTo' is null or (r.created_at at time zone 'UTC')::date <= (p_payload->>'archiveTo')::date)$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected past class filter anchor'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$order by r.created_at desc,r.id desc limit 30$a$;
 replacement:=old||$b$ offset coalesce((p_payload->>'archiveOffset')::integer,0)$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected past class pagination'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$if p_action='past_list' then$a$;
 replacement:=old||$b$
   if (p_payload ? 'archiveQuery' and (jsonb_typeof(p_payload->'archiveQuery') is distinct from 'string' or char_length(p_payload->>'archiveQuery')>120))
     or (p_payload ? 'archiveMode' and coalesce(p_payload->>'archiveMode','') not in ('school','tuition','homeschool','open'))
     or (p_payload ? 'archiveFrom' and coalesce(p_payload->>'archiveFrom','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
     or (p_payload ? 'archiveTo' and coalesce(p_payload->>'archiveTo','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
     or (p_payload ? 'archiveOffset' and coalesce(p_payload->>'archiveOffset','') !~ '^[0-9]{1,4}$')
     then raise exception 'live_invalid_archive_filter' using errcode='22023'; end if;$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected past class action'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$if p_action='end' and room.status='ended' and is_teacher then$a$;
 replacement:=$b$
 if p_action='archive_reflection_save' then
   if not is_teacher then raise exception 'live_teacher_required' using errcode='42501'; end if;
   if room.status<>'ended' and room.expires_at>now() then raise exception 'live_session_not_ended'; end if;
   if jsonb_typeof(p_payload->'reflection') is distinct from 'string'
      or char_length(p_payload->>'reflection')>8000
      or coalesce(p_payload->>'revision','') !~ '^[0-9]{1,9}$' then
     raise exception 'live_invalid_reflection' using errcode='22023';
   end if;
   if room.archive_reflection is distinct from p_payload->>'reflection' then
     if (p_payload->>'revision')::integer is distinct from room.archive_reflection_revision then
       raise exception 'live_reflection_conflict';
     end if;
     update vibe_live.sessions set archive_reflection=p_payload->>'reflection',
       archive_reflection_revision=archive_reflection_revision+1 where id=room.id returning * into room;
   end if;
   return jsonb_build_object('reflection',room.archive_reflection,'revision',room.archive_reflection_revision);
 end if;
 $b$||old;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected archive reflection guard'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$if p_action='join' then$a$;
 replacement:=$b$
 if p_action='leave' then
   if not exists(select 1 from vibe_live.participants p where p.session_id=room.id and p.student_id=learner) then
     raise exception 'live_not_authorized' using errcode='42501';
   end if;
   perform vibe_live.observe_archive_presence(room.id,learner,'leave',p_payload->>'presenceDeviceId');
   return jsonb_build_object('left',true);
 end if;
 if p_action='join' then$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected join branch'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$   with sample as (select clock_timestamp() as stamp)
   update vibe_live.participants p
   set presence_intervals=p.presence_intervals+tstzmultirange(tstzrange(
      case when p.presence_last_seen_at>=sample.stamp-interval '12 seconds'
        then p.presence_last_seen_at else sample.stamp end,
      sample.stamp,'[]')),
      presence_last_seen_at=sample.stamp
   from sample
   where p.session_id=room.id and p.student_id=learner
     and (p.presence_last_seen_at is null or p.presence_last_seen_at<=sample.stamp-interval '4 seconds');$a$;
 replacement:=$b$   perform vibe_live.observe_archive_presence(room.id,learner,p_action,p_payload->>'presenceDeviceId');$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Canonical presence migration required'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$when p.presence_last_seen_at is null then 'unknown'$a$;
 replacement:=$b$when p.presence_departed_at is not null then 'departed'
         when p.presence_last_seen_at is null then 'unknown'$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected connection projection'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$when p.presence_last_seen_at>=clock_timestamp()-interval '12 seconds' then 'recent'$a$;
 replacement:=$b$when (case when p.presence_devices='{}'::jsonb then
            p.presence_last_seen_at>=clock_timestamp()-interval '12 seconds'
          else exists(select 1 from jsonb_each(p.presence_devices) d
            where d.value->>'leftAt' is null and (d.value->>'lastSeenAt')::timestamptz>=clock_timestamp()-interval '12 seconds') end)
          then 'recent'$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected device connection projection'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$'leftAt',null,$a$;
 replacement:=$b$'name',case when is_teacher then (select st.name from public.students st where st.id=p.student_id and st.deleted_at is null) else null end,
          'leftAt',p.presence_departed_at,
          'departures',p.presence_departures,'rejoins',p.presence_rejoins,
          'closedAt',room.ended_at,
          'observedIntervals',coalesce((select jsonb_agg(jsonb_build_object('from',lower(span),'to',upper(span)) order by lower(span))
            from unnest(p.presence_intervals) as span),'[]'::jsonb),$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected archive attendance projection'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$'publishedItems',case$a$;
 replacement:=$b$'deliveryTimeline',room.delivery_events,
       'deliveryRecordingStartedAt',room.delivery_recording_started_at,
       'sharedResources',coalesce((select jsonb_agg(jsonb_build_object(
          'id',a.id,'title',a.title,'mimeType',a.mime_type,'sharedAt',a.shared_at)
          order by a.shared_at,a.id)
          from public.live_classroom_assets a where a.session_id=room.id
          and a.shared_at is not null
          and public.live_asset_room_access(a.session_id,false)), '[]'::jsonb),
       'followupAssignments',coalesce((select jsonb_agg(jsonb_build_object(
          'id',a.id,'title',a.title,'createdAt',a.created_at,'revoked',a.revoked_at is not null)
          order by a.created_at,a.id)
          from vibe_live.study_assignments a where a.source_session_id=room.id
           and a.owner_id=room.teacher_id
           and (is_teacher or (a.revoked_at is null
             and vibe_live.can_join(learner,a.owner_id,a.mode,a.class_id,a.school_id,a.group_id)
             and exists(select 1 from vibe_live.study_recipients r
               where r.assignment_id=a.id and r.student_id=learner)))), '[]'::jsonb),
       'publishedItems',case$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected archive delivery projection'; END IF;
 src:=replace(src,old,replacement);
 -- Append owner-private fields after the archive result exists; preserve Viber projection.
 old:=$a$ return result;
end;
$function$$a$;
 replacement:=$b$ if is_teacher and result ? 'archive' then
   result:=jsonb_set(result,'{archive}',(result->'archive')||jsonb_build_object(
     'privateReflection',room.archive_reflection,'reflectionRevision',room.archive_reflection_revision));
 end if;
 return result;
end;
$function$$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected private archive projection'; END IF;
 EXECUTE replace(src,old,replacement);
END;
$migration$;
DO $migration$
DECLARE src text:=pg_get_functiondef('vibe_live.broadcast_room_invalidation()'::regprocedure);
 old text:=$a$-'presence_last_seen_at'-'presence_intervals'$a$;
BEGIN
 IF (length(src)-length(replace(src,old,'')))/length(old)<>2 THEN RAISE EXCEPTION 'Unexpected canonical presence broadcast guard'; END IF;
 EXECUTE replace(src,old,old||$a$-'presence_devices'$a$);
END;
$migration$;

-- Extend only session-linked, admitted open-class follow-up.
ALTER TABLE vibe_live.study_assignments DROP CONSTRAINT study_assignments_mode_check;
ALTER TABLE vibe_live.study_assignments ADD CONSTRAINT study_assignments_mode_check
 CHECK (mode in ('school','tuition','homeschool') or (mode='open' and source_session_id is not null));
DO $migration$
DECLARE src text:=pg_get_functiondef('vibe_live.study_command(text,uuid,uuid,jsonb)'::regprocedure);
 old text; replacement text;
BEGIN
 old:=$a$if not found or source_room.mode='open' or (source_room.status<>'ended' and source_room.expires_at>now())$a$;
 replacement:=$b$if not found or (source_room.status<>'ended' and source_room.expires_at>now())$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected study source authority'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$if mode_value is null or mode_value not in ('school','tuition','homeschool')$a$;
 replacement:=$b$if mode_value is null or (mode_value not in ('school','tuition','homeschool') and not (mode_value='open' and p_action='create_from_room' and source_room_id is not null))$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected study mode authority'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$select p_id,st.id from public.students st where vibe_live.can_join(st.id,caller,mode_value,p_class,school,group_value);$a$;
 replacement:=$b$select p_id,st.id from public.students st where vibe_live.can_join(st.id,caller,mode_value,p_class,school,group_value)
    and (mode_value<>'open' or exists(select 1 from vibe_live.participants p where p.session_id=source_room_id and p.student_id=st.id));$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected study recipient authority'; END IF;
 EXECUTE replace(src,old,replacement);
END;
$migration$;
COMMIT;
