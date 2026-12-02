-- Candidate: public scheduled class announcements, not paid or private bookings.
-- Existing VibeClass remains the sole room and admission authority.
begin;
-- access: service-only vibe_live.online_class_events
-- authorization-test: vibe_live.online_class_events
create table if not exists vibe_live.online_class_events (
 id uuid primary key default gen_random_uuid(),
 host_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 description text not null default '' check(char_length(description)<=1200),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 cancelled_at timestamptz,
 room_id uuid unique references vibe_live.sessions(id) on delete restrict,
 created_at timestamptz not null default now(),
 check(ends_at>starts_at and ends_at<=starts_at+interval '2 hours')
);
alter table vibe_live.online_class_events enable row level security;
revoke all on vibe_live.online_class_events from public,anon,authenticated,service_role;
create index if not exists online_class_events_host_time on vibe_live.online_class_events(host_id,starts_at,ends_at) where cancelled_at is null;

-- access: service-only vibe_live.online_class_rsvps
-- authorization-test: vibe_live.online_class_rsvps
create table if not exists vibe_live.online_class_rsvps (
 event_id uuid not null references vibe_live.online_class_events(id) on delete cascade,
 profile_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(event_id,profile_id)
);
alter table vibe_live.online_class_rsvps enable row level security;
revoke all on vibe_live.online_class_rsvps from public,anon,authenticated,service_role;
create index if not exists online_class_rsvps_profile on vibe_live.online_class_rsvps(profile_id,event_id);

-- access: service-only vibe_live.online_private_bookings
-- authorization-test: vibe_live.online_private_bookings
-- Private appointment metadata only. No private-room capability is created here.
create table if not exists vibe_live.online_private_bookings (
 id uuid primary key default gen_random_uuid(),
 expert_id uuid not null references public.profiles(id) on delete cascade,
 requester_id uuid not null references public.profiles(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 1 and 120),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 status text not null default 'requested' check(status in ('requested','accepted','declined','cancelled')),
 proposed_by uuid not null,
 proposal_version integer not null default 1 check(proposal_version>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(expert_id<>requester_id),
 check(proposed_by in (expert_id,requester_id)),
 check(ends_at>starts_at and ends_at<=starts_at+interval '2 hours')
);
alter table vibe_live.online_private_bookings enable row level security;
revoke all on vibe_live.online_private_bookings from public,anon,authenticated,service_role;
create index if not exists online_private_bookings_expert_time on vibe_live.online_private_bookings(expert_id,starts_at) where status in ('requested','accepted');
create index if not exists online_private_bookings_requester_time on vibe_live.online_private_bookings(requester_id,starts_at) where status in ('requested','accepted');

-- Public projection contains only the event and its already-public host name.
-- No classroom ID or private audience data is exposed.
create or replace view public.vibetutor_online_upcoming_classes
with (security_invoker=false,security_barrier=true) as
select e.id,e.host_id,t.display_name as host_name,e.title,e.description,e.starts_at,e.ends_at,
 exists(select 1 from vibe_live.sessions s where s.id=e.room_id and s.teacher_id=e.host_id and s.mode='open' and s.status='active' and s.expires_at>now()) as is_live
from vibe_live.online_class_events e
join public.vibetutor_online_public_tutors t on t.profile_id=e.host_id
where e.cancelled_at is null and e.ends_at>now()
 and (e.room_id is null or exists(select 1 from vibe_live.sessions s where s.id=e.room_id and s.status in ('active','paused') and s.expires_at>now()))
 and exists(select 1 from public.profiles p where p.id=e.host_id and p.account_status::text='active' and not p.is_anonymized);
-- Host eligibility is tested by the command below. The public projection uses
-- the existing public listing and active-profile gate without exposing private data.
revoke all on public.vibetutor_online_upcoming_classes from public,anon,authenticated;
grant select on public.vibetutor_online_upcoming_classes to anon,authenticated;

create or replace function public.vibetutor_online_schedule(p_action text,p_event uuid default null,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $schedule$
declare caller uuid:=auth.uid(); e vibe_live.online_class_events%rowtype;
 room_result jsonb; bound_room uuid;
 new_title text; new_description text; start_time timestamptz; end_time timestamptz;
begin
 if caller is null or not vibe_live.host_allowed(caller,'open',null,null,null) then
  raise exception 'online_schedule_not_authorized' using errcode='42501';
 end if;
 if p_action='mine' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'description',x.description,'starts_at',x.starts_at,'ends_at',x.ends_at,'cancelled_at',x.cancelled_at,'room_id',x.room_id) order by x.starts_at)
   from (select * from vibe_live.online_class_events where host_id=caller and ends_at>now()-interval '1 day' order by starts_at limit 100) x),'[]'::jsonb);
 end if;
 if p_action='my_rsvps' then
  return coalesce((select jsonb_agg(r.event_id order by r.created_at desc)
   from vibe_live.online_class_rsvps r join public.vibetutor_online_upcoming_classes v on v.id=r.event_id
   where r.profile_id=caller),'[]'::jsonb);
 end if;
 if p_action='unrsvp' then
  delete from vibe_live.online_class_rsvps where event_id=p_event and profile_id=caller;
  return jsonb_build_object('id',p_event,'saved',false);
 end if;
 if p_action='rsvp' then
  select * into e from vibe_live.online_class_events where id=p_event for update;
  if not found or e.host_id=caller or e.cancelled_at is not null or e.starts_at<=now()
   or not exists(select 1 from public.vibetutor_online_upcoming_classes where id=e.id) then
   raise exception 'online_schedule_not_authorized' using errcode='42501';
  end if;
  -- Attendance intent is private, idempotent and never an admission grant.
  perform pg_advisory_xact_lock(hashtextextended('online-class-rsvp:'||caller::text,0));
  if not exists(select 1 from vibe_live.online_class_rsvps where event_id=e.id and profile_id=caller)
    and (select count(*) from vibe_live.online_class_rsvps r join public.vibetutor_online_upcoming_classes v on v.id=r.event_id where r.profile_id=caller)>=100 then
   raise exception 'online_schedule_limit' using errcode='22023';
  end if;
  insert into vibe_live.online_class_rsvps(event_id,profile_id) values(e.id,caller) on conflict do nothing;
  return jsonb_build_object('id',e.id,'saved',true);
 end if;
 if p_action='join_link' then
  select * into e from vibe_live.online_class_events where id=p_event and cancelled_at is null and ends_at>now();
  if not found or e.room_id is null or not exists(select 1 from public.vibetutor_online_upcoming_classes where id=e.id and is_live) then
   raise exception 'online_schedule_not_live' using errcode='42501';
  end if;
  -- Canonical learner discovery and eventual admission remain authoritative.
  room_result:=vibe_live.command('list',null,null,null,jsonb_build_object('host',false));
  if not exists(select 1 from jsonb_array_elements(room_result) r where r->>'id'=e.room_id::text and r->>'mode'='open' and r->>'canJoin'='true' and r->>'own'='false') then
   raise exception 'online_schedule_not_authorized' using errcode='42501';
  end if;
  return jsonb_build_object('room_id',e.room_id);
 end if;
 if p_action='start' then
  select * into e from vibe_live.online_class_events where id=p_event and host_id=caller for update;
  if not found or e.cancelled_at is not null or e.starts_at>now()+interval '15 minutes' or e.ends_at<=now()
   or not exists(select 1 from public.vibetutor_online_public_tutors where profile_id=caller) then
   raise exception 'online_schedule_not_authorized' using errcode='42501';
  end if;
  perform 1 from public.profiles where id=caller for update;
  if e.room_id is not null then
   if not exists(select 1 from vibe_live.sessions where id=e.room_id and teacher_id=caller and mode='open' and status in ('active','paused') and expires_at>now()) then
    raise exception 'online_schedule_room_closed' using errcode='22023';
   end if;
   return jsonb_build_object('room_id',e.room_id);
  end if;
  if exists(select 1 from vibe_live.sessions where teacher_id=caller and class_id is null and status in ('active','paused') and expires_at>now()) then
   raise exception 'online_schedule_existing_room' using errcode='23505';
  end if;
  room_result:=vibe_live.command('start',null,null,null,jsonb_build_object('host',true,'mode','open','title',e.title));
  bound_room:=(room_result->>'id')::uuid;
  if bound_room is null or not exists(select 1 from vibe_live.sessions where id=bound_room and teacher_id=caller and mode='open' and class_id is null and status='active') then
   raise exception 'online_schedule_invalid_room';
  end if;
  update vibe_live.sessions set expires_at=least(expires_at,e.ends_at) where id=bound_room;
  update vibe_live.online_class_events set room_id=bound_room where id=e.id;
  return jsonb_build_object('room_id',bound_room);
 end if;
 if p_action='cancel' then
  update vibe_live.online_class_events set cancelled_at=coalesce(cancelled_at,now())
  where id=p_event and host_id=caller and room_id is null returning * into e;
  if not found then raise exception 'online_schedule_not_authorized' using errcode='42501'; end if;
  return jsonb_build_object('id',e.id,'cancelled',true);
 end if;
 if p_action not in ('create','edit') or p_action is null then raise exception 'online_schedule_invalid_action'; end if;
 if not exists(select 1 from public.vibetutor_online_public_tutors where profile_id=caller) then
  raise exception 'online_schedule_public_profile_required' using errcode='42501';
 end if;
 new_title:=btrim(coalesce(p_payload->>'title',''));
 new_description:=btrim(coalesce(p_payload->>'description',''));
 if coalesce(p_payload->>'starts_at','') !~ 'T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(p_payload->>'ends_at','') !~ 'T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'online_schedule_invalid_details' using errcode='22023'; end if;
 start_time:=(p_payload->>'starts_at')::timestamptz;
 end_time:=(p_payload->>'ends_at')::timestamptz;
 if char_length(new_title) not between 1 and 120 or char_length(new_description)>1200
  or start_time is null or end_time is null or start_time<=now() or start_time>now()+interval '90 days'
  or end_time<=start_time or end_time>start_time+interval '2 hours' then
  raise exception 'online_schedule_invalid_details' using errcode='22023';
 end if;
 -- Serialize per-host scheduling to reject overlapping announcements.
 perform pg_advisory_xact_lock(hashtextextended('online-class-event:'||caller::text,0));
 if p_action='edit' then
  select * into e from vibe_live.online_class_events where id=p_event and host_id=caller and cancelled_at is null and room_id is null and starts_at>now() for update;
  if not found then raise exception 'online_schedule_not_authorized' using errcode='42501'; end if;
 end if;
 if exists(select 1 from vibe_live.online_class_events where host_id=caller and cancelled_at is null
   and (p_action='create' or id<>p_event) and starts_at<end_time and ends_at>start_time)
   or exists(select 1 from vibe_live.online_private_bookings where status='accepted' and (expert_id=caller or requester_id=caller) and starts_at<end_time and ends_at>start_time) then raise exception 'online_schedule_conflict' using errcode='23505'; end if;
 if p_action='edit' then
  update vibe_live.online_class_events set title=new_title,description=new_description,starts_at=start_time,ends_at=end_time where id=e.id returning * into e;
  return jsonb_build_object('id',e.id);
 end if;
 if (select count(*) from vibe_live.online_class_events where host_id=caller and cancelled_at is null and ends_at>now())>=30 then
  raise exception 'online_schedule_limit' using errcode='22023';
 end if;
 insert into vibe_live.online_class_events(host_id,title,description,starts_at,ends_at)
 values(caller,new_title,new_description,start_time,end_time) returning * into e;
 return jsonb_build_object('id',e.id);
end;
$schedule$;
revoke all on function public.vibetutor_online_schedule(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.vibetutor_online_schedule(text,uuid,jsonb) to authenticated;

-- Candidate: private appointment agreement, with no room or payment authority.
create or replace function public.vibetutor_online_booking(p_action text,p_id uuid default null,p_payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $booking$
declare actor uuid:=auth.uid(); b vibe_live.online_private_bookings%rowtype;
 title_value text; start_value timestamptz; end_value timestamptz; new_status text; lock_id uuid;
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then
  raise exception 'online_booking_not_authorized' using errcode='42501';
 end if;
 if p_action='mine' then
  return coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'title',q.title,'starts_at',q.starts_at,'ends_at',q.ends_at,
   'status',q.status,'role',case when q.expert_id=actor then 'host' else 'requester' end,
   'proposal_version',q.proposal_version,
   'can_accept',q.status='requested' and q.proposed_by<>actor and q.starts_at>now(),
   'can_decline',q.status='requested' and q.proposed_by<>actor and q.starts_at>now(),
   'can_cancel',q.status in ('requested','accepted'),
   'can_reschedule',q.status in ('requested','accepted') and q.starts_at>now(),
   'expert_name',coalesce(t.display_name,'VibeTutor')) order by q.starts_at)
  from (select * from vibe_live.online_private_bookings where (expert_id=actor or requester_id=actor) and ends_at>now()-interval '7 days' order by starts_at limit 100) q
  left join public.vibetutor_online_public_tutors t on t.profile_id=q.expert_id),'[]'::jsonb);
 end if;
 if p_action='request' then
  if p_id is null or p_id=actor or not exists(select 1 from public.vibetutor_online_public_tutors where profile_id=p_id)
   or not private.vibechat_direct_allowed(actor,p_id) then
   raise exception 'online_booking_not_authorized' using errcode='42501';
  end if;
  title_value:=btrim(coalesce(p_payload->>'title',''));
  if coalesce(p_payload->>'starts_at','') !~ 'T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(p_payload->>'ends_at','') !~ 'T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'online_booking_invalid_details' using errcode='22023'; end if;
  start_value:=(p_payload->>'starts_at')::timestamptz;
  end_value:=(p_payload->>'ends_at')::timestamptz;
  if char_length(title_value) not between 1 and 120 or start_value is null or end_value is null or start_value<=now()
   or start_value>now()+interval '90 days' or end_value<=start_value or end_value>start_value+interval '2 hours' then
   raise exception 'online_booking_invalid_details' using errcode='22023';
  end if;
  -- Same lock namespace as public scheduling, always acquired in UUID order.
  for lock_id in select x from unnest(array[actor,p_id]) x order by x loop
   perform pg_advisory_xact_lock(hashtextextended('online-class-event:'||lock_id::text,0));
  end loop;
  select * into b from vibe_live.online_private_bookings where expert_id=p_id and requester_id=actor and title=title_value and starts_at=start_value and ends_at=end_value and status in ('requested','accepted');
  if found then return jsonb_build_object('id',b.id,'status',b.status,'proposal_version',b.proposal_version); end if;
  if (select count(*) from vibe_live.online_private_bookings where requester_id=actor and status in ('requested','accepted') and ends_at>now())>=20
   or (select count(*) from vibe_live.online_private_bookings where expert_id=p_id and status='requested' and ends_at>now())>=50 then
   raise exception 'online_booking_limit' using errcode='22023';
  end if;
  insert into vibe_live.online_private_bookings(expert_id,requester_id,title,starts_at,ends_at,proposed_by)
  values(p_id,actor,title_value,start_value,end_value,actor) returning * into b;
  return jsonb_build_object('id',b.id,'status',b.status,'proposal_version',b.proposal_version);
 end if;
 select * into b from vibe_live.online_private_bookings where id=p_id and (expert_id=actor or requester_id=actor) for update;
 if not found then raise exception 'online_booking_not_authorized' using errcode='42501'; end if;
 if p_action in ('accept','decline','reschedule') and (b.proposal_version>1 or p_action='reschedule' or p_payload ? 'proposal_version') and coalesce(p_payload->>'proposal_version','')<>b.proposal_version::text then
  raise exception 'online_booking_stale_proposal' using errcode='22023';
 end if;
 if p_action='reschedule' then
  if b.status not in ('requested','accepted') or b.starts_at<=now()
   or not exists(select 1 from public.vibetutor_online_public_tutors where profile_id=b.expert_id)
   or not private.vibechat_direct_allowed(b.requester_id,b.expert_id) then raise exception 'online_booking_not_authorized' using errcode='42501'; end if;
  if coalesce(p_payload->>'starts_at','') !~ 'T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$' or coalesce(p_payload->>'ends_at','') !~ 'T[0-9]{2}:[0-9]{2}.*(Z|[+-][0-9]{2}:[0-9]{2})$' then raise exception 'online_booking_invalid_details' using errcode='22023'; end if;
  start_value:=(p_payload->>'starts_at')::timestamptz; end_value:=(p_payload->>'ends_at')::timestamptz;
  if start_value is null or end_value is null or start_value<=now() or start_value>now()+interval '90 days' or end_value<=start_value or end_value>start_value+interval '2 hours' then raise exception 'online_booking_invalid_details' using errcode='22023'; end if;
  for lock_id in select x from unnest(array[b.expert_id,b.requester_id]) x order by x loop
   perform pg_advisory_xact_lock(hashtextextended('online-class-event:'||lock_id::text,0));
  end loop;
  if exists(select 1 from vibe_live.online_private_bookings q where q.id<>b.id and q.status='accepted' and (q.expert_id in (b.expert_id,b.requester_id) or q.requester_id in (b.expert_id,b.requester_id)) and q.starts_at<end_value and q.ends_at>start_value) or exists(select 1 from vibe_live.online_class_events e where e.host_id in (b.expert_id,b.requester_id) and e.cancelled_at is null and e.starts_at<end_value and e.ends_at>start_value) then raise exception 'online_booking_conflict' using errcode='23505'; end if;
  update vibe_live.online_private_bookings set starts_at=start_value,ends_at=end_value,status='requested',proposed_by=actor,proposal_version=proposal_version+1,updated_at=now() where id=b.id returning * into b;
  return jsonb_build_object('id',b.id,'status',b.status,'proposal_version',b.proposal_version);
 end if;
 if p_action='accept' then
  if actor=b.proposed_by or b.status<>'requested' or b.starts_at<=now()
   or not exists(select 1 from public.vibetutor_online_public_tutors where profile_id=b.expert_id)
   or not private.vibechat_direct_allowed(b.requester_id,b.expert_id) then raise exception 'online_booking_not_authorized' using errcode='42501'; end if;
  for lock_id in select x from unnest(array[b.expert_id,b.requester_id]) x order by x loop
   perform pg_advisory_xact_lock(hashtextextended('online-class-event:'||lock_id::text,0));
  end loop;
  if exists(select 1 from vibe_live.online_private_bookings q where q.id<>b.id and q.status='accepted'
   and (q.expert_id in (b.expert_id,b.requester_id) or q.requester_id in (b.expert_id,b.requester_id))
   and q.starts_at<b.ends_at and q.ends_at>b.starts_at)
   or exists(select 1 from vibe_live.online_class_events e where e.host_id in (b.expert_id,b.requester_id)
    and e.cancelled_at is null and e.starts_at<b.ends_at and e.ends_at>b.starts_at) then
   raise exception 'online_booking_conflict' using errcode='23505';
  end if;
  new_status:='accepted';
 elsif p_action='decline' and actor<>b.proposed_by and b.status='requested' and b.starts_at>now() then new_status:='declined';
 elsif p_action='cancel' and b.status in ('requested','accepted') then new_status:='cancelled';
 else raise exception 'online_booking_not_authorized' using errcode='42501';
 end if;
 update vibe_live.online_private_bookings set status=new_status,updated_at=now() where id=b.id;
 return jsonb_build_object('id',b.id,'status',new_status,'proposal_version',b.proposal_version);
end;
$booking$;
revoke all on function public.vibetutor_online_booking(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.vibetutor_online_booking(text,uuid,jsonb) to authenticated;
commit;
