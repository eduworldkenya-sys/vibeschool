-- Validate room-scoped images and text formatting in editable teaching slides.
-- Classroom asset and storage policies continue to authorize the actual image.
CREATE OR REPLACE FUNCTION vibe_live.valid_editable_slide_content(p_body text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $content$
DECLARE d jsonb; o jsonb; text_style jsonb; object_id text; seen text[]:=ARRAY[]::text[];
BEGIN
 IF p_body IS NULL OR char_length(p_body)>3878 THEN RETURN false; END IF;
 IF left(p_body,length('VSLIDEVIS1:'))='VSLIDEVIS1:' THEN
  IF left(substr(p_body,length('VSLIDEVIS1:')+1),8)<>'VBOARD1:' OR char_length(substr(p_body,length('VSLIDEVIS1:')+1))>3500 THEN RETURN false; END IF;
  d:=substr(p_body,length('VSLIDEVIS1:VBOARD1:')+1)::jsonb;
  IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR jsonb_typeof(d->'objects') IS DISTINCT FROM 'array'
    OR d->'page' IS DISTINCT FROM '1'::jsonb OR d->'total' IS DISTINCT FROM '1'::jsonb THEN RETURN false; END IF;
  IF jsonb_array_length(d->'objects')>40
    OR NOT vibe_live.valid_object_board('VBOARD1:'||jsonb_set(d,'{objects}','[]'::jsonb)::text) THEN RETURN false; END IF;
  FOR o IN SELECT value FROM jsonb_array_elements(d->'objects') LOOP
   IF jsonb_typeof(o) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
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
    o:=o-'textStyle';
   END IF;
   IF o->>'kind'='image' THEN
    IF jsonb_typeof(o->'image') IS DISTINCT FROM 'object'
      OR o ?| array['points','text','diagram','demo']
      OR EXISTS(SELECT 1 FROM jsonb_object_keys(o->'image') k(key) WHERE k.key NOT IN ('roomId','fileId','fit'))
      OR jsonb_typeof(o->'image'->'roomId') IS DISTINCT FROM 'string'
      OR jsonb_typeof(o->'image'->'fileId') IS DISTINCT FROM 'string'
      OR (o->'image'->>'roomId') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      OR (o->'image'->>'fileId') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      OR (o->'image'->>'fit') IS NULL OR (o->'image'->>'fit') NOT IN ('contain','cover')
      THEN RETURN false; END IF;
    o:=(o-'image')||jsonb_build_object('kind','rectangle');
   ELSIF o?'image' THEN RETURN false;
   END IF;
   IF o?'demo' THEN
    IF o->>'kind' IS DISTINCT FROM 'diagram' OR o?'diagram' OR NOT vibe_live.valid_slide_demo(o->'demo') THEN RETURN false; END IF;
    o:=(o-'demo')||jsonb_build_object('diagram','ruler');
   END IF;
   -- Validate each object with the same geometry rules. JSONB output adds
   -- formatting spaces, so keep the document limit tied to the wire body.
   IF NOT vibe_live.valid_object_board('VBOARD1:'||jsonb_set(d,'{objects}',jsonb_build_array(o))::text) THEN RETURN false; END IF;
   object_id:=o->>'id';
   IF object_id=ANY(seen) THEN RETURN false; END IF;
   seen:=array_append(seen,object_id);
  END LOOP;
  RETURN true;
 ELSIF left(p_body,length('VSLIDEDEMO1:'))='VSLIDEDEMO1:' THEN
  RETURN char_length(p_body)<=200 AND vibe_live.valid_slide_demo(substr(p_body,length('VSLIDEDEMO1:')+1)::jsonb);
 ELSIF left(p_body,length('VSLIDEMULTIDEMO1:'))='VSLIDEMULTIDEMO1:' THEN
  IF char_length(p_body)>2000 THEN RETURN false; END IF;
  d:=substr(p_body,length('VSLIDEMULTIDEMO1:')+1)::jsonb;
  IF jsonb_typeof(d) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(d) NOT BETWEEN 1 AND 4 THEN RETURN false; END IF;
  FOR o IN SELECT value FROM jsonb_array_elements(d) LOOP
   IF jsonb_typeof(o) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
   IF NOT (o ?& array['id','demo']) OR EXISTS(SELECT 1 FROM jsonb_object_keys(o) k(key) WHERE k.key NOT IN ('id','demo'))
    OR jsonb_typeof(o->'id') IS DISTINCT FROM 'string' OR (o->>'id') !~ '^[A-Za-z0-9-]{1,40}$'
    OR (o->>'id')=ANY(seen) OR NOT vibe_live.valid_slide_demo(o->'demo') THEN RETURN false; END IF;
   seen:=array_append(seen,o->>'id');
  END LOOP;
  RETURN true;
 END IF;
 RETURN p_body !~ '^VSLIDE[A-Z0-9]*:';
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN false;
END;
$content$;
REVOKE ALL ON FUNCTION vibe_live.valid_editable_slide_content(text) FROM PUBLIC,anon,authenticated,service_role;
