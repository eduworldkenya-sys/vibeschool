-- Transient, prompt-scoped teaching cues; reuse existing authorized room RPC and invalidation.
BEGIN;
ALTER TABLE vibe_live.sessions
 ADD COLUMN presentation_cue jsonb,
 ADD COLUMN presentation_cue_at timestamptz;
-- Access remains exclusively through vibe_live.command. No browser broadcast writes.
DO $migration$
DECLARE
 src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 anchor text; replacement text;
BEGIN
 anchor := $a$if p_action is null or p_action not in ($a$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected live action whitelist';
 END IF;
 src:=replace(src,anchor,anchor||$a$'presentation_cue',$a$);
 anchor := $a$  if p_action='present' then$a$;
 replacement := $cue$
  if p_action='presentation_cue' then
    if not is_teacher or room.mode<>'open' then raise exception 'live_not_authorized' using errcode='42501'; end if;
    if room.status<>'active' or room.expires_at<=now() then raise exception 'live_paused'; end if;
    if room.current_prompt is null or p_payload->>'promptId' is distinct from room.current_prompt::text then
      return jsonb_build_object('ignored',true);
    end if;
    if coalesce(p_payload->>'mode','') not in ('pointer','spotlight','none')
       or jsonb_typeof(p_payload->'x') is distinct from 'number'
       or jsonb_typeof(p_payload->'y') is distinct from 'number'
       or coalesce(p_payload->>'x','') !~ '^(0|[1-9][0-9]{0,2}|1000)$'
       or coalesce(p_payload->>'y','') !~ '^(0|[1-9][0-9]{0,2}|1000)$'
       then raise exception 'live_invalid_presentation_cue' using errcode='22023'; end if;
    if p_payload->>'mode'='none' then
      if room.presentation_cue is not null then
        update vibe_live.sessions set presentation_cue=null,presentation_cue_at=null where id=room.id;
      end if;
      return jsonb_build_object('ok',true);
    end if;
    -- Server-side rate limit even when a client bypasses the UI.
    if room.presentation_cue_at is not null and room.presentation_cue_at>clock_timestamp()-interval '250 milliseconds' then
      return jsonb_build_object('ignored',true);
    end if;
    update vibe_live.sessions set presentation_cue=jsonb_build_object(
      'promptId',room.current_prompt,'mode',p_payload->>'mode',
      'x',(p_payload->>'x')::integer,'y',(p_payload->>'y')::integer),
      presentation_cue_at=clock_timestamp()
      where id=room.id;
    return jsonb_build_object('ok',true);
  end if;
$cue$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected presenter action anchor';
 END IF;
 src:=replace(src,anchor,replacement||anchor);
 anchor := $a$
    'presentedSeq',room.presented_seq);
  return result;$a$;
 replacement := $projection$
    'presentedSeq',room.presented_seq);
 result := result || jsonb_build_object('presentationCue',
   case when room.mode='open' and room.status='active' and room.presentation_cue->>'promptId'=room.current_prompt::text
      and room.presentation_cue_at>clock_timestamp()-interval '3 seconds'
      then room.presentation_cue||jsonb_build_object('remainingMs',
         greatest(0,floor(extract(epoch from room.presentation_cue_at+interval '3 seconds'-clock_timestamp())*1000))::integer)
      else null end);
 return result;$projection$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected canonical snapshot projection';
 END IF;
 EXECUTE replace(src,anchor,replacement);
END $migration$;
-- Clear stale cues whenever the canonical program or session status changes.
CREATE FUNCTION vibe_live.clear_presentation_cue() RETURNS trigger LANGUAGE plpgsql
 SECURITY INVOKER SET search_path='' AS $clear$
BEGIN
 IF NEW.current_prompt IS DISTINCT FROM OLD.current_prompt OR NEW.status IS DISTINCT FROM OLD.status THEN
   NEW.presentation_cue:=null;
   NEW.presentation_cue_at:=null;
 END IF;
 RETURN NEW;
END $clear$;
REVOKE ALL ON FUNCTION vibe_live.clear_presentation_cue() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER live_clear_presentation_cue BEFORE UPDATE OF current_prompt,status ON vibe_live.sessions
 FOR EACH ROW EXECUTE FUNCTION vibe_live.clear_presentation_cue();
COMMIT;
