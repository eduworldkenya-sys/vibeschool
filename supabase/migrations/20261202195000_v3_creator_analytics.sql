begin;
-- Preserve the zero-argument RPC and its existing consumers. This overload
-- projects existing owner-scoped records; it never ingests or fabricates events.
create function public.v3_get_my_creator_metrics(p_from date, p_to date, p_grain text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_days integer;
  v_previous date;
  v_result jsonb;
begin
  if v_owner is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if p_from is null or p_to is null or p_grain is null
    or p_grain not in ('day','week','month') or p_to <= p_from
    or p_to - p_from > 366 or p_to > (now() at time zone 'UTC')::date + 1
    then raise exception 'Invalid analytics range' using errcode = '22023'; end if;
  v_days := p_to - p_from;
  v_previous := p_from - v_days;
  with owned_publications as materialized (
    select id, published_at from public.vibe_publications
    where author_id = v_owner and status = 'published'
      and tags && array['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video']
  ), owned_minis as materialized (
    select id, published_at from public.mini_lessons
    where creator_id = v_owner and status = 'approved' and published_at is not null
  ), events as (
    select 'publication_views'::text metric, v.viewed_at at time zone 'UTC' occurred
      from public.vibe_publication_views v join owned_publications p on p.id=v.publication_id
      where v.viewer_id is not null and v.viewed_at >= v_previous::timestamp at time zone 'UTC'
        and v.viewed_at < p_to::timestamp at time zone 'UTC'
    union all
    select 'retained_publication_saves', w.created_at at time zone 'UTC'
      from public.vibe_workspace_items w join owned_publications p on p.id=w.publication_id
      where w.item_type='publication_save' and w.created_at >= v_previous::timestamp at time zone 'UTC'
        and w.created_at < p_to::timestamp at time zone 'UTC'
    union all
    select 'retained_new_followers', f.created_at at time zone 'UTC'
      from public.global_profile_follows f where f.followed_id=v_owner
        and f.created_at >= v_previous::timestamp at time zone 'UTC'
        and f.created_at < p_to::timestamp at time zone 'UTC'
    union all
    select case when i.kind='like' then 'retained_mini_likes' else 'retained_mini_saves' end,
      i.created_at at time zone 'UTC'
      from public.mini_interactions i join owned_minis m on m.id=i.mini_id
      where i.kind in ('like','save') and i.created_at >= v_previous::timestamp at time zone 'UTC'
        and i.created_at < p_to::timestamp at time zone 'UTC'
    union all
    select 'publications_published', published_at at time zone 'UTC' from owned_publications
      where published_at >= v_previous::timestamp at time zone 'UTC' and published_at < p_to::timestamp at time zone 'UTC'
    union all
    select 'minis_published', published_at at time zone 'UTC' from owned_minis
      where published_at >= v_previous::timestamp at time zone 'UTC' and published_at < p_to::timestamp at time zone 'UTC'
  ), metrics(metric) as (values ('publication_views'),('retained_publication_saves'),
    ('retained_new_followers'),('retained_mini_likes'),('retained_mini_saves'),
    ('publications_published'),('minis_published')
  ), counts as (
    select metric, count(*) filter (where occurred >= p_from::timestamp) current_count,
      count(*) filter (where occurred < p_from::timestamp) previous_count
    from events group by metric
  ), trend as (
    select metric, date_trunc(p_grain, occurred)::date bucket, count(*) n
    from events where occurred >= p_from::timestamp group by 1,2
  ), buckets as (
    select t::date bucket from generate_series(date_trunc(p_grain,p_from::timestamp),
      date_trunc(p_grain,(p_to-1)::timestamp),
      case p_grain when 'day' then interval '1 day' when 'week' then interval '1 week' else interval '1 month' end) t
  )
  select jsonb_build_object(
    'range',jsonb_build_object('from',p_from,'to_exclusive',p_to,'previous_from',v_previous,'previous_to_exclusive',p_from,'timezone','UTC','grain',p_grain),
    'current', (select jsonb_object_agg(m.metric,coalesce(c.current_count,0)) from metrics m left join counts c using(metric)),
    'previous', (select jsonb_object_agg(m.metric,coalesce(c.previous_count,0)) from metrics m left join counts c using(metric)),
    'series', (select jsonb_agg(jsonb_build_object('bucket',b.bucket,'metrics',
      (select jsonb_object_agg(m.metric,coalesce(t.n,0)) from metrics m left join trend t on t.metric=m.metric and t.bucket=b.bucket)) order by b.bucket) from buckets b),
    'snapshot',jsonb_build_object('published_minis',(select count(*) from owned_minis),
      'published_publications',(select count(*) from owned_publications),
      'followers',(select count(*) from public.global_profile_follows where followed_id=v_owner),
      'published_teaching_opportunities',(select count(*) from public.vibezone_opportunities where owner_id=v_owner and status='published')),
    'unavailable',jsonb_build_array('unique_viewers','impressions','save_conversion_rate','net_follower_growth',
      'mini_views','reading_duration','reading_completion','podcast_plays','podcast_listening_duration',
      'classroom_duration','attendance','participation','resource_downloads','profile_views','appointments','community_contributions')
  ) into v_result;
  return v_result;
end
$$;
revoke all on function public.v3_get_my_creator_metrics(date,date,text) from public, anon, service_role;
grant execute on function public.v3_get_my_creator_metrics(date,date,text) to authenticated;
comment on function public.v3_get_my_creator_metrics(date,date,text) is
  'Authenticated author-only date projection of canonical retained interactions and recorded views; UTC half-open range, equal prior interval, no audience identity or inferred conversion.';
commit;
