-- Project existing attendance and assessment evidence through the authorized Live command.
-- No additional identity, table, grant, attendance inference or grading authority.
begin;
do $migration$
declare
 src text:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old text; replacement text;
begin
 old:=$anchor$'needsHelp',p.needs_help$anchor$;
 replacement:=$body$'joinedAt',p.joined_at,'needsHelp',p.needs_help$body$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected Live roster projection'; end if;
 src:=replace(src,old,replacement);

 old:=$anchor$return result;
end;$anchor$;
 replacement:=$body$
 -- Only the authorized host may request a currently authorized roster member's
 -- history. Reuse the exact membership projection above; never expose drafts.
 if p_action='get' and p_payload ? 'viberEvidenceStudentId' then
   if not coalesce(is_teacher,false) or not exists (
     select 1 from jsonb_array_elements(coalesce(result->'participants','[]'::jsonb)) as member
     where member->>'studentId'=p_payload->>'viberEvidenceStudentId'
   ) then raise exception 'live_viber_evidence_not_authorized' using errcode='42501'; end if;
   result:=result||jsonb_build_object('viberEvidence',jsonb_build_object(
     'studentId',p_payload->>'viberEvidenceStudentId',
     'activities',coalesce((
       select jsonb_agg(jsonb_build_object(
         'promptId',q.id,'answer',a.body,'submittedAt',a.submitted_at,
         'workbookStatus',w.status
       ) order by q.lesson_position,q.id)
       from vibe_live.prompts q
       left join vibe_live.responses a on a.prompt_id=q.id
         and a.student_id=(p_payload->>'viberEvidenceStudentId')::uuid
       left join vibe_live.workbook_entries w on w.session_id=room.id and w.prompt_id=q.id
         and w.student_id=(p_payload->>'viberEvidenceStudentId')::uuid
         and w.status in ('submitted','returned','accepted')
       where q.session_id=room.id and q.kind in ('quiz','exercise','poll')
         and (a.prompt_id is not null or w.prompt_id is not null)
     ),'[]'::jsonb)
   ));
 end if;
 return result;
end;$body$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected Live final projection'; end if;
 src:=replace(src,old,replacement);
 execute src;
end;
$migration$;
commit;
