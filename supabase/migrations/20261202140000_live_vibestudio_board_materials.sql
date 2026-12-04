BEGIN;

-- Whiteboard pages are part of the existing owner-scoped teaching material,
-- not a second material or canvas authority.
ALTER TABLE vibe_live.teacher_materials
  ADD COLUMN IF NOT EXISTS board_pages jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE vibe_live.teacher_material_versions
  ADD COLUMN IF NOT EXISTS board_pages jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE OR REPLACE FUNCTION vibe_live.valid_teacher_board_pages(p_pages jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $validator$
DECLARE page jsonb; value text;
BEGIN
  IF jsonb_typeof(p_pages) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(p_pages) > 30 OR pg_column_size(p_pages) > 110000 THEN RETURN false; END IF;
  FOR page IN SELECT entry FROM jsonb_array_elements(p_pages) AS pages(entry) LOOP
    IF jsonb_typeof(page) IS DISTINCT FROM 'string' THEN RETURN false; END IF;
    value := page #>> '{}';
    IF char_length(value) > 3500
       OR (value <> '' AND NOT vibe_live.valid_object_board(value)) THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$validator$;
REVOKE ALL ON FUNCTION vibe_live.valid_teacher_board_pages(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='vibe_live.teacher_materials'::regclass
      AND conname='teacher_materials_board_pages_valid'
  ) THEN
    ALTER TABLE vibe_live.teacher_materials
      ADD CONSTRAINT teacher_materials_board_pages_valid
      CHECK (vibe_live.valid_teacher_board_pages(board_pages)
        AND pg_column_size(deck) + pg_column_size(board_pages) <= 240000);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='vibe_live.teacher_material_versions'::regclass
      AND conname='teacher_material_versions_board_pages_valid'
  ) THEN
    ALTER TABLE vibe_live.teacher_material_versions
      ADD CONSTRAINT teacher_material_versions_board_pages_valid
      CHECK (vibe_live.valid_teacher_board_pages(board_pages)
        AND pg_column_size(deck) + pg_column_size(board_pages) <= 240000);
  END IF;
END;
$constraints$;

-- Preserve whiteboard pages in every retained material revision.
CREATE OR REPLACE FUNCTION vibe_live.archive_teacher_material_version() RETURNS trigger
LANGUAGE plpgsql SET search_path='' AS $archive$
BEGIN
  IF NEW.revision = OLD.revision THEN RETURN NEW; END IF;
  IF NEW.revision <> OLD.revision + 1 THEN RAISE EXCEPTION 'live_invalid_revision'; END IF;
  INSERT INTO vibe_live.teacher_material_versions(material_id,revision,title,deck,board_pages,updated_at)
    VALUES(OLD.id,OLD.revision,OLD.title,OLD.deck,OLD.board_pages,OLD.updated_at);
  DELETE FROM vibe_live.teacher_material_versions
    WHERE material_id=NEW.id AND revision<NEW.revision-10;
  RETURN NEW;
END;
$archive$;
REVOKE ALL ON FUNCTION vibe_live.archive_teacher_material_version()
  FROM PUBLIC, anon, authenticated, service_role;

-- Extend the existing private materials command and retain its owner/revision
-- checks. Old clients omit boardPages and continue to save an empty board list.
DO $migration$
DECLARE src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
        old text; new text;
BEGIN
  old := $a$'materials_save' then 185000$a$;
  new := $a$'materials_save' then 245000$a$;
  IF position(old in src)=0 THEN
    IF position(new in src)=0
      OR position($a$'boardCount',jsonb_array_length(m.board_pages)$a$ in src)=0
      OR position($a$'boardPages',material_row.board_pages$a$ in src)=0
      OR position($a$'boardPages',h.board_pages$a$ in src)=0
      OR position($a$board_pages=case when p_payload ? 'boardPages' then excluded.board_pages else vibe_live.teacher_materials.board_pages end$a$ in src)=0 THEN
      RAISE EXCEPTION 'Unexpected or incomplete materials migration state';
    END IF;
  ELSE
    src := replace(src,old,new);

    old := $a$'slideCount',jsonb_array_length(m.deck),'updatedAt',m.updated_at$a$;
    new := $a$'slideCount',jsonb_array_length(m.deck),'boardCount',jsonb_array_length(m.board_pages),'updatedAt',m.updated_at$a$;
    IF position(old in src)=0 THEN RAISE EXCEPTION 'Unexpected materials list projection'; END IF;
    src := replace(src,old,new);

    old := $a$'slides',material_row.deck);$a$;
    new := $a$'slides',material_row.deck,'boardPages',material_row.board_pages);$a$;
    IF (length(src)-length(replace(src,old,'')))/length(old) <> 3 THEN
      RAISE EXCEPTION 'Unexpected material projections';
    END IF;
    src := replace(src,old,new);

    old := $a$return jsonb_build_object('versions',(
         select jsonb_agg(jsonb_build_object('revision',v.revision,'title',v.title,'slideCount',jsonb_array_length(v.deck),'updatedAt',v.updated_at) order by v.revision desc)
         from (
           select material_row.revision as revision,material_row.title as title,material_row.deck as deck,material_row.updated_at as updated_at
           union all
           select h.revision,h.title,h.deck,h.updated_at from vibe_live.teacher_material_versions h where h.material_id=material_row.id
         ) v));$a$;
    new := $b$return jsonb_build_object('versions',(
         select jsonb_agg(jsonb_build_object('revision',v.revision,'title',v.title,
           'slideCount',jsonb_array_length(v.deck),'boardCount',jsonb_array_length(v.board_pages),
           'updatedAt',v.updated_at) order by v.revision desc)
         from (
           select material_row.revision as revision,material_row.title as title,material_row.deck as deck,material_row.board_pages as board_pages,material_row.updated_at as updated_at
           union all
           select h.revision,h.title,h.deck,h.board_pages,h.updated_at from vibe_live.teacher_material_versions h where h.material_id=material_row.id
         ) v));$b$;
    IF (length(src)-length(replace(src,old,'')))/length(old) <> 1 THEN
      RAISE EXCEPTION 'Unexpected material version list projection';
    END IF;
    src := replace(src,old,new);

    old := $a$select jsonb_build_object('id',h.material_id,'title',h.title,'revision',h.revision,'slides',h.deck)$a$;
    new := $a$select jsonb_build_object('id',h.material_id,'title',h.title,'revision',h.revision,'slides',h.deck,'boardPages',h.board_pages)$a$;
    IF (length(src)-length(replace(src,old,'')))/length(old) <> 1 THEN
      RAISE EXCEPTION 'Unexpected material version getter';
    END IF;
    src := replace(src,old,new);

    old := $a$if material_row.id is null and (select count(*) from vibe_live.teacher_materials where owner_id=caller)>=40 then raise exception 'live_material_limit'; end if;
   insert into vibe_live.teacher_materials(id,owner_id,title,revision,deck) values(material_id,caller,material_title,expected_revision+1,p_payload->'slides')
     on conflict(id) do update set title=excluded.title,revision=excluded.revision,deck=excluded.deck,updated_at=clock_timestamp()
     where vibe_live.teacher_materials.owner_id=caller returning * into material_row;$a$;
    new := $b$if material_row.id is null and (select count(*) from vibe_live.teacher_materials where owner_id=caller)>=40 then raise exception 'live_material_limit'; end if;
   if not vibe_live.valid_teacher_board_pages(coalesce(p_payload->'boardPages','[]'::jsonb))
      or pg_column_size(p_payload->'slides') + pg_column_size(coalesce(p_payload->'boardPages','[]'::jsonb)) > 240000
      then raise exception 'live_invalid_material'; end if;
   insert into vibe_live.teacher_materials(id,owner_id,title,revision,deck,board_pages)
     values(material_id,caller,material_title,expected_revision+1,p_payload->'slides',coalesce(p_payload->'boardPages','[]'::jsonb))
     on conflict(id) do update set title=excluded.title,revision=excluded.revision,deck=excluded.deck,
       board_pages=case when p_payload ? 'boardPages' then excluded.board_pages else vibe_live.teacher_materials.board_pages end,
       updated_at=clock_timestamp()
     where vibe_live.teacher_materials.owner_id=caller returning * into material_row;$b$;
    IF position(old in src)=0 THEN RAISE EXCEPTION 'Unexpected materials save contract'; END IF;
    src := replace(src,old,new);
  END IF;

  EXECUTE src;
END;
$migration$;

COMMIT;
