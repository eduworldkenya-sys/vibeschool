-- Extend canonical participant evidence without a new presence transport.
begin;
alter table vibe_live.participants
 add column presence_last_seen_at timestamptz,
 add column presence_intervals tstzmultirange not null default '{}'::tstzmultirange;
do $migration$
declare src text:=pg_get_functiondef('vibe_live.broadcast_room_invalidation()'::regprocedure); old text; replacement text;
begin
 old:=$a$IF TG_TABLE_NAME='sessions' THEN sid:=NEW.id;$a$;
 replacement:=$b$IF TG_TABLE_NAME='participants' AND TG_OP='UPDATE' THEN
    IF (to_jsonb(OLD)-'presence_last_seen_at'-'presence_intervals')
       IS NOT DISTINCT FROM (to_jsonb(NEW)-'presence_last_seen_at'-'presence_intervals') THEN
      RETURN NEW;
    END IF;
  END IF;
  IF TG_TABLE_NAME='sessions' THEN sid:=NEW.id;$b$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected Live invalidation contract'; end if;
 execute replace(src,old,replacement);
end;
$migration$;
do $migration$
declare src text:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure); old text; replacement text;
begin
 old:=$a$'joinedAt',p.joined_at,'needsHelp'$a$;
 replacement:=$b$'joinedAt',p.joined_at,'lastSeenAt',p.presence_last_seen_at,
       'observedAttendanceSeconds',case when p.presence_last_seen_at is null then null else
         (select coalesce(floor(sum(extract(epoch from upper(span)-lower(span)))),0)::bigint
          from unnest(p.presence_intervals) as span) end,
       'connection',case when room.status='ended' or room.expires_at<=clock_timestamp() then 'ended'
         when p.presence_last_seen_at is null then 'unknown'
         when p.presence_last_seen_at>=clock_timestamp()-interval '12 seconds' then 'recent'
         else 'interrupted' end,'needsHelp'$b$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected Viber roster projection'; end if;
 src:=replace(src,old,replacement);
 old:=$a$-- Only the authorized host may request a currently authorized roster member's$a$;
 replacement:=$b$if not coalesce(is_teacher,false) and learner is not null
    and room.status in ('active','paused') and room.expires_at>clock_timestamp()
    and (p_action='join' or (p_action='get' and p_payload->'observePresence'='true'::jsonb)) then
   with sample as (select clock_timestamp() as stamp)
   update vibe_live.participants p
   set presence_intervals=p.presence_intervals+tstzmultirange(tstzrange(
      case when p.presence_last_seen_at>=sample.stamp-interval '12 seconds'
        then p.presence_last_seen_at else sample.stamp end,
      sample.stamp,'[]')),
      presence_last_seen_at=sample.stamp
   from sample
   where p.session_id=room.id and p.student_id=learner
     and (p.presence_last_seen_at is null or p.presence_last_seen_at<=sample.stamp-interval '4 seconds');
 end if;
 -- Only the authorized host may request a currently authorized roster member's$b$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected Viber presence anchor'; end if;
 src:=replace(src,old,replacement);
 old:=$a$'studentId',p_payload->>'viberEvidenceStudentId',
     'activities'$a$;
 replacement:=$b$'studentId',p_payload->>'viberEvidenceStudentId',
     'presenceIntervals',coalesce((
       select jsonb_agg(jsonb_build_object('from',lower(span),'to',upper(span)) order by lower(span))
       from vibe_live.participants p cross join lateral unnest(p.presence_intervals) as span
       where p.session_id=room.id and p.student_id=(p_payload->>'viberEvidenceStudentId')::uuid
     ),'[]'::jsonb),
     'activities'$b$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected Viber interval projection'; end if;
 execute replace(src,old,replacement);
end;
$migration$;
commit;
