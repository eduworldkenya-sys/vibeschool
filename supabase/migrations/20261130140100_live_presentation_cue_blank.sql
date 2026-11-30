-- Prompt-scoped display state for the online studio. Preserve the actual shared scene.
BEGIN;
ALTER TABLE vibe_live.sessions ADD COLUMN presentation_blank_prompt uuid;
DO $migration$
DECLARE
 src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 anchor text; replacement text;
BEGIN
 anchor := $a$if p_action is null or p_action not in ($a$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected live action whitelist';
 END IF;
 src:=replace(src,anchor,anchor||$a$'presentation_blank',$a$);
 anchor := $a$  if p_action='presentation_cue' then$a$;
 replacement := $blank$
  if p_action='presentation_blank' then
    if not is_teacher or room.mode<>'open' then raise exception 'live_not_authorized' using errcode='42501'; end if;
    if room.status<>'active' or room.expires_at<=now() then raise exception 'live_paused'; end if;
    if jsonb_typeof(p_payload->'blank') is distinct from 'boolean' then
      raise exception 'live_invalid_presentation_blank' using errcode='22023';
    end if;
    if room.current_prompt is null or p_payload->>'promptId' is distinct from room.current_prompt::text then
      raise exception 'live_stale_presentation';
    end if;
    if p_version is distinct from room.version then raise exception 'live_stale_version'; end if;
    if (room.presentation_blank_prompt is not null) is distinct from (p_payload->>'blank')::boolean then
      update vibe_live.sessions set
        presentation_blank_prompt=case when (p_payload->>'blank')::boolean then room.current_prompt else null end,
        presentation_cue=null,presentation_cue_at=null,version=version+1
        where id=room.id;
    end if;
    return jsonb_build_object('ok',true);
  end if;
$blank$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected presentation action anchor';
 END IF;
 src:=replace(src,anchor,replacement||anchor);
 anchor := $a$ result := result || jsonb_build_object('presentationCue',$a$;
 replacement := $projection$ result := result || jsonb_build_object('presentationBlank',
   coalesce(room.mode='open' and room.status='active' and room.expires_at>now()
     and room.presentation_blank_prompt=room.current_prompt,false));
$projection$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected canonical cue projection';
 END IF;
 EXECUTE replace(src,anchor,replacement||anchor);
END $migration$;
-- Publishing another scene or changing session status restores the normal display.
CREATE FUNCTION vibe_live.clear_presentation_blank() RETURNS trigger LANGUAGE plpgsql
 SECURITY INVOKER SET search_path='' AS $clear$
BEGIN
 IF NEW.current_prompt IS DISTINCT FROM OLD.current_prompt OR NEW.status IS DISTINCT FROM OLD.status THEN
   NEW.presentation_blank_prompt:=null;
 END IF;
 RETURN NEW;
END $clear$;
REVOKE ALL ON FUNCTION vibe_live.clear_presentation_blank() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER live_clear_presentation_blank BEFORE UPDATE OF current_prompt,status ON vibe_live.sessions
 FOR EACH ROW EXECUTE FUNCTION vibe_live.clear_presentation_blank();
COMMIT;
