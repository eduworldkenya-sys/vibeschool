BEGIN;
-- Account cap is a provisional 64 MiB, not a subscription entitlement.
-- Binary objects remain in the existing private Studio bucket. No public storage.
-- access: owner-only vibe_live.resource_storage_accounts
-- authorization-test: vibe_live.resource_storage_accounts; scripts/test-v3-private-resource-quota.mjs
CREATE TABLE vibe_live.resource_storage_accounts (
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 quota_bytes bigint NOT NULL DEFAULT 67108864 CHECK (quota_bytes BETWEEN 0 AND 1099511627776),
 revision bigint NOT NULL DEFAULT 0
);
ALTER TABLE vibe_live.resource_storage_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vibe_live.resource_storage_accounts FROM PUBLIC,anon,authenticated;
-- access: owner-only vibe_live.resource_upload_reservations
-- authorization-test: vibe_live.resource_upload_reservations; scripts/test-v3-private-resource-quota.mjs
CREATE TABLE vibe_live.resource_upload_reservations (
 owner_id uuid NOT NULL REFERENCES vibe_live.resource_storage_accounts(owner_id) ON DELETE CASCADE,
 object_name text NOT NULL,
 byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 8388608),
 mime text NOT NULL CHECK (mime IN ('application/pdf','image/jpeg','image/png','image/webp')),
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(owner_id,object_name),
 CHECK (split_part(object_name,'/',1)=owner_id::text AND object_name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp)$')
);
ALTER TABLE vibe_live.resource_upload_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vibe_live.resource_upload_reservations FROM PUBLIC,anon,authenticated;
CREATE INDEX resource_upload_expiry_idx ON vibe_live.resource_upload_reservations(expires_at);
-- Serialize all reservations and final inserts for one owner. Count every existing
-- object, even malformed legacy metadata; a missing size is charged at the bucket cap.
CREATE FUNCTION vibe_live.resource_quota_snapshot(p_owner uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path='' AS $quota$
DECLARE cap bigint; used bigint; pending bigint;
BEGIN
 -- Updating the lock row also makes stale repeatable-read transactions fail
 -- with a serialization error rather than admitting a second reservation.
 UPDATE vibe_live.resource_storage_accounts SET revision=revision+1 WHERE owner_id=p_owner RETURNING quota_bytes INTO STRICT cap;
 DELETE FROM vibe_live.resource_upload_reservations WHERE owner_id=p_owner AND expires_at<=clock_timestamp();
 SELECT coalesce(sum(CASE WHEN coalesce(o.metadata->>'size','') ~ '^[0-9]{1,15}$'
   THEN greatest((o.metadata->>'size')::bigint,1) ELSE 8388608 END),0)
 INTO used FROM storage.objects o WHERE o.bucket_id='vibe-live-studio-private' AND split_part(o.name,'/',1)=p_owner::text;
 SELECT coalesce(sum(r.byte_size),0) INTO pending FROM vibe_live.resource_upload_reservations r
 WHERE r.owner_id=p_owner AND r.expires_at>clock_timestamp()
 AND NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='vibe-live-studio-private' AND o.name=r.object_name);
 RETURN jsonb_build_object('quotaBytes',cap,'usedBytes',used,'reservedBytes',pending,'availableBytes',greatest(0,cap-used-pending));
END;
$quota$;
REVOKE ALL ON FUNCTION vibe_live.resource_quota_snapshot(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION vibe_live.resource_quota_command(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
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
 ext:=CASE mime_type WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp' END;
 IF digest IS NULL OR digest !~ '^[0-9a-f]{64}$' OR ext IS NULL THEN RAISE EXCEPTION 'Invalid resource reference' USING ERRCODE='22023'; END IF;
 object_path:=actor::text||'/'||digest||'.'||ext;
 IF p_action='cancel' THEN
   DELETE FROM vibe_live.resource_upload_reservations WHERE owner_id=actor AND object_name=object_path;
   RETURN vibe_live.resource_quota_snapshot(actor)||jsonb_build_object('ok',true);
 END IF;
 IF coalesce(p_payload->>'byteSize','') !~ '^[0-9]{1,8}$' THEN RAISE EXCEPTION 'Invalid upload size' USING ERRCODE='22023'; END IF;
 bytes:=(p_payload->>'byteSize')::bigint;
 IF bytes NOT BETWEEN 1 AND 8388608 THEN RAISE EXCEPTION 'Invalid upload size' USING ERRCODE='22023'; END IF;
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
REVOKE ALL ON FUNCTION vibe_live.resource_quota_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION vibe_live.resource_quota_command(text,jsonb) TO authenticated;
CREATE FUNCTION public.viberesource_quota_command(p_action text,p_payload jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $wrapper$
 SELECT vibe_live.resource_quota_command(p_action,p_payload);
$wrapper$;
REVOKE ALL ON FUNCTION public.viberesource_quota_command(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.viberesource_quota_command(text,jsonb) TO authenticated;
-- Storage performs an authenticated permission probe before transferring bytes.
-- Never permit a direct client upload without an owner-bound unexpired reservation.
CREATE FUNCTION vibe_live.resource_upload_allowed(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $allowed$
 SELECT auth.uid() IS NOT NULL AND coalesce(vibe_live.studio_file_owner(),false) AND EXISTS(
 SELECT 1 FROM vibe_live.resource_upload_reservations r WHERE r.owner_id=auth.uid() AND r.object_name=p_name AND r.expires_at>now());
$allowed$;
REVOKE ALL ON FUNCTION vibe_live.resource_upload_allowed(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION vibe_live.resource_upload_allowed(text) TO authenticated;
CREATE POLICY viberesource_upload_requires_reservation ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
 WITH CHECK (bucket_id<>'vibe-live-studio-private' OR vibe_live.resource_upload_allowed(name));
CREATE POLICY viberesource_immutable_file_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (bucket_id<>'vibe-live-studio-private') WITH CHECK (bucket_id<>'vibe-live-studio-private');
-- The Storage service finalizes uploads using elevated DB access. RLS alone
-- cannot protect that commit. This additive trigger never edits Storage rows or
-- deletes objects; it validates final trusted metadata and consumes reservations.
CREATE FUNCTION vibe_live.resource_storage_commit_guard()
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
 IF NEW.name !~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.(pdf|jpg|png|webp)$' THEN RAISE EXCEPTION 'Invalid resource path' USING ERRCODE='22023'; END IF;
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
REVOKE ALL ON FUNCTION vibe_live.resource_storage_commit_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER viberesource_storage_commit_guard BEFORE INSERT OR UPDATE ON storage.objects
 FOR EACH ROW EXECUTE FUNCTION vibe_live.resource_storage_commit_guard();
COMMIT;
