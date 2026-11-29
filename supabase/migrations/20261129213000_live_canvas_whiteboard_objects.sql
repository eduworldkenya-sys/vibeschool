-- Accept the same formatted text and adjustable instruments already rendered by Whiteboard.
CREATE OR REPLACE FUNCTION vibe_live.valid_object_board(p_body text,p_allow_images boolean) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $validator$
DECLARE d jsonb; o jsonb; text_style jsonb; run jsonb; previous_end integer; k text; v jsonb; seen text[]:=ARRAY[]::text[]; object_id text;
BEGIN
 IF p_body IS NULL OR char_length(p_body)>3500 OR left(p_body,8)<>'VBOARD1:' THEN RETURN false; END IF;
 d:=substr(p_body,9)::jsonb;
 IF jsonb_typeof(d) IS DISTINCT FROM 'object'
  OR coalesce(d->>'background','') NOT IN ('plain','grid','ruled')
  OR jsonb_typeof(d->'page') IS DISTINCT FROM 'number' OR coalesce(d->>'page','') !~ '^[0-9]{1,2}$'
  OR jsonb_typeof(d->'total') IS DISTINCT FROM 'number' OR coalesce(d->>'total','') !~ '^[0-9]{1,2}$'
  OR jsonb_typeof(d->'objects') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF (d->>'page')::integer NOT BETWEEN 1 AND 30 OR (d->>'total')::integer NOT BETWEEN (d->>'page')::integer AND 30 OR jsonb_array_length(d->'objects')>40
 OR EXISTS(SELECT 1 FROM jsonb_object_keys(d) AS keys(key) WHERE key NOT IN ('background','page','total','objects')) THEN RETURN false; END IF;
 FOR o IN SELECT value FROM jsonb_array_elements(d->'objects') LOOP
  IF jsonb_typeof(o) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(o) AS keys(key) WHERE key NOT IN ('id','kind','x','y','w','h','angle','color','stroke','locked','groupId','points','text','diagram','demo','textStyle','textRuns','image')) THEN RETURN false; END IF;
  object_id:=o->>'id';
  IF jsonb_typeof(o->'id') IS DISTINCT FROM 'string' OR coalesce(object_id,'') !~ '^[-a-zA-Z0-9]{1,40}$' OR object_id=ANY(seen)
   OR coalesce(o->>'kind','') NOT IN ('pen','highlighter','line','rectangle','triangle','ellipse','arrow','text','diagram','image')
   OR coalesce(o->>'color','') NOT IN ('#182b3a','#1865c0','#bf3038','#167d58','#a06a05','#7e41b6')
   OR (o?'locked' AND jsonb_typeof(o->'locked') IS DISTINCT FROM 'boolean') THEN RETURN false; END IF;
  IF o->>'kind'='image' THEN
   IF p_allow_images IS DISTINCT FROM true OR jsonb_typeof(o->'image') IS DISTINCT FROM 'object' THEN RETURN false; END IF;
   IF EXISTS(SELECT 1 FROM jsonb_object_keys(o->'image') k(key) WHERE key NOT IN ('roomId','fileId','fit'))
    OR coalesce(o->'image'->>'roomId','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    OR coalesce(o->'image'->>'fileId','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    OR coalesce(o->'image'->>'fit','') NOT IN ('contain','cover') THEN RETURN false; END IF;
  ELSIF o?'image' THEN RETURN false; END IF;
  IF o?'groupId' AND (jsonb_typeof(o->'groupId') IS DISTINCT FROM 'string' OR (o->>'groupId') !~ '^[-a-zA-Z0-9]{1,40}$') THEN RETURN false; END IF;
  seen:=array_append(seen,object_id);
  FOREACH k IN ARRAY ARRAY['x','y','w','h','angle','stroke'] LOOP
   IF jsonb_typeof(o->k) IS DISTINCT FROM 'number' OR coalesce(o->>k,'') !~ '^-?[0-9]{1,4}$' THEN RETURN false; END IF;
  END LOOP;
  IF (o->>'x')::integer NOT BETWEEN -320 AND 640 OR (o->>'y')::integer NOT BETWEEN -220 AND 440
   OR (o->>'w')::integer NOT BETWEEN 1 AND 640 OR (o->>'h')::integer NOT BETWEEN 1 AND 440
   OR (o->>'angle')::integer NOT BETWEEN 0 AND 359 OR (o->>'stroke')::integer NOT BETWEEN 1 AND 12 THEN RETURN false; END IF;
  IF o->>'kind' IN ('pen','highlighter','line','arrow') THEN
   IF jsonb_typeof(o->'points') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
   IF jsonb_array_length(o->'points') NOT BETWEEN 2 AND 480 OR jsonb_array_length(o->'points')%2<>0 THEN RETURN false; END IF;
   FOR v IN SELECT value FROM jsonb_array_elements(o->'points') LOOP
    IF jsonb_typeof(v) IS DISTINCT FROM 'number' OR v::text !~ '^[0-9]{1,4}$' OR (v::text)::integer NOT BETWEEN 0 AND 1000 THEN RETURN false; END IF;
   END LOOP;
  ELSIF o?'points' THEN RETURN false; END IF;
  IF o->>'kind'='text' THEN
   IF jsonb_typeof(o->'text') IS DISTINCT FROM 'string' OR char_length(btrim(coalesce(o->>'text',''))) NOT BETWEEN 1 AND 180 OR char_length(o->>'text')>180 THEN RETURN false; END IF;
  ELSIF o?'text' THEN RETURN false; END IF;
  IF o?'textRuns' THEN
   IF o->>'kind'<>'text' OR jsonb_typeof(o->'textRuns') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
   IF jsonb_array_length(o->'textRuns') NOT BETWEEN 1 AND 180 THEN RETURN false; END IF;
   previous_end:=0;
   FOR run IN SELECT value FROM jsonb_array_elements(o->'textRuns') LOOP
    IF jsonb_typeof(run) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
    IF jsonb_array_length(run)<>3 THEN RETURN false; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(run) entry(value)
     WHERE jsonb_typeof(value) IS DISTINCT FROM 'number' OR value::text !~ '^[0-9]{1,3}$') THEN RETURN false; END IF;
    IF (run->>0)::integer<previous_end OR (run->>1)::integer<=(run->>0)::integer
     OR (run->>1)::integer>char_length(o->>'text') OR (run->>2)::integer NOT BETWEEN 0 AND 7 THEN RETURN false; END IF;
    previous_end:=(run->>1)::integer;
   END LOOP;
  END IF;
   IF o?'textStyle' THEN
    text_style:=o->'textStyle';
    IF o->>'kind' IS DISTINCT FROM 'text' OR jsonb_typeof(text_style) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF EXISTS(SELECT 1 FROM jsonb_object_keys(text_style) k(key) WHERE k.key NOT IN ('bold','italic','underline','size','font','align','list'))
      OR EXISTS(SELECT 1 FROM jsonb_each(text_style) AS entry(key,value)
        WHERE key IN ('bold','italic','underline') AND jsonb_typeof(value) IS DISTINCT FROM 'boolean')
      OR (text_style?'size' AND (jsonb_typeof(text_style->'size') IS DISTINCT FROM 'number'
        OR (text_style->>'size') !~ '^[0-9]+$' OR (text_style->>'size')::numeric NOT BETWEEN 10 AND 40))
      OR (text_style?'font' AND COALESCE(text_style->>'font','') NOT IN ('sans-serif','serif','monospace'))
      OR (text_style?'align' AND COALESCE(text_style->>'align','') NOT IN ('left','center','right'))
      OR (text_style?'list' AND COALESCE(text_style->>'list','') NOT IN ('none','bullet','number'))
      THEN RETURN false; END IF;
   END IF;
  IF o?'demo' THEN
   IF o->>'kind'<>'diagram' OR o?'diagram' OR NOT vibe_live.valid_slide_demo(o->'demo') THEN RETURN false; END IF;
  ELSIF o->>'kind'='diagram' THEN
   IF coalesce(o->>'diagram','') NOT IN ('fraction-circle','fraction-bars','number-line','ruler','protractor','coordinate-grid','counters','base-ten','clock','money','solids','handwriting','music') THEN RETURN false; END IF;
  ELSIF o?'diagram' THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END;
$validator$;
REVOKE ALL ON FUNCTION vibe_live.valid_object_board(text,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION vibe_live.valid_object_board(p_body text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT vibe_live.valid_object_board(p_body,false);
$$;
REVOKE ALL ON FUNCTION vibe_live.valid_object_board(text) FROM PUBLIC,anon,authenticated,service_role;


CREATE FUNCTION vibe_live.board_photos_allowed(body text,room_id uuid,require_shared boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE image jsonb; asset_session uuid; asset_mime text; asset_shared timestamptz; asset_uploader uuid;
BEGIN
 IF left(body,8) IS DISTINCT FROM 'VBOARD1:' THEN RETURN true; END IF;
 IF NOT vibe_live.valid_object_board(body,true) THEN RETURN false; END IF;
 FOR image IN SELECT obj->'image' FROM jsonb_array_elements((substr(body,9)::jsonb)->'objects') obj WHERE obj->>'kind'='image' LOOP
  IF (image->>'roomId')::uuid<>room_id THEN RETURN false; END IF;
  SELECT a.session_id,a.mime_type,a.shared_at,a.uploader_id
   INTO asset_session,asset_mime,asset_shared,asset_uploader
   FROM public.live_classroom_assets a WHERE a.id=(image->>'fileId')::uuid;
  IF NOT FOUND THEN
   -- A draft can retain a placeholder after a file is deleted.
   IF require_shared THEN RETURN false; END IF;
   CONTINUE;
  END IF;
  IF asset_session<>room_id OR asset_mime NOT IN ('image/jpeg','image/png','image/webp')
   OR (asset_shared IS NULL AND (require_shared OR asset_uploader IS DISTINCT FROM auth.uid())) THEN RETURN false; END IF;
 END LOOP;
 RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION vibe_live.board_photos_allowed(text,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

DO $migration$
DECLARE src text; token text;
BEGIN
 src:=pg_get_functiondef('vibe_live.valid_teacher_workspace(jsonb)'::regprocedure);
 token:='vibe_live.valid_object_board(val)';
 IF (length(src)-length(replace(src,token,'')))<>length(token) THEN RAISE EXCEPTION 'Unexpected workspace validator'; END IF;
 EXECUTE replace(src,token,'vibe_live.valid_object_board(val,true)');

 src:=pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 token:='vibe_live.valid_object_board(body)';
 IF (length(src)-length(replace(src,token,'')))<>length(token) THEN RAISE EXCEPTION 'Unexpected board publish validator'; END IF;
 src:=replace(src,token,'vibe_live.board_photos_allowed(body,room.id,true)');
 token:='insert into vibe_live.teacher_workspace(session_id,revision,draft)';
 IF (length(src)-length(replace(src,token,'')))<>length(token) THEN RAISE EXCEPTION 'Unexpected workspace save validator'; END IF;
 src:=replace(src,token,$guard$
   if exists(select 1 from jsonb_array_elements_text((p_payload->'draft'->'boardPages')||jsonb_build_array(p_payload->'draft'->'board')) as page(body)
    where not vibe_live.board_photos_allowed(page.body,room.id,false)) then raise exception 'live_invalid_workspace'; end if;
   insert into vibe_live.teacher_workspace(session_id,revision,draft)$guard$);
 EXECUTE src;
END;
$migration$;
