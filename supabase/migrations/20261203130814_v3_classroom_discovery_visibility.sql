-- Discovery visibility is separate from VibeClass mode/admission. Existing
-- rooms fail closed: only a teacher's explicit start choice can publish metadata.
begin;
alter table vibe_live.sessions add column discovery_visibility text not null default 'unlisted';
alter table vibe_live.sessions add constraint live_discovery_visibility_check
 check (discovery_visibility in ('public','unlisted') and (discovery_visibility <> 'public' or mode='open'));

-- Extend the canonical command in-place. Exact predecessor checks prevent
-- accidentally replacing a concurrently changed admission/teaching contract.
do $patch$
declare src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 old_text text; new_text text; i integer;
 olds text[] := array[
 $a$target_group:=nullif(p_payload->>'groupId','')::uuid;$a$,
 $a$if room.mode<>session_mode or room.group_id is distinct from target_group then raise exception 'live_end_previous_session'; end if;$a$,
 $a$insert into vibe_live.sessions(class_id,school_id,teacher_id,title,mode,group_id) values(p_class_id,school,caller,body,session_mode,target_group) returning * into room;$a$,
 $a$else r.teacher_id<>caller and (vibe_live.can_join(learner,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id) or r.mode='open') end)$a$,
 $a$'teacher',is_teacher,'mode',room.mode,'teachingPhase'$a$
 ];
 news text[] := array[
 $a$target_group:=nullif(p_payload->>'groupId','')::uuid;
   if p_payload ? 'discoveryVisibility' and
      (coalesce(p_payload->>'discoveryVisibility','') not in ('public','unlisted')
       or (p_payload->>'discoveryVisibility'='public' and session_mode<>'open'))
     then raise exception 'live_invalid_discovery_visibility'; end if;$a$,
 $a$if room.mode<>session_mode or room.group_id is distinct from target_group
       or (p_payload ? 'discoveryVisibility' and room.discovery_visibility is distinct from p_payload->>'discoveryVisibility')
     then raise exception 'live_end_previous_session'; end if;$a$,
 $a$insert into vibe_live.sessions(class_id,school_id,teacher_id,title,mode,group_id,discovery_visibility)
     values(p_class_id,school,caller,body,session_mode,target_group,coalesce(p_payload->>'discoveryVisibility','unlisted')) returning * into room;$a$,
 $a$else r.teacher_id<>caller and (r.mode<>'open' or r.discovery_visibility='public')
               and (vibe_live.can_join(learner,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id) or r.mode='open') end)$a$,
 $a$'teacher',is_teacher,'mode',room.mode,'discoveryVisibility',room.discovery_visibility,'teachingPhase'$a$
 ];
begin
 for i in 1..array_length(olds,1) loop
  old_text:=olds[i]; new_text:=news[i];
  if (length(src)-length(replace(src,old_text,'')))/length(old_text)<>1 then
   raise exception 'V3 discovery visibility: unexpected canonical command predecessor %',i;
  end if;
  src:=replace(src,old_text,new_text);
 end loop;
 execute src;
end $patch$;

-- Only explicitly published open, active, non-expired rooms. No participant
-- records, contents, host account IDs, notes, or access tokens. Public names
-- come only from opted-in public profiles or already published tutor listings.
create function public.v3_public_live_rooms(p_query text default '',p_offset integer default 0)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',q.id,'title',q.title,'teacherName',q.teacher_name)
   order by q.created_at desc,q.id),'[]'::jsonb)
 from (
   select s.id,s.title,s.created_at,
      coalesce(nullif(btrim(pp.display_name),''),nullif(btrim(t.display_name),'')) teacher_name
   from vibe_live.sessions s
   left join public.global_public_profiles pp on pp.profile_id=s.teacher_id and pp.is_public=true
   left join public.vibetutor_tutors t on t.profile_id=s.teacher_id and t.status='published'
   where s.mode='open' and s.discovery_visibility='public' and s.status='active'
     and s.expires_at>now() and vibe_live.host_allowed(s.teacher_id,s.mode,s.class_id,s.school_id,s.group_id)
     and (auth.uid() is null or s.teacher_id<>auth.uid())
     and p_offset between 0 and 2400 and length(coalesce(p_query,''))<=120
     and not exists (select 1 from regexp_split_to_table(lower(btrim(coalesce(p_query,''))),'\s+') word
       where strpos(lower(concat_ws(' ',s.title,pp.display_name,t.display_name)),word)=0)
   order by s.created_at desc,s.id offset greatest(0,least(coalesce(p_offset,0),2400)) limit 25
 ) q;
$$;
revoke all on function public.v3_public_live_rooms(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.v3_public_live_rooms(text,integer) to anon,authenticated;
-- The only anonymous classroom RPC is this narrow read projection.
-- No changes to command execution grants, waiting room or RLS.

-- A scheduled public/free announcement is already an explicit public
-- selection by its authorized host. Preserve that canonical start flow.
-- Private bookings and unspecified standalone starts remain unlisted.
do $schedule_visibility$
declare src text := pg_get_functiondef('public.vibetutor_online_schedule(text,uuid,jsonb)'::regprocedure);
 old_text text := $a$jsonb_build_object('host',true,'mode','open','title',e.title)$a$;
 new_text text := $a$jsonb_build_object('host',true,'mode','open','title',e.title,'discoveryVisibility','public')$a$;
begin
 if (length(src)-length(replace(src,old_text,'')))/length(old_text)<>1 then
  raise exception 'V3 discovery visibility: unexpected public schedule predecessor';
 end if;
 execute replace(src,old_text,new_text);
end $schedule_visibility$;

-- Reuse the existing public upcoming view. A scheduled event is public before
-- a room exists; once it has a room, never reveal an unlisted live classroom.
create or replace view public.vibetutor_online_upcoming_classes
with (security_invoker=false,security_barrier=true) as
select e.id,e.host_id,t.display_name as host_name,e.title,e.description,e.starts_at,e.ends_at,
 exists(select 1 from vibe_live.sessions s where s.id=e.room_id and s.teacher_id=e.host_id and s.mode='open' and s.discovery_visibility='public' and s.status='active' and s.expires_at>now()) as is_live
from vibe_live.online_class_events e
join public.vibetutor_online_public_tutors t on t.profile_id=e.host_id
where e.cancelled_at is null and e.ends_at>now()
 and (e.room_id is null or exists(select 1 from vibe_live.sessions s where s.id=e.room_id and s.discovery_visibility='public' and s.status in ('active','paused') and s.expires_at>now()))
 and exists(select 1 from public.profiles p where p.id=e.host_id and p.account_status::text='active' and not p.is_anonymized);
revoke all on public.vibetutor_online_upcoming_classes from public,anon,authenticated;
grant select on public.vibetutor_online_upcoming_classes to anon,authenticated;
commit;
