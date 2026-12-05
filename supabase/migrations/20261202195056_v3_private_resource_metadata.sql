BEGIN;
-- File aliases contain metadata only. The immutable object in the existing private
-- Studio bucket remains the binary authority. Archive is deliberately non-destructive.
-- access: owner-only vibe_live.resource_file_entries
-- authorization-test: vibe_live.resource_file_entries; scripts/test-v3-private-resource-metadata.mjs
CREATE TABLE vibe_live.resource_file_entries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 object_id uuid NOT NULL REFERENCES storage.objects(id) ON DELETE RESTRICT,
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 original_name text CHECK (original_name IS NULL OR (length(original_name) BETWEEN 1 AND 255 AND original_name !~ '[[:cntrl:]/]' AND strpos(original_name,chr(92))=0)),
 display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 255 AND display_name !~ '[[:cntrl:]/]' AND strpos(display_name,chr(92))=0),
 folder text NOT NULL DEFAULT '' CHECK (length(folder)<=120 AND folder !~ '[[:cntrl:]/]' AND strpos(folder,chr(92))=0),
 operation_id uuid,
 archived_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX resource_file_entries_operation_idx ON vibe_live.resource_file_entries(owner_id,operation_id) WHERE operation_id IS NOT NULL;
CREATE INDEX resource_file_entries_owner_object_idx ON vibe_live.resource_file_entries(owner_id,object_id);
ALTER TABLE vibe_live.resource_file_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vibe_live.resource_file_entries FROM PUBLIC,anon,authenticated;
-- The private function is the sole metadata writer. Every operation derives the
-- owner from auth.uid(), rechecks host eligibility and pins actual storage identity.
CREATE FUNCTION vibe_live.resource_library_command(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $resource$
DECLARE
 actor uuid:=auth.uid(); obj storage.objects%rowtype; entry vibe_live.resource_file_entries%rowtype;
 ref_id uuid; alias_id uuid; target_hash text; target_mime text; ext text;
 label text; folder_name text; search_text text; page_offset integer; mime_filter text;
 folder_filter text; show_archived boolean; result jsonb; usage_bytes bigint;
BEGIN
 IF actor IS NULL OR NOT coalesce(vibe_live.studio_file_owner(),false) THEN
  RAISE EXCEPTION 'Resource library unavailable' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid resource request' USING ERRCODE='22023'; END IF;
 IF p_action='list' THEN
  search_text:=coalesce(p_payload->>'search','');
  folder_filter:=p_payload->>'folder';
  mime_filter:=p_payload->>'mime';
  show_archived:=coalesce(p_payload->>'archived','false')='true';
  IF coalesce(p_payload->>'offset','0') !~ '^[0-9]{1,7}$' OR length(search_text)>128 OR search_text ~ '[[:cntrl:]]' OR length(coalesce(folder_filter,''))>120 THEN
   RAISE EXCEPTION 'Invalid resource query' USING ERRCODE='22023';
  END IF;
  page_offset:=coalesce(p_payload->>'offset','0')::integer;
  IF page_offset>1000000 THEN RAISE EXCEPTION 'Invalid resource query' USING ERRCODE='22023'; END IF;
  WITH owned AS (
   SELECT o.id,split_part(o.name,'/',2) AS filename,o.created_at,o.updated_at,
      o.metadata->>'mimetype' AS mime,
      CASE WHEN o.metadata->>'size' ~ '^[0-9]{1,8}$' THEN (o.metadata->>'size')::bigint END AS bytes
   FROM storage.objects o
   WHERE o.bucket_id='vibe-live-studio-private' AND split_part(o.name,'/',1)=actor::text
      AND o.name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp)$'
  ), valid AS (
   SELECT * FROM owned WHERE bytes BETWEEN 1 AND 8388608 AND mime=CASE split_part(filename,'.',2)
     WHEN 'pdf' THEN 'application/pdf' WHEN 'jpg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' END
  ), rows AS (
   SELECT coalesce(e.id,v.id) AS id,split_part(v.filename,'.',1) AS hash,v.mime,
    coalesce(e.display_name,v.filename) AS filename,e.original_name,coalesce(e.folder,'') AS folder,v.bytes,
    coalesce(e.created_at,v.created_at) AS created_at,coalesce(e.updated_at,v.updated_at) AS updated_at,e.archived_at
   FROM valid v LEFT JOIN vibe_live.resource_file_entries e ON e.object_id=v.id AND e.owner_id=actor
   WHERE (e.archived_at IS NOT NULL)=show_archived
  ), page AS (
   SELECT * FROM rows WHERE (mime_filter IS NULL OR mime=mime_filter)
    AND (folder_filter IS NULL OR folder=folder_filter)
    AND (search_text='' OR strpos(lower(filename),lower(search_text))>0 OR strpos(lower(coalesce(original_name,'')),lower(search_text))>0
       OR strpos(lower(hash),lower(search_text))>0 OR strpos(lower(mime),lower(search_text))>0)
    ORDER BY updated_at DESC NULLS LAST,id OFFSET page_offset LIMIT 51
  )
  SELECT jsonb_build_object('ok',true,'items',coalesce((SELECT jsonb_agg(jsonb_build_object(
     'id',id,'hash',hash,'mime',mime,'filename',filename,'originalFilename',original_name,'folder',folder,
     'byteSize',bytes,'createdAt',created_at,'updatedAt',updated_at,'archivedAt',archived_at)
     ORDER BY updated_at DESC NULLS LAST,id) FROM (SELECT * FROM page ORDER BY updated_at DESC NULLS LAST,id LIMIT 50) p),'[]'::jsonb),
     'nextOffset',CASE WHEN (SELECT count(*) FROM page)>50 THEN page_offset+50 ELSE NULL END,
     'usageBytes',coalesce((SELECT sum(bytes) FROM valid),0)) INTO result;
  RETURN result;
 END IF;
 -- Lock aliases for this owner, including idempotent registration and duplicates.
 PERFORM pg_advisory_xact_lock(hashtextextended('viberesource-library:'||actor::text,0));
 IF p_action='register' THEN
  IF p_payload->>'expectedOwner' IS DISTINCT FROM actor::text THEN RAISE EXCEPTION 'Account changed' USING ERRCODE='42501'; END IF;
  target_hash:=p_payload->>'hash'; target_mime:=p_payload->>'mime';
  ext:=CASE target_mime WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' END;
  IF target_hash IS NULL OR target_hash !~ '^[0-9a-f]{64}$' OR ext IS NULL THEN RAISE EXCEPTION 'Invalid resource reference' USING ERRCODE='22023'; END IF;
  SELECT * INTO obj FROM storage.objects WHERE bucket_id='vibe-live-studio-private' AND name=actor::text||'/'||target_hash||'.'||ext FOR KEY SHARE;
 ELSE
  IF coalesce(p_payload->>'id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RAISE EXCEPTION 'Invalid resource ID' USING ERRCODE='22023'; END IF;
  ref_id:=(p_payload->>'id')::uuid;
  SELECT * INTO entry FROM vibe_live.resource_file_entries WHERE id=ref_id AND owner_id=actor;
  SELECT * INTO obj FROM storage.objects WHERE id=coalesce(entry.object_id,ref_id) AND bucket_id='vibe-live-studio-private' AND split_part(name,'/',1)=actor::text FOR KEY SHARE;
 END IF;
 IF obj.id IS NULL OR obj.name !~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp)$' OR
    coalesce(obj.metadata->>'size','') !~ '^[0-9]{1,8}$' THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='42501'; END IF;
 IF (obj.metadata->>'size')::bigint NOT BETWEEN 1 AND 8388608 OR obj.metadata->>'mimetype' IS DISTINCT FROM
   (CASE split_part(obj.name,'.',2) WHEN 'pdf' THEN 'application/pdf' WHEN 'jpg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' END) THEN
   RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='42501';
 END IF;
 label:=CASE WHEN p_action='register' THEN coalesce(p_payload->>'name','') ELSE btrim(coalesce(p_payload->>'name','')) END;
 folder_name:=btrim(coalesce(p_payload->>'folder',''));
 IF p_action IN ('register','rename','duplicate') AND (length(label) NOT BETWEEN 1 AND 255 OR btrim(label)='' OR label ~ '[[:cntrl:]/]' OR strpos(label,chr(92))>0 OR label IN ('.','..')) THEN
   RAISE EXCEPTION 'Invalid resource name' USING ERRCODE='22023';
 END IF;
 IF p_action='organize' AND (length(folder_name)>120 OR folder_name ~ '[[:cntrl:]/]' OR strpos(folder_name,chr(92))>0 OR folder_name IN ('.','..')) THEN
   RAISE EXCEPTION 'Invalid resource folder' USING ERRCODE='22023';
 END IF;
 IF p_action='register' THEN
  INSERT INTO vibe_live.resource_file_entries(id,object_id,owner_id,original_name,display_name)
  VALUES(obj.id,obj.id,actor,label,label) ON CONFLICT(id) DO UPDATE
    SET original_name=coalesce(vibe_live.resource_file_entries.original_name,excluded.original_name),archived_at=NULL,updated_at=now()
    WHERE vibe_live.resource_file_entries.owner_id=actor AND vibe_live.resource_file_entries.object_id=obj.id
  RETURNING * INTO entry;
 ELSE
  IF p_action NOT IN ('rename','organize','duplicate','archive','restore') THEN RAISE EXCEPTION 'Invalid resource action' USING ERRCODE='22023'; END IF;
  IF entry.id IS NULL THEN
   INSERT INTO vibe_live.resource_file_entries(id,object_id,owner_id,display_name) VALUES(obj.id,obj.id,actor,split_part(obj.name,'/',2)) RETURNING * INTO entry;
  END IF;
  IF entry.archived_at IS NOT NULL AND p_action NOT IN ('archive','restore') THEN RAISE EXCEPTION 'Resource is archived' USING ERRCODE='22023'; END IF;
  IF p_action='duplicate' THEN
   IF coalesce(p_payload->>'operationId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RAISE EXCEPTION 'Invalid operation ID' USING ERRCODE='22023'; END IF;
   alias_id:=(p_payload->>'operationId')::uuid;
   INSERT INTO vibe_live.resource_file_entries(object_id,owner_id,original_name,display_name,folder,operation_id)
    VALUES(obj.id,actor,entry.original_name,label,entry.folder,alias_id) ON CONFLICT(owner_id,operation_id) WHERE operation_id IS NOT NULL DO NOTHING;
   SELECT * INTO entry FROM vibe_live.resource_file_entries WHERE operation_id=alias_id AND owner_id=actor AND object_id=obj.id;
  ELSE
   UPDATE vibe_live.resource_file_entries SET
    display_name=CASE WHEN p_action='rename' THEN label ELSE display_name END,
    folder=CASE WHEN p_action='organize' THEN folder_name ELSE folder END,
    archived_at=CASE WHEN p_action='archive' THEN coalesce(archived_at,now()) WHEN p_action='restore' THEN NULL ELSE archived_at END,
    updated_at=now() WHERE id=entry.id AND owner_id=actor RETURNING * INTO entry;
  END IF;
 END IF;
 IF entry.id IS NULL THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('ok',true,'id',entry.id,'hash',split_part(split_part(obj.name,'/',2),'.',1),'mime',obj.metadata->>'mimetype','filename',entry.display_name,'originalFilename',entry.original_name,'folder',entry.folder,'archivedAt',entry.archived_at);
END;
$resource$;
REVOKE ALL ON FUNCTION vibe_live.resource_library_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION vibe_live.resource_library_command(text,jsonb) TO authenticated;
CREATE FUNCTION public.viberesource_library_command(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT vibe_live.resource_library_command(p_action,p_payload);
$wrapper$;
REVOKE ALL ON FUNCTION public.viberesource_library_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.viberesource_library_command(text,jsonb) TO authenticated;
-- No authenticated direct physical deletion of immutable files, even legacy files
-- not yet indexed by the library. Archive preserves all historical references.
CREATE POLICY viberesource_immutable_file_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING (bucket_id <> 'vibe-live-studio-private');
COMMIT;
