BEGIN;
-- Expand the existing owner-scoped immutable resource authority, not a new bucket.
-- Document attachments retain their 8 MiB limit. Recording objects are capped
-- at 32 MiB and count against the SAME account quota.
-- Check the exact deployed predecessor before replacing function bodies.
DO $preflight$
DECLARE item record;
BEGIN
 FOR item IN SELECT * FROM (VALUES ('resource_library_command','e80dadbfd9922311a309b30ba52ff17e'),('resource_quota_command','2fbb4ead966856585c25a98da1c253f2'),('resource_storage_commit_guard','53d28f7d6011ceef859c627bff1c3d4b'),('resource_quota_snapshot','8df508c8b463336a2987969a47cddb75')) AS expected(name,body_hash)
 LOOP
  IF NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='vibe_live' AND p.proname=item.name AND md5(p.prosrc)=item.body_hash)
  THEN RAISE EXCEPTION 'Private resource predecessor changed: %',item.name; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='vibe-live-studio-private' AND public=false AND file_size_limit=8388608)
 THEN RAISE EXCEPTION 'Private resource bucket predecessor changed'; END IF;
END $preflight$;
ALTER TABLE vibe_live.resource_upload_reservations
 DROP CONSTRAINT resource_upload_reservations_byte_size_check,
 DROP CONSTRAINT resource_upload_reservations_mime_check,
 DROP CONSTRAINT resource_upload_reservations_check;
ALTER TABLE vibe_live.resource_upload_reservations
 ADD CONSTRAINT resource_upload_reservations_byte_size_check CHECK (byte_size BETWEEN 1 AND (CASE WHEN mime IN ('audio/webm','audio/mp4','audio/ogg','video/webm','video/mp4') THEN 33554432 ELSE 8388608 END)),
 ADD CONSTRAINT resource_upload_reservations_mime_check CHECK (mime IN ('application/pdf','image/jpeg','image/png','image/webp','audio/webm','audio/mp4','audio/ogg','video/webm','video/mp4')),
 ADD CONSTRAINT resource_upload_reservations_check CHECK (object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp|weba|m4a|ogg|webm|mp4)$' AND split_part(object_name,'/',1)=owner_id::text
  AND split_part(split_part(object_name,'/',2),'.',2)=CASE mime WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' WHEN 'audio/webm' THEN 'weba' WHEN 'audio/mp4' THEN 'm4a' WHEN 'audio/ogg' THEN 'ogg' WHEN 'video/webm' THEN 'webm' WHEN 'video/mp4' THEN 'mp4' END);
CREATE OR REPLACE FUNCTION vibe_live.resource_quota_snapshot(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $quota$
DECLARE cap bigint; used bigint; pending bigint;
BEGIN
 -- Updating the lock row also makes stale repeatable-read transactions fail
 -- with a serialization error rather than admitting a second reservation.
 UPDATE vibe_live.resource_storage_accounts SET revision=revision+1 WHERE owner_id=p_owner RETURNING quota_bytes INTO STRICT cap;
 DELETE FROM vibe_live.resource_upload_reservations WHERE owner_id=p_owner AND expires_at<=clock_timestamp();
 SELECT coalesce(sum(CASE WHEN coalesce(o.metadata->>'size','') ~ '^[0-9]{1,15}$'
   THEN greatest((o.metadata->>'size')::bigint,1) ELSE 33554432 END),0)
 INTO used FROM storage.objects o WHERE o.bucket_id='vibe-live-studio-private' AND split_part(o.name,'/',1)=p_owner::text;
 SELECT coalesce(sum(r.byte_size),0) INTO pending FROM vibe_live.resource_upload_reservations r
 WHERE r.owner_id=p_owner AND r.expires_at>clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='vibe-live-studio-private' AND o.name=r.object_name);
 RETURN jsonb_build_object('quotaBytes',cap,'usedBytes',used,'reservedBytes',pending,'availableBytes',greatest(0,cap-used-pending));
END;
$quota$;
CREATE OR REPLACE FUNCTION vibe_live.resource_quota_command(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $command$
DECLARE actor uuid:=auth.uid(); digest text; mime_type text; ext text; object_path text; bytes bigint;
 existing storage.objects%rowtype; reservation vibe_live.resource_upload_reservations%rowtype; usage jsonb;
BEGIN
 IF actor IS NULL OR NOT coalesce(vibe_live.studio_file_owner(),false) THEN RAISE EXCEPTION 'Resource storage unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid quota request' USING ERRCODE='22023'; END IF;
 INSERT INTO vibe_live.resource_storage_accounts(owner_id) VALUES(actor) ON CONFLICT DO NOTHING;
 usage:=vibe_live.resource_quota_snapshot(actor);
 IF p_action='status' THEN RETURN usage||jsonb_build_object('ok',true); END IF;
 IF p_action NOT IN ('reserve','cancel') OR p_payload->>'expectedOwner' IS DISTINCT FROM actor::text THEN
   RAISE EXCEPTION 'Invalid quota action or account changed' USING ERRCODE='42501';
 END IF;
 digest:=p_payload->>'hash';mime_type:=p_payload->>'mime';
 ext:=CASE mime_type WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' WHEN 'audio/webm' THEN 'weba' WHEN 'audio/mp4' THEN 'm4a' WHEN 'audio/ogg' THEN 'ogg' WHEN 'video/webm' THEN 'webm' WHEN 'video/mp4' THEN 'mp4' END;
 IF digest IS NULL OR digest !~ '^[0-9a-f]{64}$' OR ext IS NULL THEN RAISE EXCEPTION 'Invalid resource reference' USING ERRCODE='22023'; END IF;
 object_path:=actor::text||'/'||digest||'.'||ext;
 IF p_action='cancel' THEN
   DELETE FROM vibe_live.resource_upload_reservations WHERE owner_id=actor AND object_name=object_path;
   RETURN vibe_live.resource_quota_snapshot(actor)||jsonb_build_object('ok',true);
 END IF;
 IF coalesce(p_payload->>'byteSize','') !~ '^[0-9]{1,8}$' THEN RAISE EXCEPTION 'Invalid upload size' USING ERRCODE='22023'; END IF;
 bytes:=(p_payload->>'byteSize')::bigint;
 IF bytes NOT BETWEEN 1 AND (CASE WHEN mime_type IN ('audio/webm','audio/mp4','audio/ogg','video/webm','video/mp4') THEN 33554432 ELSE 8388608 END) THEN RAISE EXCEPTION 'Invalid upload size' USING ERRCODE='22023'; END IF;
 SELECT * INTO existing FROM storage.objects WHERE bucket_id='vibe-live-studio-private' AND name=object_path;
 IF existing.id IS NOT NULL THEN
   IF existing.metadata->>'size' IS DISTINCT FROM bytes::text OR existing.metadata->>'mimetype' IS DISTINCT FROM mime_type THEN
      RAISE EXCEPTION 'Existing resource differs' USING ERRCODE='22023';
   END IF;
   RETURN usage||jsonb_build_object('ok',true,'alreadyStored',true);
 END IF;
 SELECT * INTO reservation FROM vibe_live.resource_upload_reservations WHERE owner_id=actor AND object_name=object_path;
 IF reservation.object_name IS NOT NULL THEN
   IF reservation.byte_size<>bytes OR reservation.mime<>mime_type THEN RAISE EXCEPTION 'Existing upload reservation differs' USING ERRCODE='22023'; END IF;
   RETURN usage||jsonb_build_object('ok',true,'alreadyStored',false,'expiresAt',reservation.expires_at);
 END IF;
 IF bytes>(usage->>'availableBytes')::bigint THEN RAISE EXCEPTION 'Account storage quota exceeded' USING ERRCODE='P0001'; END IF;
 INSERT INTO vibe_live.resource_upload_reservations(owner_id,object_name,byte_size,mime,expires_at)
 VALUES(actor,object_path,bytes,mime_type,clock_timestamp()+interval '15 minutes') RETURNING * INTO reservation;
 RETURN vibe_live.resource_quota_snapshot(actor)||jsonb_build_object('ok',true,'alreadyStored',false,'expiresAt',reservation.expires_at);
END;
$command$;
CREATE OR REPLACE FUNCTION vibe_live.resource_storage_commit_guard()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $guard$
DECLARE actor uuid; r vibe_live.resource_upload_reservations%rowtype; usage jsonb; actual bigint;
BEGIN
 IF TG_OP='UPDATE' THEN
   IF OLD.bucket_id='vibe-live-studio-private' OR NEW.bucket_id='vibe-live-studio-private' THEN
     IF NEW.bucket_id IS DISTINCT FROM OLD.bucket_id OR NEW.name IS DISTINCT FROM OLD.name OR NEW.id IS DISTINCT FROM OLD.id
       OR NEW.metadata IS DISTINCT FROM OLD.metadata OR (to_jsonb(NEW)->>'version') IS DISTINCT FROM (to_jsonb(OLD)->>'version')
       OR (to_jsonb(NEW)->>'owner') IS DISTINCT FROM (to_jsonb(OLD)->>'owner')
       OR (to_jsonb(NEW)->>'owner_id') IS DISTINCT FROM (to_jsonb(OLD)->>'owner_id') THEN
       RAISE EXCEPTION 'Immutable resource cannot be overwritten' USING ERRCODE='42501';
     END IF;
   END IF;
   RETURN NEW;
 END IF;
 IF NEW.bucket_id<>'vibe-live-studio-private' THEN RETURN NEW; END IF;
 IF NEW.name !~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp|weba|m4a|ogg|webm|mp4)$' THEN RAISE EXCEPTION 'Invalid resource path' USING ERRCODE='22023'; END IF;
 actor:=split_part(NEW.name,'/',1)::uuid;
 -- Storage's authenticated rollback-only probe may lack final size. Final
 -- elevated commit must always contain actual metadata. Probe never consumes.
 IF current_setting('role',true)='authenticated' AND NEW.metadata->>'size' IS NULL THEN
   IF actor IS DISTINCT FROM auth.uid() OR NOT vibe_live.resource_upload_allowed(NEW.name) THEN
     RAISE EXCEPTION 'Upload reservation required' USING ERRCODE='42501';
   END IF;
   RETURN NEW;
 END IF;
 IF coalesce(NEW.metadata->>'size','') !~ '^[0-9]{1,8}$' THEN RAISE EXCEPTION 'Missing final resource size' USING ERRCODE='22023'; END IF;
 actual:=(NEW.metadata->>'size')::bigint;
 -- Same account lock as reservations, held until object insertion commits.
 PERFORM 1 FROM vibe_live.resource_storage_accounts WHERE owner_id=actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Upload reservation required' USING ERRCODE='42501'; END IF;
 usage:=vibe_live.resource_quota_snapshot(actor);
 SELECT * INTO r FROM vibe_live.resource_upload_reservations WHERE owner_id=actor AND object_name=NEW.name FOR UPDATE;
 IF r.object_name IS NULL OR r.expires_at<=clock_timestamp() OR actual<>r.byte_size OR NEW.metadata->>'mimetype' IS DISTINCT FROM r.mime THEN
   RAISE EXCEPTION 'Upload reservation expired or metadata differs' USING ERRCODE='42501';
 END IF;
 -- BEFORE INSERT: storage usage excludes this object, pending includes it.
 IF (usage->>'usedBytes')::bigint+(usage->>'reservedBytes')::bigint>(usage->>'quotaBytes')::bigint THEN
   RAISE EXCEPTION 'Account storage quota exceeded' USING ERRCODE='P0001';
 END IF;
 DELETE FROM vibe_live.resource_upload_reservations WHERE owner_id=actor AND object_name=NEW.name;
 RETURN NEW;
END;
$guard$;
CREATE OR REPLACE FUNCTION vibe_live.resource_library_command(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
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
      AND o.name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp|weba|m4a|ogg|webm|mp4)$'
  ), valid AS (
   SELECT * FROM owned WHERE bytes BETWEEN 1 AND (CASE WHEN mime IN ('audio/webm','audio/mp4','audio/ogg','video/webm','video/mp4') THEN 33554432 ELSE 8388608 END) AND mime=CASE split_part(filename,'.',2)
     WHEN 'pdf' THEN 'application/pdf' WHEN 'jpg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'weba' THEN 'audio/webm' WHEN 'm4a' THEN 'audio/mp4' WHEN 'ogg' THEN 'audio/ogg' WHEN 'webm' THEN 'video/webm' WHEN 'mp4' THEN 'video/mp4' END
  ), rows AS (
   SELECT coalesce(e.id,v.id) AS id,split_part(v.filename,'.',1) AS hash,v.mime,
    coalesce(e.display_name,v.filename) AS filename,e.original_name,coalesce(e.folder,'') AS folder,v.bytes,
    coalesce(e.created_at,v.created_at) AS created_at,coalesce(e.updated_at,v.updated_at) AS updated_at,e.archived_at
   FROM valid v LEFT JOIN vibe_live.resource_file_entries e ON e.object_id=v.id AND e.owner_id=actor
   WHERE (e.archived_at IS NOT NULL)=show_archived
  ), page AS (
   SELECT * FROM rows WHERE (mime_filter IS NULL OR mime=mime_filter)
    AND (coalesce(p_payload->>'includeRecordings','false')='true' OR mime IN ('application/pdf','image/jpeg','image/png','image/webp'))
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
  ext:=CASE target_mime WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' WHEN 'audio/webm' THEN 'weba' WHEN 'audio/mp4' THEN 'm4a' WHEN 'audio/ogg' THEN 'ogg' WHEN 'video/webm' THEN 'webm' WHEN 'video/mp4' THEN 'mp4' END;
  IF target_hash IS NULL OR target_hash !~ '^[0-9a-f]{64}$' OR ext IS NULL THEN RAISE EXCEPTION 'Invalid resource reference' USING ERRCODE='22023'; END IF;
  SELECT * INTO obj FROM storage.objects WHERE bucket_id='vibe-live-studio-private' AND name=actor::text||'/'||target_hash||'.'||ext FOR KEY SHARE;
 ELSE
  IF coalesce(p_payload->>'id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN RAISE EXCEPTION 'Invalid resource ID' USING ERRCODE='22023'; END IF;
  ref_id:=(p_payload->>'id')::uuid;
  SELECT * INTO entry FROM vibe_live.resource_file_entries WHERE id=ref_id AND owner_id=actor;
  SELECT * INTO obj FROM storage.objects WHERE id=coalesce(entry.object_id,ref_id) AND bucket_id='vibe-live-studio-private' AND split_part(name,'/',1)=actor::text FOR KEY SHARE;
 END IF;
 IF obj.id IS NULL OR obj.name !~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp|weba|m4a|ogg|webm|mp4)$' OR
    coalesce(obj.metadata->>'size','') !~ '^[0-9]{1,8}$' THEN RAISE EXCEPTION 'Resource unavailable' USING ERRCODE='42501'; END IF;
 IF (obj.metadata->>'size')::bigint NOT BETWEEN 1 AND (CASE WHEN obj.metadata->>'mimetype' IN ('audio/webm','audio/mp4','audio/ogg','video/webm','video/mp4') THEN 33554432 ELSE 8388608 END) OR obj.metadata->>'mimetype' IS DISTINCT FROM
   (CASE split_part(obj.name,'.',2) WHEN 'pdf' THEN 'application/pdf' WHEN 'jpg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp' WHEN 'weba' THEN 'audio/webm' WHEN 'm4a' THEN 'audio/mp4' WHEN 'ogg' THEN 'audio/ogg' WHEN 'webm' THEN 'video/webm' WHEN 'mp4' THEN 'video/mp4' END) THEN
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
ALTER POLICY live_studio_owner_upload ON storage.objects WITH CHECK (
 bucket_id='vibe-live-studio-private' AND split_part(name,'/',1)=(SELECT auth.uid())::text
 AND name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp|weba|m4a|ogg|webm|mp4)$' AND (SELECT vibe_live.studio_file_owner()));
UPDATE storage.buckets SET file_size_limit=33554432,allowed_mime_types=ARRAY['application/pdf','image/jpeg','image/png','image/webp','audio/webm','audio/mp4','audio/ogg','video/webm','video/mp4']::text[]
 WHERE id='vibe-live-studio-private' AND public=false;
COMMIT;
