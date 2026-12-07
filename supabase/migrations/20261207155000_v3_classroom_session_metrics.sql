-- Extend only the existing authorized room snapshot; no new RPC or grants.
begin;
do $migration$
declare src text:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old text:=$a$result := result || jsonb_build_object('teachingStartedAt',room.teaching_started_at);$a$;
 replacement text;
begin
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then
  raise exception 'Unexpected classroom archive projection predecessor';
 end if;
 replacement:=old||$b$
   if room.mode='open' and (is_teacher or exists(
     select 1 from vibe_live.participants p join vibe_live.waiting_requests w
       on w.session_id=p.session_id and w.student_id=p.student_id
     where p.session_id=room.id and p.student_id=learner and w.status='admitted'
       and vibe_live.can_join(p.student_id,room.teacher_id,room.mode,room.class_id,room.school_id,room.group_id))) then
     result:=result||jsonb_build_object('sessionMetrics',(
       select jsonb_build_object('teachingStartedAt',room.teaching_started_at,'endedAt',room.ended_at,
         'sampledAt',sample.stamp,
         'elapsedSeconds',case when room.teaching_started_at is null then null
           when room.status='ended' or room.expires_at<=now() then
             case when room.ended_at is null then null else greatest(0,floor(extract(epoch from room.ended_at-room.teaching_started_at)))::bigint end
           else greatest(0,floor(extract(epoch from sample.stamp-room.teaching_started_at)))::bigint end,
         'registeredParticipantCount',case when room.status='ended' or room.expires_at<=now() then 0 else (
           select count(distinct d.profile_id) from vibe_live.participants p
           join vibe_live.waiting_requests w on w.session_id=p.session_id and w.student_id=p.student_id
           join vibe_live.participant_directory d on d.id=p.student_id and d.deleted_at is null
           where p.session_id=room.id and w.status='admitted' and p.presence_departed_at is null
             and d.profile_id<>room.teacher_id
             and vibe_live.can_join(p.student_id,room.teacher_id,room.mode,room.class_id,room.school_id,room.group_id)
         ) end)
       from (select clock_timestamp() as stamp) sample));
   end if;
 $b$;
 execute replace(src,old,replacement);
end;
$migration$;
commit;
