-- V3 free general VibePress publications use the existing reviewed release.
-- No new publication table, approval authority, storage or payment path.
-- authorization-test: public.vibe_publications, public.vibe_chapters; scripts/test-v3-publishing-db.mjs
begin;

-- Validate the V3 marker and keep direct Data API writes from releasing or
-- modifying live Pro content. Other existing publication formats are untouched.
create function public.vibepro_publication_guard()
returns trigger language plpgsql security invoker set search_path='' as $guard$
declare marker_count integer:=0; old_pro boolean:=false; new_pro boolean:=false;
begin
 if tg_op<>'INSERT' then old_pro:=coalesce(old.tags,ARRAY[]::text[]) && ARRAY['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video'];end if;
 if tg_op<>'DELETE' then
  select count(*) into marker_count from unnest(coalesce(new.tags,ARRAY[]::text[])) tag where tag in ('vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video');
  new_pro:=marker_count>0;
  if new_pro and (marker_count<>1 or new.pricing->>'type' is distinct from 'free'
     or coalesce(new.cbc_aligned,false) or nullif(btrim(coalesce(new.cbc_grade,'')),'') is not null
     or nullif(btrim(coalesce(new.cbc_subject,'')),'') is not null
     or (new.format='ebook') is distinct from ('vibepro_ebook'=any(new.tags))
     or new.format not in ('ebook','vibepress')) then
    raise exception 'Invalid free general publication scope' using errcode='22023';
  end if;
 end if;
 if current_user in ('anon','authenticated','service_role') then
  if (old_pro and tg_op<>'INSERT' and old.status='published') or (new_pro and tg_op<>'DELETE' and new.status='published') then
   raise exception 'Use the canonical reviewed publication release or revision' using errcode='42501';
  end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end;$guard$;
revoke all on function public.vibepro_publication_guard() from public,anon,authenticated,service_role;
create trigger vibepro_publication_guard before insert or update or delete on public.vibe_publications
 for each row execute function public.vibepro_publication_guard();

create function public.vibepro_live_chapter_guard()
returns trigger language plpgsql security invoker set search_path='' as $guard$
declare old_parent uuid; new_parent uuid;
begin
 if current_user in ('anon','authenticated','service_role') then
  if tg_op<>'INSERT' then old_parent:=old.publication_id;end if;
  if tg_op<>'DELETE' then new_parent:=new.publication_id;end if;
  if exists(select 1 from public.vibe_publications p where p.id in(old_parent,new_parent)
     and p.status='published' and coalesce(p.tags,ARRAY[]::text[]) && ARRAY['vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video']) then
   raise exception 'Live Pro chapters require a governed revision' using errcode='42501';
  end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end;$guard$;
revoke all on function public.vibepro_live_chapter_guard() from public,anon,authenticated,service_role;
create trigger vibepro_live_chapter_guard before insert or update or delete on public.vibe_chapters
 for each row execute function public.vibepro_live_chapter_guard();

-- The canonical reviewed lifecycle differs slightly in the deployed database
-- (existing platform-owner authorization) and the reconstruction migration.
-- Extend only the exact verified format and update-order anchors, retaining the
-- deployed authorization, policy, fingerprint, approval, checks and capture.
-- Unexpected definitions abort instead of replacing a divergent authority.
do $patch$
declare
 d text:=pg_get_functiondef('public.publish_publication(uuid)'::regprocedure);
 format_anchor text:='if v_format not in(''vibetextbook'',''ebook'') then';
 parent_anchor text:='update public.vibe_publications set status=''published'',published_at=coalesce(published_at,v_now),updated_at=v_now where id=p_publication_id;';
 capture_anchor text:='perform public.ce_capture_publication_revision(p_publication_id,''publish'');';
begin
 if d is null or position('publication_release_approval_required' in d)=0
 or position('publication_release_approval_stale' in d)=0 or position('publication_release_checks_not_green' in d)=0
 or position('hq_require_policy_enabled' in d)=0 or position('auth.uid() is distinct from v_author_id' in d)=0
 or length(d)-length(replace(d,format_anchor,''))<>length(format_anchor)
 or length(d)-length(replace(d,parent_anchor,''))<>length(parent_anchor)
 or length(d)-length(replace(d,capture_anchor,''))<>length(capture_anchor) then
  raise exception 'Canonical publish_publication definition changed; reconcile before release';
 end if;
 d:=replace(d,format_anchor,$format$if v_format not in('vibetextbook','ebook') and not (
  v_format='vibepress' and exists(select 1 from public.vibe_publications p
    where p.id=p_publication_id and p.pricing->>'type'='free'
      and not coalesce(p.cbc_aligned,false)
      and nullif(btrim(coalesce(p.cbc_grade,'')),'') is null
      and nullif(btrim(coalesce(p.cbc_subject,'')),'') is null
      and p.tags && ARRAY['vibepro_guide','vibepro_article','vibepro_video']
      and (select count(*) from unnest(coalesce(p.tags,ARRAY[]::text[])) tag
        where tag in ('vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video'))=1)
 ) then$format$);
 -- Press live-immutability triggers require chapters/blocks to be released
 -- while their parent is still private. All other formats keep original order.
 d:=replace(d,parent_anchor,'if v_format<>''vibepress'' then '||parent_anchor||' end if;');
 d:=replace(d,capture_anchor,'if v_format=''vibepress'' then '||parent_anchor||' end if; '||capture_anchor);
 -- The deployed variant already has this directive. Resolve the reconstructed
 -- RETURNS TABLE output-name collision without changing any permission branch.
 if position('#variable_conflict' in d)=0 then
  if position(E'\ndeclare\n' in d)=0 then raise exception 'Cannot verify canonical function declaration';end if;
  d:=replace(d,E'\ndeclare\n',E'\n#variable_conflict use_column\ndeclare\n');
 end if;
 execute d;
end;$patch$;

-- The legacy general reader already reads canonical chapter JSON. Allow only
-- published chapters of free, general Pro VibePress items, not draft content,
-- paid content, school textbooks, or post-secondary-muted material.
create policy vibepro_free_press_chapter_read on public.vibe_chapters for select to anon,authenticated
 using(status='published' and exists(
  select 1 from public.vibe_publications p where p.id=vibe_chapters.publication_id
    and p.format='vibepress' and p.status='published' and p.pricing->>'type'='free'
    and not coalesce(p.cbc_aligned,false)
    and nullif(btrim(coalesce(p.cbc_grade,'')),'') is null
    and nullif(btrim(coalesce(p.cbc_subject,'')),'') is null
    and p.tags && ARRAY['vibepro_guide','vibepro_article','vibepro_video']
    and (select count(*) from unnest(coalesce(p.tags,ARRAY[]::text[])) tag
      where tag in ('vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video'))=1
 ));
notify pgrst,'reload schema';
commit;
