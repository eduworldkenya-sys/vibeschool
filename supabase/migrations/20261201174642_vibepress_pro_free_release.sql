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
-- Continue the canonical unpublish lifecycle, retaining its owner/platform-owner
-- authorization for existing products. Only marker-scoped free Pro publications
-- return to a private draft. The established revision-release guard is restored.
do $unpublish$
declare
 d text:=pg_get_functiondef('public.unpublish_publication(uuid)'::regprocedure);
 format_anchor text:='if v_format not in (''vibetextbook'',''ebook'') then';
 capture_anchor text:='perform public.ce_capture_publication_revision(p_publication_id, ''before_unpublish'');';
 state_anchor text:='set status=''unpublished'', updated_at=v_now';
 return_anchor text:='return query select p_publication_id, ''unpublished''::text;';
begin
 if d is null or position('auth.uid()) is distinct from v_author_id' in d)=0
 or length(d)-length(replace(d,format_anchor,''))<>length(format_anchor)
 or length(d)-length(replace(d,capture_anchor,''))<>length(capture_anchor)
 or length(d)-length(replace(d,state_anchor,''))<>length(state_anchor)
 or length(d)-length(replace(d,return_anchor,''))<>length(return_anchor)
 or position('v_format text;' in d)=0 then
  raise exception 'Canonical unpublish_publication definition changed; reconcile before release';
 end if;
 d:=replace(d,'v_format text;','v_format text; v_pro boolean:=false; v_prior_revision text;');
 d:=replace(d,format_anchor,$scope$v_pro:=exists(select 1 from public.vibe_publications p
  where p.id=p_publication_id and p.status='published' and p.pricing->>'type'='free'
   and not coalesce(p.cbc_aligned,false) and nullif(btrim(coalesce(p.cbc_grade,'')),'') is null
   and nullif(btrim(coalesce(p.cbc_subject,'')),'') is null
   and ((p.format='ebook' and 'vibepro_ebook'=any(p.tags)) or
        (p.format='vibepress' and p.tags && ARRAY['vibepro_guide','vibepro_article','vibepro_video']))
   and (select count(*) from unnest(coalesce(p.tags,ARRAY[]::text[])) tag
        where tag in ('vibepro_ebook','vibepro_guide','vibepro_article','vibepro_video'))=1);
 if v_format not in ('vibetextbook','ebook') and not v_pro then$scope$);
 d:=replace(d,capture_anchor,$guard$if v_pro then
  if auth.uid() is distinct from v_author_id then raise exception 'Only the author can withdraw a Pro publication' using errcode='42501'; end if;
  v_prior_revision:=current_setting('vibepress.revision_release',true);
  perform set_config('vibepress.revision_release','on',true);
 end if;
 $guard$||capture_anchor);
 d:=replace(d,state_anchor,'set status=case when v_pro then ''draft'' else ''unpublished'' end, updated_at=v_now');
 d:=replace(d,return_anchor,'if v_pro then perform set_config(''vibepress.revision_release'',coalesce(v_prior_revision,''''),true); end if; '||return_anchor);
 if position('#variable_conflict' in d)=0 then
  if position(E'\ndeclare\n' in d)=0 then raise exception 'Cannot verify canonical unpublish declaration';end if;
  d:=replace(d,E'\ndeclare\n',E'\n#variable_conflict use_column\ndeclare\n');
 end if;
 execute d;
end;$unpublish$;

-- The existing immutable public Mini snapshots remain immutable for Data API
-- callers. The controlled owner-only private draft RPC may replace their media
-- before the canonical safety scanner evaluates the new exact revision.
create or replace function public.mini_slide_deck_immutable()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.slide_deck is distinct from old.slide_deck and not (
  current_user not in ('anon','authenticated','service_role')
  and old.creator_id=auth.uid() and new.creator_id=old.creator_id
  and old.publication_method is null and new.publication_method is null
  and old.status in ('draft','pending') and new.status in ('draft','pending')
 ) then raise exception 'Mini slide snapshots are immutable' using errcode='42501';end if;
 return new;
end;$$;

create function public.mini_update_pro_draft(p_id uuid,p_revision timestamptz,p_content jsonb,p_submit boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();v_changed uuid;v_cover text;v_audio text;v_deck jsonb;
begin
 if v_owner is null or not public.mini_creator_can_submit(v_owner) then raise exception 'Creator access denied' using errcode='42501';end if;
 if p_revision is null or p_submit is null or jsonb_typeof(p_content) is distinct from 'object' or octet_length(p_content::text)>70000
 or exists(select 1 from jsonb_object_keys(p_content) k where k not in ('title','body','subject','tags','quiz_question','quiz_options','quiz_correct','quiz_explanation','cover_path','slide_deck','audio_path')) then raise exception 'Invalid draft' using errcode='22023';end if;
 v_cover:=p_content->>'cover_path';v_audio:=p_content->>'audio_path';v_deck:=nullif(p_content->'slide_deck','null'::jsonb);
 if (v_cover is null)=(v_deck is null)
 or (v_cover is not null and split_part(v_cover,'/',1)<>v_owner::text)
 or (v_audio is not null and split_part(v_audio,'/',1)<>v_owner::text) then raise exception 'Invalid private media' using errcode='22023';end if;
 update public.mini_lessons
 set title=p_content->>'title',body=p_content->>'body',subject=p_content->>'subject',
 tags=array(select jsonb_array_elements_text(p_content->'tags')),
 quiz_question=p_content->>'quiz_question',quiz_options=array(select jsonb_array_elements_text(p_content->'quiz_options')),
 quiz_correct=(p_content->>'quiz_correct')::smallint,quiz_explanation=p_content->>'quiz_explanation',
 cover_path=v_cover,slide_deck=v_deck,audio_path=v_audio,audio_sha256=null,
 status=case when p_submit then 'pending' else 'draft' end,published_at=null,reviewed_at=null,moderation_note=null
 where id=p_id and creator_id=v_owner and publication_method is null and status in ('draft','pending') and updated_at=p_revision
 returning id into v_changed;
 if v_changed is null then raise exception 'Private draft changed or unavailable' using errcode='40001';end if;
 return jsonb_build_object('id',v_changed);
end;$$;
revoke all on function public.mini_update_pro_draft(uuid,timestamptz,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.mini_update_pro_draft(uuid,timestamptz,jsonb,boolean) to authenticated;

create function public.mini_unpublish_pro(p_id uuid,p_revision timestamptz)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();v_changed uuid;
begin
 if v_owner is null or not public.mini_active_account(v_owner) then raise exception 'Creator access denied' using errcode='42501';end if;
 update public.mini_lessons set status='draft',published_at=null,reviewed_at=null,moderation_note=null,audio_sha256=null
 where id=p_id and creator_id=v_owner and publication_method is null and status='approved' and updated_at=p_revision returning id into v_changed;
 return v_changed is not null;
end;$$;
revoke all on function public.mini_unpublish_pro(uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.mini_unpublish_pro(uuid,timestamptz) to authenticated;

-- Desired-state overload of the existing canonical workspace save RPC.
-- The legacy one-argument toggle remains unchanged for existing readers.
create function public.toggle_publication_save(p_publication_id uuid,p_saved boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_viewer uuid:=auth.uid();v_publication public.vibe_publications%rowtype;
begin
 if v_viewer is null or p_saved is null then return jsonb_build_object('ok',false,'reason','auth_required','saved',false);end if;
 select * into v_publication from public.vibe_publications where id=p_publication_id and public.post_secondary_publication_visible(id);
 if not found or v_publication.status<>'published' then return jsonb_build_object('ok',false,'reason','not_entitled','saved',false);end if;
 if p_saved then
  insert into public.vibe_workspace_items(viewer_id,item_type,publication_id,chapter_id,payload)
  values(v_viewer,'publication_save',p_publication_id,null,'{}'::jsonb)
  on conflict(viewer_id,publication_id) where item_type='publication_save' do nothing;
 else
  delete from public.vibe_workspace_items where viewer_id=v_viewer and publication_id=p_publication_id and item_type='publication_save';
 end if;
 return jsonb_build_object('ok',true,'saved',p_saved,'publication_id',p_publication_id);
end;$$;
revoke all on function public.toggle_publication_save(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.toggle_publication_save(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
