-- Candidate: canonical follows and authorized live notices. No parallel social graph.
begin;
create or replace function public.vibetutor_online_social(p_action text,p_expert uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $social$
declare caller uuid:=auth.uid(); rooms jsonb; result jsonb;
begin
 if caller is null or not exists(select 1 from public.profiles p where p.id=caller and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then
  raise exception 'online_social_not_authorized' using errcode='42501';
 end if;
 if p_action='mine' then
  return coalesce((select jsonb_agg(f.followed_id order by f.created_at desc)
   from public.global_profile_follows f join public.vibetutor_online_public_tutors t on t.profile_id=f.followed_id
   where f.follower_id=caller and not private.vibechat_pair_blocked(caller,f.followed_id)),'[]'::jsonb);
 end if;
 if p_action='unfollow' then
  delete from public.global_profile_follows where follower_id=caller and followed_id=p_expert;
  return jsonb_build_object('following',false);
 end if;
 if p_action='follow' then
  if p_expert is null or p_expert=caller
    or not exists(select 1 from public.vibetutor_online_public_tutors t join public.profiles p on p.id=t.profile_id where t.profile_id=p_expert and p.account_status::text='active' and not coalesce(p.is_anonymized,false))
    or private.vibechat_pair_blocked(caller,p_expert) then
   raise exception 'online_social_not_authorized' using errcode='42501';
  end if;
  insert into public.global_profile_follows(follower_id,followed_id) values(caller,p_expert) on conflict do nothing;
  return jsonb_build_object('following',true);
 end if;
 if p_action='notices' then
  -- Use the actual learner list. No following or RSVP can widen admission.
  begin
   rooms:=vibe_live.command('list',null,null,null,jsonb_build_object('host',false));
  exception when insufficient_privilege then return '[]'::jsonb;
  end;
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'title',left(r->>'title',120),'hostName',t.display_name) order by s.created_at desc),'[]'::jsonb)
  into result
  from jsonb_array_elements(rooms) r
  join vibe_live.sessions s on s.id::text=r->>'id'
  join public.vibetutor_online_public_tutors t on t.profile_id=s.teacher_id
  where r->>'mode'='open' and r->>'status'='active' and r->>'own'='false' and r->>'canJoin'='true'
   and coalesce(r->>'waitingStatus','')<>'denied'
   and s.mode='open' and s.status='active' and s.expires_at>now()
   and not private.vibechat_pair_blocked(caller,s.teacher_id)
   and (exists(select 1 from public.global_profile_follows f where f.follower_id=caller and f.followed_id=s.teacher_id)
    or exists(select 1 from vibe_live.online_class_events e join vibe_live.online_class_rsvps a on a.event_id=e.id
     where e.room_id=s.id and e.cancelled_at is null and a.profile_id=caller));
  return result;
 end if;
 raise exception 'online_social_invalid_action' using errcode='22023';
end;
$social$;
revoke all on function public.vibetutor_online_social(text,uuid) from public,anon,authenticated;
grant execute on function public.vibetutor_online_social(text,uuid) to authenticated;
commit;
