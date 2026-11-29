-- P0 classroom binding and scoped canonical group authority. No live entrypoint activation.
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
   and (origin.mode<>'open' or (exists(select 1 from vibe_live.waiting_requests w where w.session_id=origin.id and w.student_id=s.id and w.status='admitted')
     and exists(select 1 from public.vibetutor_student_invitations i where i.tutor_id=origin.teacher_id and i.student_id=s.id and i.status='accepted')))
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

create or replace function public.vibechat_group_list()
returns jsonb language sql stable security definer set search_path='' as $list$
 select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.subject,'owner',t.created_by=auth.uid(),'members',(select count(*) from public.vc_participants x where x.thread_id=t.id and x.left_at is null and (not exists(select 1 from private.vibechat_classroom_groups g where g.thread_id=t.id) or private.vibechat_classroom_member(t.id,x.profile_id))),
 'updated',coalesce(last_msg.created_at,t.created_at),'preview',coalesce(last_msg.body,''),'unread',(select count(*) from public.vc_messages m where m.thread_id=t.id and m.sender_id<>auth.uid() and m.deleted_at is null and m.created_at>coalesce(p.last_read_at,p.joined_at) and private.vibechat_group_visible_message(t.id,m.sender_id,m.created_at)),
 'pinned',coalesce(pref.pinned,false),'archived',coalesce(pref.archived,false),'muted',coalesce(pref.muted,false))
 order by coalesce(pref.pinned,false) desc,coalesce(last_msg.created_at,t.created_at) desc),'[]'::jsonb)
 from public.vc_participants p join public.vc_threads t on t.id=p.thread_id and t.type='group'
 left join private.vibechat_conversation_preferences pref on pref.profile_id=auth.uid() and pref.kind='vc' and pref.room_id=t.id
 left join lateral(select left(m.body,80) as body,m.created_at from public.vc_messages m where m.thread_id=t.id and m.deleted_at is null and private.vibechat_group_visible_message(t.id,m.sender_id,m.created_at) order by m.created_at desc,m.id desc limit 1) last_msg on true
 where p.profile_id=auth.uid() and p.left_at is null and private.vibechat_group_joined(t.id) is not null
$list$;

create or replace function private.vibechat_push_member(p_user uuid,p_kind text,p_room uuid)
returns boolean language sql stable security definer set search_path='' as $member$
 select exists(select 1 from public.profiles p where p.id=p_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false))
 and case when p_kind='vc' then exists(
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

-- CREATE OR REPLACE preserves the existing function grants. No public helper grants.
notify pgrst,'reload schema';
commit;
