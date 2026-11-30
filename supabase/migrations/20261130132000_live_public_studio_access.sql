-- Public hosting uses the active account, while admission and room ownership
-- continue to be enforced by the canonical classroom command.
begin;

create or replace function vibe_live.host_allowed(p_host uuid,p_mode text,p_class uuid,p_school uuid,p_group uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p where p.id=p_host and p.account_status::text='active' and not coalesce(p.is_anonymized,false) and (
  (p_mode='school' and p.role::text='teacher' and exists(select 1 from public.teacher_classes tc join public.school_members sm on sm.school_id=tc.school_id and sm.profile_id=tc.teacher_id and sm.role::text='teacher' join public.classes c on c.id=tc.class_id and c.school_id=tc.school_id where tc.teacher_id=p_host and tc.class_id=p_class and tc.school_id=p_school and vibe_live.school_level(c.name)))
  or (p_mode='tuition' and p.role::text='teacher' and (p_group is null or exists(select 1 from public.vibetutor_private_groups g where g.id=p_group and g.tutor_id=p_host)) and exists(select 1 from public.vibetutor_student_invitations i where i.tutor_id=p_host and i.status='accepted' and vibe_live.eligible_student(i.student_id) and (p_group is null or exists(select 1 from public.vibetutor_private_group_members gm where gm.group_id=p_group and gm.invitation_id=i.id))))
  or (p_mode='homeschool' and exists(select 1 from public.parent_student_links l where l.parent_id=p_host and vibe_live.eligible_student(l.student_id)))
  or (p_mode='open' and p_class is null and p_school is null and p_group is null)
 ));
$$;

create or replace function vibe_live.eligible_student(p_student uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.students s join public.profiles p on p.id=s.profile_id
  where s.id=p_student and s.deleted_at is null and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
  and (
   exists(select 1 from public.student_classes sc join public.classes c on c.id=sc.class_id where sc.student_id=s.id and sc.is_current and c.school_id=sc.school_id and vibe_live.school_level(c.name))
   or (not exists(select 1 from public.student_classes sc where sc.student_id=s.id and sc.is_current)
     and exists(select 1 from public.independent_learner_identities i where i.user_id=s.profile_id and i.account_state in ('restricted','eligible') and i.learner_email_verified_at is not null and (
       vibe_live.school_level(i.grade_label)
       or (i.age_band='adult'
         and (p.date_of_birth is null or p.date_of_birth <= (current_date - interval '18 years')::date))
     )))
  )
 );
$$;

-- Reusable files still require the authenticated owner's private storage prefix.
create or replace function vibe_live.studio_file_owner() returns boolean
language sql stable security definer set search_path='' as $owner$
 select vibe_live.host_allowed((select auth.uid()),'open',null,null,null);
$owner$;

-- Widen only the private materials gate. The command's existing owner filters
-- continue to isolate the library even when someone knows another material ID.
do $migration$
declare
 definition text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 prior text := $anchor$(p.role::text='teacher' or vibe_live.host_allowed(caller,'homeschool',null,null,null))$anchor$;
 updated text := $anchor$vibe_live.host_allowed(caller,'open',null,null,null)$anchor$;
begin
 if (length(definition)-length(replace(definition,prior,'')))/length(prior)<>1 then
  raise exception 'Unexpected VibeClass materials authority definition';
 end if;
 execute replace(definition,prior,updated);
end;
$migration$;

commit;
