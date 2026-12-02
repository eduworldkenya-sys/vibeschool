-- Candidate: private appointment agreement, with no room or payment authority.
begin;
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
