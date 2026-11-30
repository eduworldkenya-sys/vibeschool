-- Candidate: authenticated, consent-aware handoff to canonical VibeChat.
-- Requires the Online listing projection. No new threads or contact requests here.
begin;
create or replace function public.vibetutor_online_contact_handle(p_expert uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare
 caller uuid:=auth.uid();
 candidate text;
 matching_accounts integer;
begin
 if caller is null or p_expert is null or caller=p_expert then return null; end if;
 if not exists(select 1 from public.vibetutor_online_public_tutors where profile_id=p_expert)
    or not private.vibechat_direct_allowed(caller,p_expert) then return null; end if;
 select lower(trim(coalesce(i.username,g.username,regexp_replace(p.vc_id,'^@',''))))
 into candidate
 from public.profiles p
 left join public.vs_identities i on i.auth_user_id=p.id and i.kind='person'
 left join public.global_public_profiles g on g.profile_id=p.id and g.is_public
 where p.id=p_expert and p.account_status::text='active' and not coalesce(p.is_anonymized,false);
 if candidate is null or candidate !~ '^[a-z0-9][a-z0-9._]{2,30}$' then return null; end if;
 -- A legacy handle can take priority over a canonical handle. Do not hand off
 -- ambiguous names even when the current caller could discover both accounts.
 select count(distinct p.id) into matching_accounts
 from public.profiles p
 left join public.vs_identities i on i.auth_user_id=p.id and i.kind='person'
 left join public.global_public_profiles g on g.profile_id=p.id
 where lower(p.vc_id)='@'||candidate or lower(i.username)=candidate or lower(g.username)=candidate;
 if matching_accounts<>1 then return null; end if;
 -- Reuse the real search policy before disclosing anything. The chat engine
 -- will check blocks, consent and identity again when the user starts a chat.
 if not exists(select 1 from public.vibechat_search_handles(candidate) h
               where lower(h.handle)='@'||candidate) then return null; end if;
 return '@'||candidate;
end;
$$;
revoke all on function public.vibetutor_online_contact_handle(uuid) from public,anon,authenticated;
grant execute on function public.vibetutor_online_contact_handle(uuid) to authenticated;
commit;
