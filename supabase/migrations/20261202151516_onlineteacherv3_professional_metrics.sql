begin;

-- Extend the existing canonical professional profile row. These fields are
-- self-described profile data and inherit the existing opt-in visibility.
alter table public.global_public_profiles
  add column professional_qualifications text,
  add column professional_subjects text;

alter table public.global_public_profiles
  add constraint global_public_profiles_professional_qualifications_ck
    check (professional_qualifications is null or char_length(professional_qualifications) <= 500),
  add constraint global_public_profiles_professional_subjects_ck
    check (professional_subjects is null or char_length(professional_subjects) <= 300);

alter table public.global_public_profiles
  drop constraint global_public_profiles_professional_contact_ck,
  add constraint global_public_profiles_professional_contact_ck
    check (not professional_public or (
      coalesce(display_name, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_headline, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_qualifications, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_subjects, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_skills, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_location, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_rate, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      coalesce(professional_link, '') !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' and
      concat_ws('', display_name, professional_headline, professional_qualifications, professional_subjects, professional_skills, professional_location, professional_rate, professional_link) !~* '[+]?[[:digit:]][[:digit:][:space:]().-]{7,}[[:digit:]]'
    ));

-- Public profile detail is returned only for an explicitly opted-in active
-- professional. Private profile, school and account identifiers stay hidden.
create function public.global_get_public_professional_details(p_username text)
returns table(qualifications text, subjects text, publications jsonb, is_owner boolean)
language sql stable security definer set search_path = public, auth, pg_temp as $$
  select pp.professional_qualifications, pp.professional_subjects,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', publication.id,
        'kind', case when publication.format = 'ebook' then 'ebook'
          when 'vibepro_guide' = any(publication.tags) then 'guide'
          when 'vibepro_article' = any(publication.tags) then 'article'
          else 'video' end,
        'title', publication.title,
        'description', publication.description,
        'published_at', publication.published_at,
        'href', '/global/read/publication/' || publication.id::text
      ) order by publication.published_at desc, publication.id desc)
      from public.vibe_publications publication
      where publication.author_id = pp.profile_id and publication.status = 'published'
        and publication.format in ('ebook','vibepress')
        and publication.pricing->>'type' = 'free' and not coalesce(publication.cbc_aligned,false)
        and publication.tags && array['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video']
    ), '[]'::jsonb),
    coalesce(auth.uid() = pp.profile_id, false)
  from public.global_public_profiles pp
  join public.vs_identities i on i.auth_user_id = pp.profile_id and i.kind = 'person'
  join public.profiles p on p.id = pp.profile_id
  where lower(i.username) = lower(btrim(p_username))
    and pp.professional_public = true and pp.username = i.username
    and p.account_status = 'active'::public.account_status and p.is_anonymized = false
  limit 1
$$;
revoke all on function public.global_get_public_professional_details(text) from public;
grant execute on function public.global_get_public_professional_details(text) to anon, authenticated;

-- Aggregate only the caller's own VibePress publications. This returns counts
-- and recent publication status without exposing viewer or saver identities.
create function public.v3_get_my_creator_metrics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_views bigint;
  v_saves bigint;
begin
  if v_owner is null then raise exception 'Authentication required' using errcode = '28000'; end if;

  select count(*) into v_views
  from public.vibe_publication_views v
  join public.vibe_publications p on p.id = v.publication_id
  where p.author_id = v_owner and p.status = 'published'
    and v.viewer_id is not null
    and p.tags && array['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video'];

  select count(*) into v_saves
  from public.vibe_workspace_items w
  join public.vibe_publications p on p.id = w.publication_id
  where w.item_type = 'publication_save' and p.author_id = v_owner
    and p.status = 'published'
    and p.tags && array['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video'];

  return jsonb_build_object(
    'published_count', (
      select count(*) from public.vibe_publications p
      where p.author_id = v_owner and p.status = 'published'
        and p.tags && array['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video']
    ),
    'views', v_views,
    'saves', v_saves,
    'followers', (select count(*) from public.global_profile_follows f where f.followed_id = v_owner),
    'save_rate', case when v_views > 0 then round((v_saves::numeric / v_views::numeric) * 100, 2) else null end,
    'recent_activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', recent.id, 'title', recent.title, 'format', recent.format,
        'status', recent.status, 'updated_at', recent.updated_at,
        'views', (select count(*) from public.vibe_publication_views v where v.publication_id = recent.id and v.viewer_id is not null),
        'saves', (select count(*) from public.vibe_workspace_items w
          where w.publication_id = recent.id and w.item_type = 'publication_save')
      ) order by recent.updated_at desc)
      from (
        select p.id, p.title, p.format, p.status, p.updated_at
        from public.vibe_publications p
        where p.author_id = v_owner
          and p.tags && array['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video']
        order by p.updated_at desc, p.id desc limit 10
      ) recent
    ), '[]'::jsonb)
  );
end
$$;
revoke all on function public.v3_get_my_creator_metrics() from public, anon, service_role;
grant execute on function public.v3_get_my_creator_metrics() to authenticated;

comment on function public.v3_get_my_creator_metrics() is
  'Returns aggregate VibePress metrics for the authenticated author only; never exposes viewer or saver identities.';

commit;
