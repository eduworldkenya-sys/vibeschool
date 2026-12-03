-- Extend the existing authenticated list only for explicit continuity requests.
-- Ordinary public discovery and the admission/join mutation are unchanged.
begin;
do $patch$
declare src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old_text text; new_text text; i integer;
 olds text[] := array[
 $a$else r.teacher_id<>caller and (r.mode<>'open' or r.discovery_visibility='public')
               and (vibe_live.can_join(learner,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id) or r.mode='open') end)$a$,
 $a$'waitingStatus',(select w.status from vibe_live.waiting_requests w where w.session_id=x.id and w.student_id=learner)$a$
 ];
 news text[] := array[
 $a$else r.teacher_id<>caller and (case when p_payload->>'continuityOnly'='true' then
   r.mode='open' and vibe_live.can_join(learner,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id)
   and (exists(select 1 from vibe_live.waiting_requests w where w.session_id=r.id and w.student_id=learner and w.status in ('pending','admitted'))
     or (not exists(select 1 from vibe_live.waiting_requests w where w.session_id=r.id and w.student_id=learner)
         and exists(select 1 from vibe_live.participants p where p.session_id=r.id and p.student_id=learner)))
 else (r.mode<>'open' or r.discovery_visibility='public')
   and (vibe_live.can_join(learner,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id) or r.mode='open') end) end)$a$,
 $a$'waitingStatus',coalesce((select w.status from vibe_live.waiting_requests w where w.session_id=x.id and w.student_id=learner),
   case when p_payload->>'continuityOnly'='true' and exists(select 1 from vibe_live.participants p where p.session_id=x.id and p.student_id=learner) then 'admitted' end)$a$
 ];
begin
 for i in 1..array_length(olds,1) loop
  old_text:=olds[i]; new_text:=news[i];
  if (length(src)-length(replace(src,old_text,'')))/length(old_text)<>1 then
   raise exception 'V3 continuity: unexpected canonical command predecessor %',i;
  end if;
  src:=replace(src,old_text,new_text);
 end loop;
 execute src;
end $patch$;
commit;
