-- Prefer the canonical username for standalone persons in authorized classroom
-- waiting/roster responses. Preserve legacy student rows, eligibility, and
-- private view permissions. Existing room authorization remains unchanged.
begin;
create or replace view vibe_live.participant_directory with (security_invoker=true) as
 select s.id,s.profile_id,s.name,s.deleted_at from public.students s
 union all
 select i.id,i.auth_user_id,coalesce(nullif(btrim(i.username),''),nullif(btrim(i.display_name),''),'Viber'),null::timestamptz
 from public.vs_identities i where vibe_live.eligible_person(i.id);
revoke all on vibe_live.participant_directory from public,anon,authenticated;
commit;
