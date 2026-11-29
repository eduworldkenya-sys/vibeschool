-- P0 classroom binding, scoped canonical group authority and live group routing.
begin;
-- access: service-only private.vibechat_classroom_groups
-- authorization-test: private.vibechat_classroom_groups; scripts/test-vibechat-classroom-authority.mjs
create table private.vibechat_classroom_groups(
 scope_key text primary key,
 thread_id uuid not null unique references public.vc_threads(id) on delete restrict,
 origin_session_id uuid not null references vibe_live.sessions(id) on delete restrict,
 created_at timestamptz not null default now()
);
alter table private.vibechat_classroom_groups enable row level security;
revoke all on private.vibechat_classroom_groups from public,anon,authenticated;
alter table vibe_live.sessions add column vibechat_thread_id uuid references private.vibechat_classroom_groups(thread_id) on delete restrict;
alter table vibe_live.sessions
 add column vibechat_group_explicit boolean not null default false,
 add column vibechat_requested_group uuid references private.vibechat_classroom_groups(thread_id) on delete restrict;

create function private.vibechat_classroom_group_matches(p_room uuid,p_session uuid)
returns boolean language sql stable security definer set search_path='' as $match$
 select exists(
  select 1 from private.vibechat_classroom_groups g
  join vibe_live.sessions origin on origin.id=g.origin_session_id
  join vibe_live.sessions target on target.id=p_session
  join public.vc_participants owner on owner.thread_id=g.thread_id and owner.profile_id=target.teacher_id and owner.left_at is null
  where g.thread_id=p_room and origin.teacher_id=target.teacher_id and origin.mode=target.mode
  and ((target.mode='school' and origin.class_id=target.class_id and origin.school_id=target.school_id)
    or (target.mode='tuition' and origin.group_id=target.group_id))
  and vibe_live.host_allowed(target.teacher_id,target.mode,target.class_id,target.school_id,target.group_id)
 )
$match$;
revoke all on function private.vibechat_classroom_group_matches(uuid,uuid) from public,anon,authenticated;

create index vibechat_classroom_active_thread on vibe_live.sessions(vibechat_thread_id) where status in ('active','paused');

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

$members$;
revoke all on function private.vibechat_classroom_admitted(uuid) from public,anon,authenticated;

-- Use the stable school class or consent-backed tuition group identity.
create function private.vibechat_classroom_scope(p_session uuid)
returns text language sql stable security definer set search_path='' as $scope$
 select case
  when r.mode='school' then 'school:'||r.teacher_id||':'||r.school_id||':'||r.class_id
  when r.mode='tuition' then 'tuition:'||r.teacher_id||':'||r.group_id end
 from vibe_live.sessions r
 where r.id=p_session and r.status='active' and r.expires_at>now()
 -- Open rooms can admit a guest at any time. Keep one session-local chat
 -- for the entire room, even when some attendees also have tuition consent.
 and (r.mode='school' or (r.mode='tuition' and r.group_id is not null))
 and vibe_live.host_allowed(r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id)
 and (auth.uid()=r.teacher_id or exists(select 1 from private.vibechat_classroom_admitted(r.id) m where m.profile_id=auth.uid()))
 and (select count(*) from private.vibechat_classroom_admitted(r.id))>=2
$scope$;
revoke all on function private.vibechat_classroom_scope(uuid) from public,anon,authenticated;

-- Private binding; only a host or admitted learner in a stable class scope may invoke it.
-- The live command calls it only after its existing join authorization.
create function private.vibechat_bind_classroom_group(p_session uuid)
returns uuid language plpgsql volatile security definer set search_path='' as $bind$
declare r vibe_live.sessions%rowtype; scope text; group_thread uuid;
begin
 select * into r from vibe_live.sessions where id=p_session for update;
 if not found or (auth.uid() is distinct from r.teacher_id and not (
  (r.mode='school' or (r.mode='tuition' and r.group_id is not null))
  and exists(select 1 from private.vibechat_classroom_admitted(r.id) m where m.profile_id=auth.uid())
 )) then
  raise exception 'Classroom group unavailable' using errcode='42501';
 end if;
 scope:=private.vibechat_classroom_scope(p_session);
 if scope is null then return null; end if;
 perform pg_advisory_xact_lock(hashtextextended('vibechat-classroom:'||scope,0));
 -- Re-evaluate eligibility after acquiring the lock.
 if private.vibechat_classroom_scope(p_session) is distinct from scope then return null; end if;
 if r.vibechat_requested_group is not null then
  if not private.vibechat_classroom_group_matches(r.vibechat_requested_group,r.id) then return null;end if;
  group_thread:=r.vibechat_requested_group;
 else
  if r.vibechat_group_explicit then scope:=scope||':session:'||r.id;end if;
  select g.thread_id into group_thread from private.vibechat_classroom_groups g where g.scope_key=scope;
 end if;
 if group_thread is null then
  insert into public.vc_threads(type,school_id,student_id,created_by,context_tag,subject)
   values('group',null,null,r.teacher_id,'live-classroom',left(r.title,80)) returning id into group_thread;
  insert into private.vibechat_classroom_groups(scope_key,thread_id,origin_session_id) values(scope,group_thread,r.id);
 end if;
 perform 1 from public.vc_threads t where t.id=group_thread for update;
 -- A closed group cannot acquire new members through a later classroom.
 if not exists(select 1 from public.vc_participants p where p.thread_id=group_thread and p.profile_id=r.teacher_id and p.left_at is null)
 and exists(select 1 from public.vc_participants p where p.thread_id=group_thread and p.profile_id=r.teacher_id and p.left_at is not null) then return null; end if;
 update vibe_live.sessions set vibechat_thread_id=group_thread where id=r.id and (vibechat_thread_id is null or vibechat_thread_id=group_thread);
 if not found then raise exception 'Classroom conversation already bound' using errcode='42501'; end if;
 -- Existing deliberate departures are never silently undone.
 insert into public.vc_participants(thread_id,profile_id,school_id,joined_at,last_read_at)
 select group_thread,member.profile_id,null,now(),now()
 from (select r.teacher_id as profile_id union select m.profile_id from private.vibechat_classroom_admitted(r.id) m) member
 on conflict(thread_id,profile_id) do nothing;
 return group_thread;
end;$bind$;
revoke all on function private.vibechat_bind_classroom_group(uuid) from public,anon,authenticated;

-- Re-check current relationship on every persistent read/send; attendance alone
-- never grants access after a school transfer, invitation revocation or group closure.
create function private.vibechat_classroom_member(p_room uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $member$
 select exists(
  select 1 from private.vibechat_classroom_groups g
  join vibe_live.sessions origin on origin.id=g.origin_session_id
  join public.vc_threads t on t.id=g.thread_id and t.type='group' and t.created_by=origin.teacher_id
  join public.vc_participants m on m.thread_id=t.id and m.profile_id=p_user and m.left_at is null
  join public.vc_participants host on host.thread_id=t.id and host.profile_id=origin.teacher_id and host.left_at is null
  where g.thread_id=p_room and p_user is not null
  and vibe_live.host_allowed(origin.teacher_id,origin.mode,origin.class_id,origin.school_id,origin.group_id)
  and (p_user=origin.teacher_id or exists(
   select 1 from public.students s where s.profile_id=p_user
   and vibe_live.can_join(s.id,origin.teacher_id,origin.mode,origin.class_id,origin.school_id,origin.group_id)
   and (select count(*) from public.students candidate where candidate.profile_id=p_user and vibe_live.eligible_student(candidate.id))=1

  ))
 )
$member$;
revoke all on function private.vibechat_classroom_member(uuid,uuid) from public,anon,authenticated;

create function private.vibechat_classroom_send_allowed(p_room uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $allowed$
 select private.vibechat_classroom_member(p_room,p_user) and not exists(
  select 1 from vibe_live.sessions r where r.vibechat_thread_id=p_room
  and r.status in ('active','paused') and r.expires_at>now()
  and (r.status<>'active' or not r.chat_enabled)
 )
$allowed$;
revoke all on function private.vibechat_classroom_send_allowed(uuid,uuid) from public,anon,authenticated;

create function private.vibechat_group_member_eligible(p_room uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $eligible$
 select case when exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=p_room)
 then private.vibechat_classroom_member(p_room,p_user)
 else private.vibechat_presence_eligible(p_user) end
$eligible$;
revoke all on function private.vibechat_group_member_eligible(uuid,uuid) from public,anon,authenticated;

-- Scope school direct conversations separately from existing guardian chats.
-- The conversation and its messages still live in the canonical VibeChat tables.
-- access: service-only private.vibechat_school_direct_scopes
-- authorization-test: private.vibechat_school_direct_scopes; scripts/test-vibechat-classroom-authority.mjs
create table private.vibechat_school_direct_scopes(
 thread_id uuid primary key references public.vc_threads(id) on delete cascade,
 teacher_id uuid not null,
 student_id uuid not null,
 class_id uuid not null,
 school_id uuid not null,
 unique(teacher_id,student_id,class_id,school_id)
);
alter table private.vibechat_school_direct_scopes enable row level security;
revoke all on private.vibechat_school_direct_scopes from public,anon,authenticated;

create function private.vibechat_school_direct_member(p_room uuid,p_actor uuid)
returns boolean language sql stable security definer set search_path='' as $school_member$
 select exists(
  select 1 from private.vibechat_school_direct_scopes scope
  join public.students s on s.id=scope.student_id
  join public.vc_participants teacher on teacher.thread_id=scope.thread_id and teacher.profile_id=scope.teacher_id and teacher.left_at is null
  join public.vc_participants learner on learner.thread_id=scope.thread_id and learner.profile_id=s.profile_id and learner.left_at is null
  where scope.thread_id=p_room and p_actor in (scope.teacher_id,s.profile_id)
  and (select count(*) from public.students candidate
    where candidate.profile_id=s.profile_id and vibe_live.eligible_student(candidate.id))=1
  and vibe_live.can_join(s.id,scope.teacher_id,'school',scope.class_id,scope.school_id,null)
 )
$school_member$;
revoke all on function private.vibechat_school_direct_member(uuid,uuid) from public,anon,authenticated;

do $school_access$
declare src text:=pg_get_functiondef('private.vc_user_is_thread_participant(uuid)'::regprocedure);
 anchor text:='thread.student_id is null';
begin
 if (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1
 then raise exception 'Unexpected canonical direct conversation authority';end if;
 -- Scoped conversations must never fall through to the guardian/staff policy.
 anchor:='and membership.left_at is null';
 if (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1
 then raise exception 'Unexpected canonical direct membership anchor';end if;
 src:=replace(src,anchor,anchor||$guard$
  and (not exists(select 1 from private.vibechat_school_direct_scopes scope where scope.thread_id=thread.id)
    or private.vibechat_school_direct_member(thread.id,auth.uid()))
 $guard$);
 src:=replace(src,'thread.student_id is null', $guard$thread.student_id is null
  or private.vibechat_school_direct_member(thread.id,auth.uid())$guard$);
 execute src;
end;$school_access$;

create function private.vibechat_school_direct_policy(p_room uuid,p_read boolean)
returns boolean language sql stable security definer set search_path='' as $school_policy$
 select not exists(select 1 from private.vibechat_school_direct_scopes scope where scope.thread_id=p_room)
  or (p_read and private.vibechat_school_direct_member(p_room,auth.uid()))
$school_policy$;
revoke all on function private.vibechat_school_direct_policy(uuid,boolean) from public,anon,authenticated;
grant execute on function private.vibechat_school_direct_policy(uuid,boolean) to authenticated;

-- Legacy direct-table grants cannot expose or mutate a scoped school conversation.
do $school_policies$
declare relation text; room_column text;
begin
 foreach relation in array array['vc_threads','vc_participants','vc_messages'] loop
  room_column:=case when relation='vc_threads' then 'id' else 'thread_id' end;
  execute format('create policy school_direct_read on public.%I as restrictive for select to authenticated using (private.vibechat_school_direct_policy(%I,true))',relation,room_column);
  execute format('create policy school_direct_insert on public.%I as restrictive for insert to authenticated with check (private.vibechat_school_direct_policy(%I,false))',relation,room_column);
  execute format('create policy school_direct_update on public.%I as restrictive for update to authenticated using (private.vibechat_school_direct_policy(%I,false)) with check (private.vibechat_school_direct_policy(%I,false))',relation,room_column,room_column);
  execute format('create policy school_direct_delete on public.%I as restrictive for delete to authenticated using (private.vibechat_school_direct_policy(%I,false))',relation,room_column);
 end loop;
end;$school_policies$;

create function private.vibechat_live_school_direct(p_session uuid,p_student uuid,p_create boolean)
returns uuid language plpgsql volatile security definer set search_path='' as $school_direct$
declare r vibe_live.sessions%rowtype; learner uuid; thread uuid;
begin
 select * into r from vibe_live.sessions where id=p_session and mode='school';
 if not found then return null;end if;
 select s.profile_id into learner from public.students s where s.id=p_student;
 if learner is null or learner=r.teacher_id or auth.uid() is null or auth.uid() not in (r.teacher_id,learner)
 or not exists(select 1 from vibe_live.participants p where p.session_id=r.id and p.student_id=p_student)
 or not vibe_live.can_join(p_student,r.teacher_id,'school',r.class_id,r.school_id,null)
 or (select count(*) from public.students candidate where candidate.profile_id=learner and vibe_live.eligible_student(candidate.id))<>1
 then raise exception 'live_not_authorized' using errcode='42501';end if;
 if p_create then
  perform pg_advisory_xact_lock(hashtextextended('vibechat-school-direct:'||r.teacher_id||':'||p_student||':'||r.class_id,0));
 end if;
 select scope.thread_id into thread from private.vibechat_school_direct_scopes scope
 where scope.teacher_id=r.teacher_id and scope.student_id=p_student and scope.class_id=r.class_id and scope.school_id=r.school_id;
 if thread is null and p_create then
  if private.vibechat_pair_blocked(r.teacher_id,learner) then raise exception 'live_not_authorized' using errcode='42501';end if;
  insert into public.vc_threads(school_id,student_id,type,created_by,context_tag,subject)
   values(r.school_id,p_student,'direct',r.teacher_id,'live-school-direct','School private chat') returning id into thread;
  insert into private.vibechat_school_direct_scopes(thread_id,teacher_id,student_id,class_id,school_id)
   values(thread,r.teacher_id,p_student,r.class_id,r.school_id);
  insert into public.vc_participants(thread_id,profile_id,school_id)
   values(thread,r.teacher_id,r.school_id),(thread,learner,r.school_id);
 end if;
 if thread is not null and not private.vibechat_school_direct_member(thread,auth.uid())
 then raise exception 'live_not_authorized' using errcode='42501';end if;
 return thread;
end;$school_direct$;
revoke all on function private.vibechat_live_school_direct(uuid,uuid,boolean) from public,anon,authenticated;

create view private.vibechat_live_direct_messages as
 select 'tuition'::text as kind, invitation_id as room_id,id,sender_id,body,created_at,deleted_at from public.vibetutor_lesson_messages
 union all
 select 'vc'::text,thread_id,id,sender_id,body,created_at,deleted_at from public.vc_messages;
revoke all on private.vibechat_live_direct_messages from public,anon,authenticated;

-- A revoked class relationship can leave a historical participant row. It
-- must not receive inbox invalidations when the class conversation changes.
create or replace function private.vibechat_notify_room(p_kind text,p_room uuid)
returns void language plpgsql security definer set search_path='' as $room$
declare recipient uuid;
begin
 if p_kind='vc' then
  for recipient in
   select distinct m.profile_id from public.vc_participants m
   where m.thread_id=p_room and m.left_at is null
     and (not exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=p_room)
       or private.vibechat_classroom_member(p_room,m.profile_id))
     and (not exists(select 1 from private.vibechat_school_direct_scopes scope where scope.thread_id=p_room)
       or private.vibechat_school_direct_member(p_room,m.profile_id))
  loop perform private.vibechat_notify_inbox(recipient); end loop;
 elsif p_kind='tuition' then
  for recipient in
   select i.tutor_id from public.vibetutor_student_invitations i where i.id=p_room
   union select s.profile_id from public.vibetutor_student_invitations i join public.students s on s.id=i.student_id where i.id=p_room
  loop perform private.vibechat_notify_inbox(recipient); end loop;
 end if;
end;
$room$;
revoke all on function private.vibechat_notify_room(text,uuid) from public,anon,authenticated;

create or replace function private.vibechat_group_joined(p_room uuid)
returns timestamptz language sql stable security definer set search_path='' as $joined$
 select p.joined_at from public.vc_participants p join public.vc_threads t on t.id=p.thread_id and t.type='group'
 where p.thread_id=p_room and p.profile_id=auth.uid() and p.left_at is null
 and private.vibechat_group_member_eligible(p_room,auth.uid())
$joined$;

create or replace function public.vibechat_group_send(p_owner uuid,p_room uuid,p_operation uuid,p_body text)
returns uuid language plpgsql volatile security definer set search_path='' as $send$
declare actor uuid:=auth.uid(); body_text text:=trim(coalesce(p_body,'')); digest_text text; old private.vibechat_send_operations%rowtype; message_id uuid;
begin
 if actor is null or p_owner is distinct from actor or private.vibechat_group_joined(p_room) is null then raise exception 'Group unavailable' using errcode='42501';end if;
 if p_operation is null or length(body_text) not between 1 and 1500 then raise exception 'Invalid message' using errcode='22023';end if;
 -- Serialize with teacher pause/close and the binding operation: session before thread.
 perform 1 from vibe_live.sessions r where r.vibechat_thread_id=p_room and r.status in ('active','paused') order by r.id for share;
 perform 1 from public.vc_threads t where t.id=p_room and t.type='group' for update;
 if not found or private.vibechat_group_joined(p_room) is null then raise exception 'Group unavailable' using errcode='42501';end if;
 if exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=p_room) then
  if not private.vibechat_classroom_send_allowed(p_room,actor) or exists(select 1 from public.vc_participants p where p.thread_id=p_room and p.left_at is null and private.vibechat_classroom_member(p_room,p.profile_id) and private.vibechat_pair_blocked(actor,p.profile_id)) then raise exception 'Group unavailable' using errcode='42501';end if;
 else
  if exists(select 1 from public.vc_participants p where p.thread_id=p_room and p.left_at is null and (not private.vibechat_presence_eligible(p.profile_id) or private.vibechat_pair_blocked(actor,p.profile_id))) then raise exception 'Group unavailable' using errcode='42501';end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('vibechat-send:'||actor::text,0));
 digest_text:=encode(sha256(convert_to(body_text,'UTF8')),'hex');
 select * into old from private.vibechat_send_operations o where o.sender_id=actor and o.operation_id=p_operation;
 if found then
  if old.kind<>'vc' or old.room_id<>p_room or old.body_digest<>digest_text then raise exception 'Operation key already used' using errcode='22023';end if;
  return old.message_id;
 end if;
 if exists(select 1 from vibe_live.sessions r where r.vibechat_thread_id=p_room and r.status='active' and r.expires_at>now() and (
   char_length(body_text)>500
   or (select count(*) from public.vc_messages m where m.thread_id=p_room and m.created_at>=r.created_at)+(select count(*) from vibe_live.class_messages m where m.session_id=r.id)>=400
   or (select count(*) from public.vc_messages m where m.thread_id=p_room and m.sender_id=actor and m.created_at>=r.created_at)+(select count(*) from vibe_live.class_messages m where m.session_id=r.id and m.sender_profile_id=actor)>=80
 )) then raise exception 'live_chat_limit';end if;
 if exists(select 1 from vibe_live.sessions r where r.vibechat_thread_id=p_room and r.status='active' and r.expires_at>now() and (
   exists(select 1 from public.vc_messages m where m.thread_id=p_room and m.sender_id=actor and m.created_at>=r.created_at and m.created_at>clock_timestamp()-interval '2 seconds')
   or exists(select 1 from vibe_live.class_messages m where m.session_id=r.id and m.sender_profile_id=actor and m.created_at>clock_timestamp()-interval '2 seconds')
 )) then raise exception 'live_chat_rate_limit';end if;
 if (select count(*) from private.vibechat_send_operations o where o.sender_id=actor and o.created_at>now()-interval '1 minute')>=10 then raise exception 'Message rate limit reached' using errcode='P0001',detail='VIBECHAT_RATE_LIMIT';end if;
 insert into public.vc_messages(thread_id,school_id,sender_id,body) values(p_room,null,actor,body_text) returning id into message_id;
 insert into private.vibechat_send_operations(sender_id,operation_id,kind,room_id,message_id,body_digest) values(actor,p_operation,'vc',p_room,message_id,digest_text);
 return message_id;
end;$send$;

create or replace function public.vibechat_group_invite(p_room uuid,p_recipients uuid[])
returns boolean language plpgsql volatile security definer set search_path='' as $invite$
declare actor uuid:=auth.uid(); recipient uuid;
begin
 if private.vibechat_group_joined(p_room) is null then raise exception 'Group unavailable' using errcode='42501';end if;
 perform 1 from public.vc_threads t where t.id=p_room and t.type='group' and t.created_by=actor for update;
 if not found or exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=p_room) then raise exception 'Only the group owner may invite eligible contacts to a general group' using errcode='42501';end if;
 if coalesce(cardinality(p_recipients),0) not between 1 and 19 then raise exception 'Select contacts' using errcode='22023';end if;
 foreach recipient in array p_recipients loop
  if recipient is null or not private.vibechat_group_contact(actor,recipient) then raise exception 'Contact unavailable' using errcode='42501';end if;
  if exists(select 1 from public.vc_participants p where p.thread_id=p_room and p.left_at is null and private.vibechat_pair_blocked(p.profile_id,recipient)) then raise exception 'Contact unavailable' using errcode='42501';end if;
  if not exists(select 1 from public.vc_participants p where p.thread_id=p_room and p.profile_id=recipient and p.left_at is null)
     and not exists(select 1 from private.vibechat_group_invites i where i.group_id=p_room and i.recipient_id=recipient) then
   if (select count(*) from public.vc_participants p where p.thread_id=p_room and p.left_at is null)+(select count(*) from private.vibechat_group_invites i where i.group_id=p_room and i.status='pending' and i.created_at>now()-interval '7 days')>=20 then raise exception 'Group is full' using errcode='22023';end if;
   insert into private.vibechat_group_invites(group_id,inviter_id,recipient_id) values(p_room,actor,recipient);
   perform private.vibechat_notify_inbox(recipient);
  end if;
 end loop;
 return true;
end;$invite$;

create or replace function public.vibechat_group_respond(p_invite uuid,p_accept boolean)
returns uuid language plpgsql volatile security definer set search_path='' as $respond$
declare actor uuid:=auth.uid(); i private.vibechat_group_invites%rowtype;
begin
 if actor is null or p_accept is null then raise exception 'Invitation unavailable' using errcode='42501';end if;
 select * into i from private.vibechat_group_invites x where x.id=p_invite and x.recipient_id=actor;
 if not found or exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=i.group_id) then raise exception 'Invitation unavailable' using errcode='42501';end if;
 perform 1 from public.vc_threads t where t.id=i.group_id and t.type='group' and t.created_by=i.inviter_id for update;
 if not found then raise exception 'Invitation unavailable' using errcode='42501';end if;
 select * into i from private.vibechat_group_invites x where x.id=p_invite and x.recipient_id=actor for update;
 if i.status='accepted' and p_accept and private.vibechat_group_joined(i.group_id) is not null then return i.group_id;end if;
 if i.status<>'pending' or i.created_at<now()-interval '7 days' then raise exception 'Invitation unavailable' using errcode='42501';end if;
 if not p_accept then update private.vibechat_group_invites set status='declined',responded_at=now() where id=p_invite;perform private.vibechat_notify_inbox(i.inviter_id);return null;end if;
 if not private.vibechat_group_contact(i.inviter_id,actor)
 or not exists(select 1 from public.vc_participants p where p.thread_id=i.group_id and p.profile_id=i.inviter_id and p.left_at is null)
 or exists(select 1 from public.vc_participants p where p.thread_id=i.group_id and p.left_at is null and (not private.vibechat_presence_eligible(p.profile_id) or private.vibechat_pair_blocked(actor,p.profile_id)))
 or (select count(*) from public.vc_participants p where p.thread_id=i.group_id and p.left_at is null)>=20 then raise exception 'Invitation unavailable' using errcode='42501';end if;
 insert into public.vc_participants(thread_id,profile_id,school_id,joined_at,last_read_at) values(i.group_id,actor,null,now(),now())
 on conflict(thread_id,profile_id) do update set joined_at=excluded.joined_at,last_read_at=excluded.last_read_at,left_at=null;
 update private.vibechat_group_invites set status='accepted',responded_at=now() where id=p_invite;
 perform private.vibechat_notify_room('vc',i.group_id);
 return i.group_id;
end;$respond$;

-- One unread calculation for the persistent inbox and the live room projection.
create function private.vibechat_group_unread(p_room uuid)
returns bigint language sql stable security definer set search_path='' as $unread$
 select count(*) from public.vc_participants p
 join public.vc_messages m on m.thread_id=p.thread_id
 where p.thread_id=p_room and p.profile_id=auth.uid() and p.left_at is null
 and private.vibechat_group_joined(p_room) is not null
 and m.sender_id<>auth.uid() and m.deleted_at is null
 and m.created_at>coalesce(p.last_read_at,p.joined_at)
 and private.vibechat_group_visible_message(p_room,m.sender_id,m.created_at)
$unread$;
revoke all on function private.vibechat_group_unread(uuid) from public,anon,authenticated;

create or replace function public.vibechat_group_list()
returns jsonb language sql stable security definer set search_path='' as $list$
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.subject,'owner',t.created_by=auth.uid(),
 'reuse_class_id',case when t.created_by=auth.uid() and origin.mode='school' then origin.class_id end,
 'reuse_tuition_group_id',case when t.created_by=auth.uid() and origin.mode='tuition' then origin.group_id end,
 'can_invite',t.created_by=auth.uid() and private.vibechat_presence_eligible(auth.uid()) and not exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=t.id),
 'members',(select count(*) from public.vc_participants x where x.thread_id=t.id and x.left_at is null and (not exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=t.id) or private.vibechat_classroom_member(t.id,x.profile_id))),
 'updated',coalesce(last_msg.created_at,t.created_at),'preview',coalesce(last_msg.body,''),'unread',private.vibechat_group_unread(t.id),
 'latest_incoming_id',incoming.id,'latest_incoming_at',incoming.created_at,
 'pinned',coalesce(pref.pinned,false),'archived',coalesce(pref.archived,false),'muted',coalesce(pref.muted,false))
 order by coalesce(pref.pinned,false) desc,coalesce(last_msg.created_at,t.created_at) desc),'[]'::jsonb)
 from public.vc_participants p join public.vc_threads t on t.id=p.thread_id and t.type='group'
 left join private.vibechat_classroom_groups class_group on class_group.thread_id=t.id
 left join vibe_live.sessions origin on origin.id=class_group.origin_session_id
 left join private.vibechat_conversation_preferences pref on pref.profile_id=auth.uid() and pref.kind='vc' and pref.room_id=t.id
 left join lateral(select left(m.body,80) as body,m.created_at from public.vc_messages m where m.thread_id=t.id and m.deleted_at is null and private.vibechat_group_visible_message(t.id,m.sender_id,m.created_at) order by m.created_at desc,m.id desc limit 1) last_msg on true
 left join lateral(select m.id,m.created_at from public.vc_messages m
 where m.thread_id=t.id and m.sender_id<>auth.uid() and m.deleted_at is null
 and private.vibechat_group_visible_message(t.id,m.sender_id,m.created_at)
 order by m.created_at desc,m.id desc limit 1) incoming on true
 where p.profile_id=auth.uid() and p.left_at is null and private.vibechat_group_joined(t.id) is not null
$list$;

-- Canonical notification/unread snapshot includes groups even when their tab is closed.
create or replace function public.vibechat_my_inbox_state()
returns jsonb language sql stable security definer set search_path='' as $state$
  with rooms as (
    select 'vc'::text as kind,t.id as room_id,p.last_read_at as legacy_read
    from public.vc_participants p join public.vc_threads t on t.id=p.thread_id and t.type='direct'
    where p.profile_id=auth.uid() and p.left_at is null and private.vc_user_is_thread_participant(t.id)
    union all
    select 'tuition',i.id,null::timestamptz from public.vibetutor_student_invitations i
      join lateral public.vibetutor_private_access(i.id) a on true where i.status='accepted'
  ), scoped as (
    select r.*,private.vibechat_room_peer(r.kind,r.room_id) as peer from rooms r
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind',r.kind,'room_id',r.room_id,
    'updated',last_message.created_at,'preview',left(last_message.body,80),
    'unread',coalesce(unread.n,0),
    'latest_incoming_id',incoming.id,'latest_incoming_at',incoming.created_at,
    'muted',coalesce(pref.muted,false) or private.vibechat_pair_blocked(auth.uid(),r.peer),
    'peer_online',case when r.kind='vc' and not private.vibechat_pair_blocked(auth.uid(),r.peer)
      and private.vibechat_presence_eligible(auth.uid()) and private.vibechat_presence_eligible(r.peer)
      and coalesce(my_presence.enabled,false) and coalesce(peer_presence.enabled,false)
      then coalesce(peer_presence.seen_at>now()-interval '60 seconds',false) else false end,
    'peer_delivered_at',case when not private.vibechat_pair_blocked(auth.uid(),r.peer) then theirs.delivered_at end,
    'peer_read_at',case when not private.vibechat_pair_blocked(auth.uid(),r.peer) then theirs.read_at end)), '[]'::jsonb) || (select coalesce(jsonb_agg(jsonb_build_object(
    'kind','group','room_id',g->'id','updated',g->'updated','preview',g->'preview','unread',g->'unread',
    'latest_incoming_id',g->'latest_incoming_id','latest_incoming_at',g->'latest_incoming_at','muted',g->'muted',
    'peer_online',false,'peer_delivered_at',null,'peer_read_at',null)), '[]'::jsonb)
    from jsonb_array_elements(public.vibechat_group_list()) g)
  from scoped r
  left join private.vibechat_conversation_preferences pref on pref.profile_id=auth.uid() and pref.kind=r.kind and pref.room_id=r.room_id
  left join private.vibechat_presence my_presence on my_presence.profile_id=auth.uid()
  left join private.vibechat_presence peer_presence on peer_presence.profile_id=r.peer
  left join private.vibechat_receipts mine on mine.kind=r.kind and mine.room_id=r.room_id and mine.profile_id=auth.uid()
  left join private.vibechat_receipts theirs on theirs.kind=r.kind and theirs.room_id=r.room_id and theirs.profile_id=r.peer
  left join lateral (
    select x.id,x.created_at,x.body from (
      select m.id,m.created_at,m.body from public.vc_messages m where r.kind='vc' and m.thread_id=r.room_id and m.deleted_at is null
      union all select m.id,m.created_at,m.body from public.vibetutor_lesson_messages m where r.kind='tuition' and m.invitation_id=r.room_id and m.deleted_at is null
    ) x order by x.created_at desc,x.id desc limit 1
  ) last_message on true
  left join lateral (
    select x.id,x.created_at from (
      select m.id,m.created_at from public.vc_messages m where r.kind='vc' and m.thread_id=r.room_id and m.deleted_at is null and m.sender_id=r.peer
      union all select m.id,m.created_at from public.vibetutor_lesson_messages m where r.kind='tuition' and m.invitation_id=r.room_id and m.deleted_at is null and m.sender_id=r.peer
    ) x order by x.created_at desc,x.id desc limit 1
  ) incoming on true
  left join lateral (
    select count(*) as n from (
      select m.created_at from public.vc_messages m where r.kind='vc' and m.thread_id=r.room_id and m.deleted_at is null and m.sender_id=r.peer
      union all select m.created_at from public.vibetutor_lesson_messages m where r.kind='tuition' and m.invitation_id=r.room_id and m.deleted_at is null and m.sender_id=r.peer
    ) x where x.created_at>coalesce(greatest(mine.read_at,r.legacy_read),'-infinity'::timestamptz)
  ) unread on true
  where auth.uid() is not null and r.peer is not null and exists(select 1 from public.profiles p where p.id=auth.uid() and p.account_status::text='active' and not coalesce(p.is_anonymized,false));
$state$;

create or replace function private.vibechat_push_member(p_user uuid,p_kind text,p_room uuid)
returns boolean language sql stable security definer set search_path='' as $member$
 select exists(select 1 from public.profiles p where p.id=p_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false))
 and case when p_kind='vc' and exists(
  select 1 from private.vibechat_school_direct_scopes scope where scope.thread_id=p_room
 ) then private.vibechat_school_direct_member(p_room,p_user)
 when p_kind='vc' then exists(
  select 1 from public.vc_threads t join public.vc_participants m on m.thread_id=t.id and m.profile_id=p_user and m.left_at is null
  where t.id=p_room and (t.type='direct' or (t.type='group' and private.vibechat_group_member_eligible(p_room,p_user)))
  and (t.type='group' or (select count(*) from public.vc_participants x where x.thread_id=t.id and x.left_at is null)=2)
  and (t.student_id is null or exists(
    select 1 from public.parent_student_links l join public.students s on s.id=l.student_id and s.deleted_at is null join public.classes c on c.id=s.class_id
    where l.parent_id=p_user and l.student_id=t.student_id and c.school_id=t.school_id and (l.school_id is null or l.school_id=c.school_id)
  ) or exists(
    select 1 from public.students s join public.classes c on c.id=s.class_id
    join public.school_members sm on sm.school_id=c.school_id and sm.profile_id=p_user
    join public.profiles staff on staff.id=p_user and staff.role in ('teacher','admin')
    where s.id=t.student_id and s.deleted_at is null and c.school_id=t.school_id and (staff.role='admin' or exists(
      select 1 from public.teacher_classes a where a.teacher_id=p_user and a.class_id=c.id and a.school_id=c.school_id
    ))
  ))
 ) when p_kind='tuition' then exists(
  select 1 from public.vibetutor_student_invitations i join public.students s on s.id=i.student_id and s.deleted_at is null
  where i.id=p_room and i.status='accepted' and p_user in (i.tutor_id,s.profile_id)
 ) else false end
$member$;

-- Message-specific classroom reports use the existing VibeChat report ledger.
alter table public.vibechat_reports add column message_id uuid references public.vc_messages(id) on delete cascade;
create unique index vibechat_report_message_once on public.vibechat_reports(reporter_id,message_id) where message_id is not null;

-- Deleted classroom group text is not readable through raw PostgREST SELECT.
-- Ordinary groups also must not expose deleted message bodies.
alter policy vibechat_group_message_read on public.vc_messages
 using(not private.vibechat_is_group(thread_id) or (deleted_at is null and private.vibechat_group_visible_message(thread_id,sender_id,created_at)));

-- Patch the existing live command, preserving all existing admission,
-- teacher-only checks, legacy messages and unrelated classroom actions.
create function private.vibechat_live_tuition_room(p_session uuid,p_student uuid)
returns uuid language plpgsql stable security definer set search_path='' as $tuition$
declare r vibe_live.sessions%rowtype; invitation uuid; candidates bigint;
begin
 select * into r from vibe_live.sessions where id=p_session;
 if not found or r.mode not in ('tuition','open') then return null;end if;
 if not exists(select 1 from vibe_live.participants p where p.session_id=r.id and p.student_id=p_student)
 or (r.mode='open' and not exists(
  select 1 from vibe_live.waiting_requests w
  where w.session_id=r.id and w.student_id=p_student and w.status='admitted'
 ))
 or not vibe_live.can_join(p_student,r.teacher_id,r.mode,r.class_id,r.school_id,r.group_id)
 or not exists(select 1 from public.students s where s.id=p_student and auth.uid() in (r.teacher_id,s.profile_id)) then
  raise exception 'live_not_authorized' using errcode='42501';
 end if;
 select count(*),(array_agg(i.id))[1] into candidates,invitation
 from public.vibetutor_student_invitations i
 where i.tutor_id=r.teacher_id and i.student_id=p_student and i.status='accepted';
 -- Open-room admission permits the existing session-local private chat.
 -- Only a unique, currently authorized tuition relationship can add history.
 if r.mode='open' and candidates=0 then return null;end if;
 if candidates<>1 or not exists(select 1 from public.vibetutor_private_access(invitation)) then
  raise exception 'live_not_authorized' using errcode='42501';
 end if;
 return invitation;
end;$tuition$;
revoke all on function private.vibechat_live_tuition_room(uuid,uuid) from public,anon,authenticated;

-- Read the canonical watermark for an admitted school or tuition pair.
-- One revoked relationship must not break the room projection.
create function private.vibechat_live_direct_unread(p_session uuid,p_student uuid)
returns bigint language plpgsql volatile security definer set search_path='' as $unread$
declare invitation uuid; peer uuid; room_kind text;
begin
 begin
  if exists(select 1 from vibe_live.sessions r where r.id=p_session and r.mode='school') then
   room_kind:='vc';
   invitation:=private.vibechat_live_school_direct(p_session,p_student,false);
  else
   room_kind:='tuition';
   invitation:=private.vibechat_live_tuition_room(p_session,p_student);
  end if;
 exception when insufficient_privilege then return 0;
 end;
 if invitation is null then return 0;end if;
 peer:=private.vibechat_room_peer(room_kind,invitation);
 if peer is null or private.vibechat_pair_blocked(auth.uid(),peer) then return 0;end if;
 return (select count(*) from private.vibechat_live_direct_messages m
   left join private.vibechat_receipts rec on rec.kind=room_kind and rec.room_id=invitation and rec.profile_id=auth.uid()
   where m.kind=room_kind and m.room_id=invitation and m.sender_id=peer and m.deleted_at is null
   and m.created_at>coalesce(rec.read_at,'-infinity'::timestamptz));
end;$unread$;
revoke all on function private.vibechat_live_direct_unread(uuid,uuid) from public,anon,authenticated;

do $routing$
declare src text:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure); old text; replacement text;
begin
 old:=$a$     insert into vibe_live.sessions(class_id,school_id,teacher_id,title,mode,group_id) values(p_class_id,school,caller,body,session_mode,target_group) returning * into room;$a$;
 replacement:=old||$a$
     if p_payload ? 'chatGroupId' then
       if room.mode<>'school' and (room.mode<>'tuition' or room.group_id is null)
        then raise exception 'live_chat_group_unavailable' using errcode='42501';end if;
       if p_payload->>'chatGroupId' is not null and
          not private.vibechat_classroom_group_matches((p_payload->>'chatGroupId')::uuid,room.id)
        then raise exception 'live_chat_group_unavailable' using errcode='42501';end if;
       update vibe_live.sessions set vibechat_group_explicit=true,
         vibechat_requested_group=(p_payload->>'chatGroupId')::uuid where id=room.id returning * into room;
     end if;$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom start anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$    if room.mode<>session_mode or room.group_id is distinct from target_group then raise exception 'live_end_previous_session'; end if;$a$;
 replacement:=old||$a$
    if p_payload ? 'chatGroupId' and (
      not room.vibechat_group_explicit or room.vibechat_requested_group is distinct from (p_payload->>'chatGroupId')::uuid
    ) then raise exception 'live_end_previous_session';end if;$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected existing classroom anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$dm_prior vibe_live.private_messages%rowtype;$a$;
 replacement:=old||' dm_room uuid; dm_kind text; dm_message_id uuid; dm_receipt_id uuid;';
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected private message declaration';end if;
 src:=replace(src,old,replacement);

 old:=$a$   if p_action='dm_typing' then$a$;
 replacement:=$a$   if room.mode='school' then
     dm_kind:='vc';
     dm_room:=private.vibechat_live_school_direct(room.id,dm_student,false);
   else
     dm_kind:='tuition';
     dm_room:=private.vibechat_live_tuition_room(room.id,dm_student);
   end if;
   if p_action='dm_send' and p_payload ? 'queueOwner' and p_payload->>'queueOwner' is distinct from caller::text then
     raise exception 'live_not_authorized' using errcode='42501';
   end if;
   if p_action in ('dm_send','dm_typing') and (
     (dm_room is not null and private.vibechat_room_blocked(dm_kind,dm_room))
     or (room.mode in ('school','open') and exists(
       select 1 from public.students s where s.id=dm_student
       and private.vibechat_pair_blocked(room.teacher_id,s.profile_id)
     ))
   ) then
     raise exception 'live_not_authorized' using errcode='42501';
   end if;
$a$||old;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected private message typing anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$       if (select count(*) from vibe_live.private_messages m where m.session_id=room.id and m.student_id=dm_student)>=120$a$;
 replacement:=$a$       if dm_kind='vc' and dm_room is null then
         dm_room:=private.vibechat_live_school_direct(room.id,dm_student,true);
       end if;
       if dm_room is not null then
         if not exists(select 1 from private.vibechat_send_operations o where o.sender_id=caller and o.operation_id=dm_request) then
           if (select count(*) from vibe_live.private_messages m where m.session_id=room.id and m.student_id=dm_student)
             +(select count(*) from private.vibechat_live_direct_messages m where m.kind=dm_kind and m.room_id=dm_room and m.created_at>=room.created_at)>=120
             or (select count(*) from vibe_live.private_messages m where m.session_id=room.id)
             +(select count(*) from public.vibetutor_lesson_messages m
               join public.vibetutor_student_invitations i on i.id=m.invitation_id and i.tutor_id=room.teacher_id
               where m.created_at>=room.created_at and exists(select 1 from vibe_live.participants p where p.session_id=room.id and p.student_id=i.student_id))
             +(select count(*) from public.vc_messages m
               join private.vibechat_school_direct_scopes scope on scope.thread_id=m.thread_id
                 and scope.teacher_id=room.teacher_id and scope.class_id=room.class_id and scope.school_id=room.school_id
               where m.created_at>=room.created_at and exists(select 1 from vibe_live.participants p where p.session_id=room.id and p.student_id=scope.student_id))>=2400
             then raise exception 'live_message_limit';end if;
         end if;
         dm_message_id:=public.vibechat_send_once(caller,dm_kind,dm_room,dm_request,body);
       else
         -- A retry after losing persistent access must not write a second
         -- copy to the session-local chat.
         if room.mode='open' and exists(select 1 from private.vibechat_send_operations o
           where o.sender_id=caller and o.operation_id=dm_request)
         then raise exception 'live_request_id_reused';end if;
$a$||old;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected private message send anchor';end if;
 src:=replace(src,old,replacement);
 old:=$a$       if dm_prior.body is distinct from body then raise exception 'live_request_id_reused'; end if;
     end if;$a$;
 replacement:=$a$       if dm_prior.body is distinct from body then raise exception 'live_request_id_reused'; end if;
       end if;
     end if;$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected private message receipt anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$   return jsonb_build_object('peerTyping',exists($a$;
 replacement:=$a$   if dm_room is not null then
     if p_action in ('dm_list','dm_read') then
       select m.id into dm_receipt_id from private.vibechat_live_direct_messages m
       where m.kind=dm_kind and m.room_id=dm_room and m.sender_id<>caller and m.deleted_at is null
       order by m.created_at desc,m.id desc limit 1;
       if dm_receipt_id is not null then
         perform public.vibechat_ack_message(dm_kind,dm_room,dm_receipt_id,p_action='dm_read');
       end if;
     end if;
     return jsonb_build_object('conversationId',dm_room,'conversationKind',dm_kind,'messageId',dm_message_id,
       'typingAllowed',room.status='active' and private.vibechat_can_use_typing_topic('vibechat:'||dm_kind||':'||dm_room::text),
       'peerTyping',false,
       'messages',coalesce((select jsonb_agg(to_jsonb(q) order by q."createdAt",q.id) from (
         select m.id,m.body,m.sender_role as sender,m.created_at as "createdAt",m.delivered_at as "deliveredAt",m.read_at as "readAt"
         from vibe_live.private_messages m where m.session_id=room.id and m.student_id=dm_student
         union all
         select m.id,m.body,case when m.sender_id=room.teacher_id then 'teacher' else 'learner' end,m.created_at,
           case when rec.delivered_at>=m.created_at then m.created_at end,
           case when rec.read_at>=m.created_at then m.created_at end
         from private.vibechat_live_direct_messages m
         left join private.vibechat_receipts rec on rec.kind=dm_kind and rec.room_id=dm_room
           and rec.profile_id=case when m.sender_id=caller then private.vibechat_room_peer(dm_kind,dm_room) else caller end
         where m.kind=dm_kind and m.room_id=dm_room and m.deleted_at is null
         order by "createdAt" desc,id desc limit 120
       ) q),'[]'::jsonb));
   end if;
$a$||old;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected private message list anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$'chatEnabled',room.chat_enabled,'expiresAt'$a$;
 replacement:=$a$'chatEnabled',room.chat_enabled,'chatUnread',private.vibechat_group_unread(room.vibechat_thread_id),'expiresAt'$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom unread projection';end if;
 src:=replace(src,old,replacement);

 old:=$a$(select count(*) from vibe_live.private_messages m where m.session_id=room.id and m.student_id=p.student_id and m.sender_role='learner' and m.read_at is null)$a$;
 replacement:=$a$($a$||old||$a$+private.vibechat_live_direct_unread(room.id,p.student_id))$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected teacher unread projection';end if;
 src:=replace(src,old,replacement);
 old:=$a$(select count(*) from vibe_live.private_messages m where m.session_id=room.id and m.student_id=learner and m.sender_role='teacher' and m.read_at is null)$a$;
 replacement:=$a$($a$||old||$a$+private.vibechat_live_direct_unread(room.id,learner))$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected learner unread projection';end if;
 src:=replace(src,old,replacement);

 old:=$a$insert into vibe_live.participants(session_id,student_id) values(room.id,learner) on conflict do nothing;$a$;
 replacement:=old||$a$
   if room.mode='school' or (room.mode='tuition' and room.group_id is not null) then
     perform private.vibechat_bind_classroom_group(room.id);
     select * into room from vibe_live.sessions where id=room.id;
   end if;$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom join anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$   if p_action='chat_list' then$a$;
 replacement:=$a$   -- A bound classroom must not create a parallel legacy conversation for
   -- a departed, ambiguous or otherwise ineligible member. Lesson attendance
   -- remains independent of permission to read or send group messages.
   if room.vibechat_thread_id is not null and not private.vibechat_classroom_member(room.vibechat_thread_id,caller) then
     if p_action='chat_list' then
       return jsonb_build_object('enabled',false,'scopeDenied',true,'messages','[]'::jsonb);
     elsif p_action in ('chat_send','chat_hide','chat_report') then
       raise exception 'live_chat_scope_unavailable' using errcode='42501';
     end if;
   end if;
   if p_action='chat_list' and private.vibechat_classroom_member(room.vibechat_thread_id,caller) then
     return jsonb_build_object('enabled',room.chat_enabled,'conversationId',room.vibechat_thread_id,'messages',coalesce((
       select jsonb_agg(to_jsonb(q) order by q."sentAt",q.id) from (
         select m.id,m.body,case when m.sender_role='teacher' then 'Teacher' else coalesce(s.name,'Learner') end as author,
           m.sender_profile_id=caller as own,m.hidden_at is not null as hidden,m.created_at as "sentAt",false as canonical,
           case when is_teacher then (select count(*) from vibe_live.class_reports rep where rep.message_id=m.id) else 0 end as reports
         from vibe_live.class_messages m left join public.students s on s.id=m.sender_student_id and s.deleted_at is null
         where m.session_id=room.id and (is_teacher or m.hidden_at is null)
         union all
         select m.id,case when m.deleted_at is null then m.body else '' end,
           case when m.sender_id=room.teacher_id then 'Teacher' else coalesce(p.full_name,'Viber') end,
           m.sender_id=caller,m.deleted_at is not null,m.created_at,true,
           case when is_teacher then (select count(*) from public.vibechat_reports rep where rep.message_id=m.id and rep.room_id=m.thread_id) else 0 end
         from public.vc_messages m left join public.profiles p on p.id=m.sender_id
         where m.thread_id=room.vibechat_thread_id and (is_teacher or m.deleted_at is null)
           and private.vibechat_group_visible_message(m.thread_id,m.sender_id,m.created_at)
         order by "sentAt" desc,id desc limit 80
       ) q
     ),'[]'::jsonb));
   end if;
   if p_action='chat_list' then$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom list anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$     chat_request:=(p_payload->>'requestId')::uuid;$a$;
 replacement:=old||$a$
     if p_payload ? 'queueOwner' and p_payload->>'queueOwner' is distinct from caller::text then
       raise exception 'live_not_authorized' using errcode='42501';
     end if;
     -- Existing session-local retry receipts stay authoritative after binding.
     if not exists(select 1 from vibe_live.class_messages m where m.session_id=room.id and m.sender_profile_id=caller and m.request_id=chat_request)
       and private.vibechat_classroom_member(room.vibechat_thread_id,caller) then
       chat_message:=public.vibechat_group_send(caller,room.vibechat_thread_id,chat_request,chat_body);
       return jsonb_build_object('sent',true,'messageId',chat_message,'conversationId',room.vibechat_thread_id);
     end if;$a$;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom send anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$     update vibe_live.class_messages m set hidden_at=clock_timestamp()$a$;
 replacement:=$a$     if private.vibechat_classroom_member(room.vibechat_thread_id,caller) then
       perform 1 from public.vc_threads t where t.id=room.vibechat_thread_id for update;
       update public.vc_messages m set deleted_at=clock_timestamp()
        where m.thread_id=room.vibechat_thread_id and m.id=chat_message and m.deleted_at is null;
       if found then
         update vibe_live.sessions set version=version+1 where id=room.id;
         return jsonb_build_object('hidden',true);
       end if;
     end if;
$a$||old;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom hide anchor';end if;
 src:=replace(src,old,replacement);

 old:=$a$     if not exists(select 1 from vibe_live.class_messages m where m.session_id=room.id and m.id=chat_message$a$;
 replacement:=$a$     if private.vibechat_classroom_member(room.vibechat_thread_id,caller)
       and exists(select 1 from public.vc_messages m where m.thread_id=room.vibechat_thread_id and m.id=chat_message
         and m.deleted_at is null and m.sender_id<>caller and private.vibechat_group_visible_message(m.thread_id,m.sender_id,m.created_at)) then
       if not exists(select 1 from public.vibechat_reports rep where rep.reporter_id=caller and rep.message_id=chat_message) then
         if (select count(*) from public.vibechat_reports rep where rep.reporter_id=caller and rep.created_at>now()-interval '1 day')>=10 then raise exception 'live_report_limit';end if;
         insert into public.vibechat_reports(reporter_id,room_kind,room_id,message_id,reason)
          values(caller,'vc',room.vibechat_thread_id,chat_message,'safety')
          on conflict(reporter_id,message_id) where message_id is not null do nothing;
       end if;
       return jsonb_build_object('reported',true);
     end if;
$a$||old;
 if (length(src)-length(replace(src,old,'')))/length(old)<>1 then raise exception 'Unexpected classroom report anchor';end if;
 src:=replace(src,old,replacement);
 execute src;
end;$routing$;

create or replace function public.vibechat_group_ack(p_room uuid,p_message uuid)
returns boolean language plpgsql volatile security definer set search_path='' as $ack$
declare at_time timestamptz;
begin
 if private.vibechat_group_joined(p_room) is null then return false;end if;
 select m.created_at into at_time from public.vc_messages m where m.id=p_message and m.thread_id=p_room and m.deleted_at is null and private.vibechat_group_visible_message(p_room,m.sender_id,m.created_at);
 if not found then return false;end if;
 update public.vc_participants p set last_read_at=greatest(p.last_read_at,at_time) where p.thread_id=p_room and p.profile_id=auth.uid() and p.left_at is null and (p.last_read_at is null or p.last_read_at<at_time);
 if found then perform private.vibechat_notify_inbox(auth.uid());end if;
 return true;
end;$ack$;

-- CREATE OR REPLACE preserves the existing function grants. No public helper grants.
notify pgrst,'reload schema';
commit;
