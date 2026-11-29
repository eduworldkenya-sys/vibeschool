-- P0 internal classroom-to-VibeChat binding. No public RPC or policy activation.
begin;
-- access: service-only private.vibechat_classroom_groups
-- authorization-test: private.vibechat_classroom_groups; scripts/test-vibechat-classroom-authority.mjs
create table private.vibechat_classroom_groups(
 scope_key text primary key,
 thread_id uuid not null unique references public.vc_threads(id) on delete restrict,
 created_at timestamptz not null default now()
);
alter table private.vibechat_classroom_groups enable row level security;
revoke all on private.vibechat_classroom_groups from public,anon,authenticated;

-- Inherit existing live authority, including consent, current enrollment and
-- active identities. An ambiguous learner profile is never promoted to a member.
create function private.vibechat_classroom_admitted(p_session uuid)
returns table(profile_id uuid,student_id uuid)
language sql stable security definer set search_path='' as $members$
 select s.profile_id,s.id
 from vibe_live.sessions r
 join vibe_live.participants p on p.session_id=r.id
 join public.students s on s.id=p.student_id
 where r.id=p_session and r.status='active' and r.expires_at>now()
 and s.profile_id<>r.teacher_id
 and vibe_live.can_join(s.id,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id)
 and (select count(*) from public.students candidate
      where candidate.profile_id=s.profile_id and vibe_live.eligible_student(candidate.id))=1
 and (r.mode<>'open' or exists(select 1 from vibe_live.waiting_requests w
      where w.session_id=r.id and w.student_id=s.id and w.status='admitted')
      and exists(select 1 from public.vibetutor_student_invitations i
       where i.tutor_id=r.teacher_id and i.student_id=s.id and i.status='accepted'))
$members$;
revoke all on function private.vibechat_classroom_admitted(uuid) from public,anon,authenticated;

-- One stable key for an existing school class or consent-backed tuition group;
-- otherwise the real session is the scope. Never merge audiences by title.
create function private.vibechat_classroom_scope(p_session uuid)
returns text language sql stable security definer set search_path='' as $scope$
 select case
  when r.mode='school' then 'school:'||r.teacher_id||':'||r.school_id||':'||r.class_id
  when r.mode='tuition' and r.group_id is not null then 'tuition:'||r.teacher_id||':'||r.group_id
  else 'session:'||r.id end
 from vibe_live.sessions r
 where r.id=p_session and r.status='active' and r.expires_at>now()
 and vibe_live.host_allowed(r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id)
 and (auth.uid()=r.teacher_id or exists(select 1 from private.vibechat_classroom_admitted(r.id) m where m.profile_id=auth.uid()))
 and (select count(*) from private.vibechat_classroom_admitted(r.id))>=2
$scope$;
revoke all on function private.vibechat_classroom_scope(uuid) from public,anon,authenticated;

-- Owner-only internal building block. Do not expose or invoke from a live RPC
-- until group read/send/invite/revocation, moderation and notification paths
-- understand the scoped classroom membership. No dual-written messages.
create function private.vibechat_bind_classroom_group(p_session uuid)
returns uuid language plpgsql volatile security definer set search_path='' as $bind$
declare r vibe_live.sessions%rowtype; scope text; group_thread uuid;
begin
 select * into r from vibe_live.sessions where id=p_session for update;
 if not found or auth.uid() is distinct from r.teacher_id then
  raise exception 'Classroom group unavailable' using errcode='42501';
 end if;
 scope:=private.vibechat_classroom_scope(p_session);
 if scope is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('vibechat-classroom:'||scope,0));
 -- Re-evaluate eligibility after acquiring the lock.
 if private.vibechat_classroom_scope(p_session) is distinct from scope then return null; end if;
 select g.thread_id into group_thread from private.vibechat_classroom_groups g where g.scope_key=scope;
 if group_thread is null then
  insert into public.vc_threads(type,school_id,student_id,created_by,context_tag,subject)
   values('group',null,null,r.teacher_id,'live-classroom',left(r.title,80)) returning id into group_thread;
  insert into private.vibechat_classroom_groups(scope_key,thread_id) values(scope,group_thread);
 end if;
 -- Existing deliberate departures are never silently undone.
 insert into public.vc_participants(thread_id,profile_id,school_id,joined_at,last_read_at)
 select group_thread,member.profile_id,null,now(),now()
 from (select r.teacher_id as profile_id union select m.profile_id from private.vibechat_classroom_admitted(r.id) m) member
 on conflict(thread_id,profile_id) do nothing;
 return group_thread;
end;$bind$;
revoke all on function private.vibechat_bind_classroom_group(uuid) from public,anon,authenticated;
commit;
