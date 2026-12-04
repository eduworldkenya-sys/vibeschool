-- #2348: optional non-sensitive learning topics. Keep them outside profiles:
-- institutional school administrators have profile-read access.
begin;
alter table private.v3_onboarding_receipts
  add column interests text[] not null default '{}'::text[],
  add constraint v3_interests_allowed check (
    cardinality(interests) <= 8 and array_position(interests, null) is null
    and interests <@ array['education','business','technology','science','finance','creative_arts','music','lifestyle']::text[]
  );

create function public.v3_set_my_interests(p_interests text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare caller uuid:=private.v3_onboarding_caller(); state jsonb;
begin
 state:=public.v3_onboarding_state();
 if state->>'complete' is distinct from 'true' or state->>'blocked'='true' then
   raise exception 'Complete onboarding first' using errcode='42501';
 end if;
 if p_interests is null or cardinality(p_interests)>8 or array_position(p_interests,null) is not null
    or not (p_interests <@ array['education','business','technology','science','finance','creative_arts','music','lifestyle']::text[])
    or cardinality(p_interests)<>(select count(distinct topic) from unnest(p_interests) as t(topic)) then
   raise exception 'Invalid interests' using errcode='22023';
 end if;
 insert into private.v3_onboarding_receipts(user_id,interests) values(caller,p_interests)
 on conflict(user_id) do update set interests=excluded.interests;
 return jsonb_build_object('ok',true);
end;$$;
revoke all on function public.v3_set_my_interests(text[]) from public,anon,authenticated;
grant execute on function public.v3_set_my_interests(text[]) to authenticated;

create function public.v3_my_interests() returns text[]
language plpgsql security definer set search_path='' as $$
declare caller uuid:=private.v3_onboarding_caller(); state jsonb; topics text[];
begin
 state:=public.v3_onboarding_state();
 if state->>'complete' is distinct from 'true' or state->>'blocked'='true' then
   raise exception 'Complete onboarding first' using errcode='42501';
 end if;
 select interests into topics from private.v3_onboarding_receipts where user_id=caller;
 return coalesce(topics,'{}'::text[]);
end;$$;
revoke all on function public.v3_my_interests() from public,anon,authenticated;
grant execute on function public.v3_my_interests() to authenticated;

-- The existing onboarding authority remains unchanged. Optional interests
-- are committed in the same transaction, or the entire submission rolls back.
create function public.v3_complete_onboarding_with_interests(p_display_name text,p_username text,p_birth_date date,p_versions jsonb,p_interests text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; saved jsonb;
begin
 result:=public.v3_complete_onboarding(p_display_name,p_username,p_birth_date,p_versions);
 if result->>'ok'='true' and p_interests is not null then
   saved:=public.v3_set_my_interests(p_interests);
   if saved->>'ok' is distinct from 'true' then raise exception 'Interests unavailable' using errcode='55000'; end if;
 end if;
 return result;
end;$$;
revoke all on function public.v3_complete_onboarding_with_interests(text,text,date,jsonb,text[]) from public,anon,authenticated;
grant execute on function public.v3_complete_onboarding_with_interests(text,text,date,jsonb,text[]) to authenticated;
commit;
