-- TEST CANDIDATE ONLY. Not a deployed migration. Transfer under a narrow
-- migration lease after review and rebase against the current canonical function.
-- Both public entry points call one private contact-opening implementation.
begin;
create or replace function private.vibechat_open_contact(p_handle text,p_global_only boolean)
returns uuid language plpgsql volatile security definer set search_path='' as $open$
declare v_user uuid:=auth.uid(); v_target uuid; v_thread uuid; v_request uuid; v_legacy text;
  q text:=regexp_replace(lower(trim(coalesce(p_handle,''))),'^@','');
begin
  if v_user is null then raise exception 'Sign in required' using errcode='28000'; end if;
  if p_global_only and not private.vibechat_adult_discovery(v_user) then raise exception 'Adult account eligibility required' using errcode='42501'; end if;
  if q !~ '^[a-z0-9][a-z0-9._]{2,30}$' then raise exception 'Contact unavailable' using errcode='42501'; end if;
  select p.id,p.vc_id into v_target,v_legacy from public.profiles p
    left join public.vs_identities i on i.auth_user_id=p.id and i.kind='person'
    left join public.global_public_profiles g on g.profile_id=p.id and g.is_public
    where p.id<>v_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false)
      and (not p_global_only or private.vibechat_adult_discovery(p.id))
      and (lower(p.vc_id)='@'||q or lower(g.username)=q or (lower(i.username)=q and private.vibechat_direct_allowed(v_user,p.id)))
    order by (lower(p.vc_id)='@'||q) desc nulls last limit 1;
  if v_target is null or private.vibechat_pair_blocked(v_user,v_target) then
    raise exception 'Contact unavailable' using errcode='42501'; end if;
  -- Serialize on pair to prevent duplicate conversations.
  perform pg_advisory_xact_lock(hashtextextended(least(v_user,v_target)::text||':'||greatest(v_user,v_target)::text,0));
  select t.id into v_thread from public.vc_threads t
    where t.type='direct' and private.vc_user_is_thread_participant(t.id)
      and (not p_global_only or (t.school_id is null and t.student_id is null and t.context_tag='general'))
      and private.vibechat_room_peer('vc',t.id)=v_target
    order by t.created_at desc limit 1;
  if v_thread is not null then return v_thread; end if;
  if exists(select 1 from public.vibechat_contact_requests r where r.status='declined'
      and least(r.requester_id,r.recipient_id)=least(v_user,v_target)
      and greatest(r.requester_id,r.recipient_id)=greatest(v_user,v_target)) then
    raise exception 'Contact unavailable' using errcode='42501'; end if;
  if private.vibechat_direct_allowed(v_user,v_target) then
    -- Opening a new opted-in adult chat is rate-limited; no student room is created.
    perform pg_advisory_xact_lock(hashtextextended('vibechat-open:'||v_user::text,0));
    if (select count(*) from public.vc_threads t where t.created_by=v_user and t.type='direct' and t.created_at>now()-interval '1 day')>=20 then
      raise exception 'New chat limit reached' using errcode='42501'; end if;
    insert into public.vc_threads(school_id,type,created_by,context_tag,subject)
      values(null,'direct',v_user,'general','VibeChat') returning id into v_thread;
    insert into public.vc_participants(thread_id,profile_id,school_id)
      values(v_thread,v_user,null),(v_thread,v_target,null);
    -- Reuse canonical request record so Contacts shows this connection.
    insert into public.vibechat_contact_requests(requester_id,recipient_id,status,thread_id,responded_at)
      values(v_user,v_target,'accepted',v_thread,now())
      on conflict do nothing;
    -- A pending legacy request may belong to a school workflow; leave it untouched.
    if not p_global_only then
    update public.vibechat_contact_requests r set status='accepted',thread_id=v_thread,responded_at=now()
      where r.status='pending' and least(r.requester_id,r.recipient_id)=least(v_user,v_target)
      and greatest(r.requester_id,r.recipient_id)=greatest(v_user,v_target);
    end if;
    return v_thread;
  end if;
  if p_global_only then raise exception 'Global contact unavailable' using errcode='42501'; end if;
  if v_legacy is null or not private.vibechat_contact_allowed(v_user,v_target)
      or exists(select 1 from public.profiles p where p.id=v_user and p.date_of_birth>current_date-interval '18 years')
      or exists(select 1 from public.students s where s.profile_id=v_user and s.deleted_at is null)
      or not exists(select 1 from public.profiles p where p.id=v_user and p.account_status::text='active' and not coalesce(p.is_anonymized,false))
      or exists(select 1 from public.profiles p where p.id=v_target and p.date_of_birth>current_date-interval '18 years')
      or exists(select 1 from public.students s where s.profile_id=v_target and s.deleted_at is null) then
    raise exception 'Contact unavailable' using errcode='42501'; end if;
  v_request:=public.vibechat_request_contact(v_legacy);
  select r.thread_id into v_thread from public.vibechat_contact_requests r where r.id=v_request and r.status='accepted' and private.vc_user_is_thread_participant(r.thread_id);
  return v_thread;
end;
$open$;

revoke all on function private.vibechat_open_contact(text,boolean) from public,anon,authenticated;
create or replace function public.vibechat_open_or_request_contact(p_handle text)
returns uuid language sql volatile security definer set search_path='' as $legacy$
 select private.vibechat_open_contact(p_handle,false);
$legacy$;
revoke all on function public.vibechat_open_or_request_contact(text) from public,anon,authenticated;
grant execute on function public.vibechat_open_or_request_contact(text) to authenticated;
create or replace function public.vibechat_open_global_contact(p_handle text)
returns uuid language sql volatile security definer set search_path='' as $global$
 select private.vibechat_open_contact(p_handle,true);
$global$;
revoke all on function public.vibechat_open_global_contact(text) from public,anon,authenticated;
grant execute on function public.vibechat_open_global_contact(text) to authenticated;
commit;
