-- Personal V3 reading history reuses the canonical reader session ledger.
-- The caller identity is always auth.uid(); no client-supplied user ID is accepted.
create or replace function public.get_v3_personal_reading_history(limit_input integer default 50)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, auth
as $function$
declare
  v_viewer uuid := auth.uid();
  v_limit integer := greatest(1, least(100, coalesce(limit_input, 50)));
  v_result jsonb;
begin
  if v_viewer is null then
    return jsonb_build_object('ok', false, 'reason', 'auth_required');
  end if;

  with owned as (
    select r.id, r.publication_id, r.chapter_id, r.started_at, r.last_active_at,
      r.ended_at, r.active_seconds, r.max_progress_percent, r.completed_at,
      r.end_reason, p.title as publication_title, p.cover_url,
      ch.title as chapter_title, ch.number as chapter_number
    from public.vibe_reading_sessions r
    join public.vibe_publications p on p.id = r.publication_id
    join public.vibe_chapters ch on ch.id = r.chapter_id and ch.publication_id = r.publication_id
    where r.viewer_id = v_viewer
  ), recent as (
    select * from owned order by last_active_at desc, id desc limit v_limit
  ), totals as (
    select count(*) filter (where last_active_at >= now() - interval '30 days')::integer as sessions_30d,
      coalesce(sum(active_seconds) filter (where last_active_at >= now() - interval '30 days'), 0)::bigint as active_seconds_30d,
      count(distinct publication_id) filter (where last_active_at >= now() - interval '30 days')::integer as publications_30d,
      count(*) filter (where completed_at is not null and last_active_at >= now() - interval '30 days')::integer as completed_30d
    from owned
  ), last_visit as (
    select * from owned order by last_active_at desc, id desc limit 1
  )
  select jsonb_build_object(
    'ok', true,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'publication_id', publication_id, 'chapter_id', chapter_id,
      'publication_title', publication_title, 'cover_url', cover_url,
      'chapter_title', chapter_title, 'chapter_number', chapter_number,
      'started_at', started_at, 'last_active_at', last_active_at, 'ended_at', ended_at,
      'active_seconds', active_seconds, 'progress_percent', max_progress_percent,
      'completed', completed_at is not null, 'end_reason', end_reason
    ) order by last_active_at desc, id desc) from recent), '[]'::jsonb),
    'stats', (select jsonb_build_object(
      'sessions_30d', sessions_30d, 'active_seconds_30d', active_seconds_30d,
      'publications_30d', publications_30d, 'completed_30d', completed_30d
    ) from totals),
    'last_visited', (select jsonb_build_object(
      'publication_id', publication_id, 'chapter_id', chapter_id,
      'publication_title', publication_title, 'chapter_title', chapter_title,
      'last_active_at', last_active_at, 'progress_percent', max_progress_percent
    ) from last_visit)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_v3_personal_reading_history(integer) from public, anon;
grant execute on function public.get_v3_personal_reading_history(integer) to authenticated;
comment on function public.get_v3_personal_reading_history(integer) is
  'Owner-scoped V3 reading history and exact 30-day activity stats from the canonical vibe_reading_sessions ledger.';
