-- Extend the canonical presence and classroom session authorities.
-- Requires 20261129200004_live_classroom_viber_presence; never synthesize old evidence.
BEGIN;
ALTER TABLE vibe_live.participants
 ADD COLUMN presence_departed_at timestamptz,
 ADD COLUMN presence_departures timestamptz[] NOT NULL DEFAULT '{}',
 ADD COLUMN presence_rejoins timestamptz[] NOT NULL DEFAULT '{}';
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
   -- A deliberate leave is not a heartbeat: do not extend observed duration.
   with sample as (select clock_timestamp() as stamp)
   update vibe_live.participants p
   set presence_departed_at=sample.stamp,
       presence_departures=array_append(p.presence_departures,sample.stamp)
   from sample where p.session_id=room.id and p.student_id=learner and p.presence_departed_at is null;
   return jsonb_build_object('left',true);
 end if;
 if p_action='join' then$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected join branch'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$insert into vibe_live.participants(session_id,student_id) values(room.id,learner) on conflict do nothing;$a$;
 replacement:=old||$b$
   update vibe_live.participants p set presence_departed_at=null,
     presence_rejoins=array_append(p.presence_rejoins,clock_timestamp()),
     presence_last_seen_at=null
   where p.session_id=room.id and p.student_id=learner and p.presence_departed_at is not null;$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected join insert'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$where p.session_id=room.id and p.student_id=learner
     and (p.presence_last_seen_at is null$a$;
 replacement:=$b$where p.session_id=room.id and p.student_id=learner and p.presence_departed_at is null
     and (p.presence_last_seen_at is null$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Canonical presence migration required'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$when p.presence_last_seen_at is null then 'unknown'$a$;
 replacement:=$b$when p.presence_departed_at is not null then 'departed'
         when p.presence_last_seen_at is null then 'unknown'$b$;
 IF (length(src)-length(replace(src,old,'')))/length(old)<>1 THEN RAISE EXCEPTION 'Unexpected connection projection'; END IF;
 src:=replace(src,old,replacement);
 old:=$a$'leftAt',null,$a$;
 replacement:=$b$'leftAt',p.presence_departed_at,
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
COMMIT;
