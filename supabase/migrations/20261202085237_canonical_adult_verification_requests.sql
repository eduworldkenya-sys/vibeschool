-- Requests are workflow state only. mini_creator_clearances remains the sole proof authority.
-- access: service-only public.adult_verification_requests
-- authorization-test: public.adult_verification_requests scripts/test-adult-verification.mjs
create table public.adult_verification_requests (
 profile_id uuid primary key references public.profiles(id) on delete cascade,
 status text not null check(status in ('pending','rejected','approved','withdrawn','revoked')),
 requested_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references public.profiles(id) on delete set null,
 decision_reason text check(decision_reason in ('insufficient_evidence','identity_mismatch','underage','withdrawn','verification_invalid','safety_concern','other')),
 check ((status='pending' and decided_at is null and decided_by is null and decision_reason is null) or (status<>'pending' and decided_at is not null))
);
alter table public.adult_verification_requests enable row level security;
revoke all on public.adult_verification_requests from public,anon,authenticated,service_role;
create index adult_verification_queue_idx on public.adult_verification_requests(status,requested_at,profile_id);

-- Own account only. No identity documents, date of birth or evidence references in requests/status.
create function public.adult_verification_self(p_action text default 'status',p_attested boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r public.adult_verification_requests%rowtype; verified boolean; revoked boolean;
begin
 if not coalesce(private.vibezone_v3_account_active(u),false) then
  raise exception 'Active canonical V3 account required' using errcode='42501';
 end if;
 if p_action is null or p_action not in ('status','request','withdraw') then raise exception 'Invalid action' using errcode='22023';end if;
 if p_action<>'status' then perform 1 from public.profiles where id=u for update;end if;
 select * into r from public.adult_verification_requests where profile_id=u;
 verified:=coalesce(public.mini_verified_adult(u),false);
 select exists(select 1 from public.mini_creator_clearances c where c.profile_id=u and c.revoked_at is not null) into revoked;
 if p_action='request' then
  if p_attested is distinct from true then raise exception 'Adult verification request confirmation required' using errcode='22023';end if;
  if not verified and r.status is distinct from 'pending' then
   if r.status in ('rejected','revoked','withdrawn') and r.decided_at>now()-interval '24 hours' then raise exception 'Request again after 24 hours' using errcode='22023';end if;
   insert into public.adult_verification_requests(profile_id,status,requested_at) values(u,'pending',now())
   on conflict(profile_id) do update set status='pending',requested_at=now(),decided_at=null,decided_by=null,decision_reason=null
   returning * into r;
  end if;
 elsif p_action='withdraw' and r.status='pending' then
  update public.adult_verification_requests set status='withdrawn',decided_at=now(),decision_reason='withdrawn' where profile_id=u returning * into r;
 end if;
 return jsonb_build_object('status',case when verified then 'verified' when r.status='pending' then 'pending' when revoked then 'revoked' when r.status in ('rejected','withdrawn','revoked') then r.status else 'unverified' end,
  'verified',verified,'requestedAt',r.requested_at,'decidedAt',r.decided_at,
  'reason',case when not verified and r.status in ('rejected','revoked','withdrawn') then r.decision_reason else null end);
end $$;
revoke all on function public.adult_verification_self(text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.adult_verification_self(text,boolean) to authenticated;

-- Same authority as the canonical clearance function, including suspension and expiry.
create function private.adult_verification_reviewer(p_actor uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_actor is not null and coalesce(public.mini_active_account(p_actor),false)
 and exists(select 1 from public.hq_human_members m where m.profile_id=p_actor and m.status='active'
  and m.revoked_at is null and m.suspended_at is null
  and (m.access_expires_at is null or m.access_expires_at>now())
  and (m.role='founder' or 'content.approve'=any(m.permissions)));
$$;
revoke all on function private.adult_verification_reviewer(uuid) from public,anon,authenticated,service_role;

-- Bounded reviewer projection; no birthdates, evidence references or document contents.
create function public.adult_verification_queue(p_actor uuid,p_status text default 'pending',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.adult_verification_reviewer(p_actor) then raise exception 'Reviewer authority required' using errcode='42501';end if;
 if p_status is null or p_status not in ('pending','verified','rejected','revoked','withdrawn') or p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'Invalid queue filter' using errcode='22023';end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q."requestedAt" desc nulls last,q.id) from (
  select p.id,coalesce(p.full_name,'') as name,
   coalesce((select i.username from public.vs_identities i where i.auth_user_id=p.id and i.kind='person' limit 1),'') as username,
   case when public.mini_verified_adult(p.id) then 'verified' when r.status='pending' then 'pending' when c.revoked_at is not null then 'revoked' else r.status end as status,
   r.requested_at as "requestedAt",r.decided_at as "decidedAt",r.decision_reason as reason
  from public.profiles p
  left join public.adult_verification_requests r on r.profile_id=p.id
  left join public.mini_creator_clearances c on c.profile_id=p.id
  where p.id<>p_actor and (case when public.mini_verified_adult(p.id) then 'verified' when r.status='pending' then 'pending' when c.revoked_at is not null then 'revoked' else r.status end)=p_status
  order by r.requested_at desc nulls last,p.id limit 50 offset p_offset
 ) q),'[]'::jsonb);
end $$;
revoke all on function public.adult_verification_queue(uuid,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.adult_verification_queue(uuid,text,integer) to service_role;

-- The authenticated HQ API supplies p_actor from a verified bearer session, never user input.
-- Approval and request-state transition are in the same transaction as the canonical clearance.
create function public.adult_verification_decide(p_actor uuid,p_target uuid,p_action text,p_birthdate date default null,p_reference text default null,p_reason text default null,p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.adult_verification_requests%rowtype; existing boolean; verified boolean;
begin
 if not private.adult_verification_reviewer(p_actor) or p_actor=p_target or p_target is null then raise exception 'Independent reviewer authority required' using errcode='42501';end if;
 if p_confirm is distinct from true or p_action is null or p_action not in ('approve','reject','revoke') then raise exception 'Decision confirmation required' using errcode='22023';end if;
 perform 1 from public.profiles where id=p_target for update;
 if not found then raise exception 'Account unavailable' using errcode='22023';end if;
 select * into r from public.adult_verification_requests where profile_id=p_target for update;
 verified:=coalesce(public.mini_verified_adult(p_target),false);
 if p_action='approve' then
  if r.status is distinct from 'pending' or verified then raise exception 'Pending request required' using errcode='22023';end if;
  -- Reference is an opaque HQ case identifier, not an ID number, URL or identity document.
  if p_birthdate is null or p_birthdate>current_date-interval '18 years' or p_birthdate<current_date-interval '125 years'
    or p_reference is null or p_reference !~ '^HQ-[A-Za-z0-9_-]{12,80}$' or p_reason is not null then raise exception 'Independent adult evidence required' using errcode='22023';end if;
  perform public.mini_record_creator_clearance(p_actor,p_target,p_birthdate,p_reference);
  update public.adult_verification_requests set status='approved',decided_at=now(),decided_by=p_actor,decision_reason=null where profile_id=p_target;
 elsif p_action='reject' then
  if r.status is distinct from 'pending' or verified then raise exception 'Pending request required' using errcode='22023';end if;
  if p_reason is null or p_reason not in ('insufficient_evidence','identity_mismatch','underage','other') or p_birthdate is not null or p_reference is not null then raise exception 'Valid rejection reason required' using errcode='22023';end if;
  update public.adult_verification_requests set status='rejected',decided_at=now(),decided_by=p_actor,decision_reason=p_reason where profile_id=p_target;
  insert into public.hq_human_audit_log(actor_id,target_id,action,before_state,after_state,source,request_id)
  values(p_actor,p_target,'adult_verification.rejected',jsonb_build_object('status','pending'),jsonb_build_object('status','rejected','reason',p_reason),'human',gen_random_uuid());
 else
  if p_reason is null or p_reason not in ('verification_invalid','safety_concern','other') or p_birthdate is not null or p_reference is not null then raise exception 'Valid revocation reason required' using errcode='22023';end if;
  update public.mini_creator_clearances set revoked_at=now() where profile_id=p_target and revoked_at is null;
  if not found then raise exception 'Active clearance required' using errcode='22023';end if;
  update public.adult_verification_requests set status='revoked',decided_at=now(),decided_by=p_actor,decision_reason=p_reason where profile_id=p_target;
  insert into public.hq_human_audit_log(actor_id,target_id,action,before_state,after_state,source,request_id)
  values(p_actor,p_target,'mini.creator.adult_revoked',jsonb_build_object('verified',verified),jsonb_build_object('verified',false,'reason',p_reason),'human',gen_random_uuid());
 end if;
 return jsonb_build_object('verified',coalesce(public.mini_verified_adult(p_target),false),'status',case p_action when 'approve' then 'verified' when 'reject' then 'rejected' else 'revoked' end);
end $$;
revoke all on function public.adult_verification_decide(uuid,uuid,text,date,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.adult_verification_decide(uuid,uuid,text,date,text,text,boolean) to service_role;
