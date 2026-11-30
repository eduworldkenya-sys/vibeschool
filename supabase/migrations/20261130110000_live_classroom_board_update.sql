BEGIN;

-- Keep board revisions in the existing classroom command and prompt history.
DO $migration$
DECLARE
 src text := pg_get_functiondef('vibe_live.command(text,uuid,uuid,integer,jsonb)'::regprocedure);
 anchor text;
BEGIN
 anchor := $a$if p_action is null or p_action not in ($a$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected live action whitelist';
 END IF;
 src:=replace(src,anchor,anchor||$a$'board_update',$a$);
 anchor := $a$ elsif p_action='slide_update' then$a$;
 IF (length(src)-length(replace(src,anchor,'')))/length(anchor)<>1 THEN
   RAISE EXCEPTION 'Unexpected live action dispatch';
 END IF;
 src:=replace(src,anchor,$board$
 elsif p_action='board_update' then
   if not is_teacher then raise exception 'live_teacher_required' using errcode='42501'; end if;
   if room.status<>'active' then raise exception 'live_paused'; end if;
   if p_version is distinct from room.version then raise exception 'live_stale_version'; end if;
   select * into prompt from vibe_live.prompts q where q.id=room.current_prompt and q.session_id=room.id;
   if not found or prompt.kind<>'board' or prompt.answer_key is not null
      or p_payload->>'promptId' is distinct from prompt.id::text then
     raise exception 'live_board_conflict';
   end if;
   body:=p_payload->>'body';
   if jsonb_typeof(p_payload->'body') is distinct from 'string'
      or left(body,8)<>'VBOARD1:' or not vibe_live.board_photos_allowed(body,room.id,true) then
     raise exception 'live_invalid_board' using errcode='22023';
   end if;
   -- A dropped response can be retried without another revision.
   if body is distinct from prompt.body then
     if p_payload->>'expectedBody' is distinct from prompt.body then
       raise exception 'live_board_conflict';
     end if;
     if left(prompt.body,8)<>'VBOARD1:' then
       raise exception 'live_invalid_board' using errcode='22023';
     end if;
     if (substr(body,9)::jsonb)->'page' is distinct from (substr(prompt.body,9)::jsonb)->'page'
        or (substr(body,9)::jsonb)->'total' is distinct from (substr(prompt.body,9)::jsonb)->'total' then
       raise exception 'live_invalid_board' using errcode='22023';
     end if;
     update vibe_live.prompts q set body=p_payload->>'body'
       where q.id=prompt.id and q.session_id=room.id;
     update vibe_live.sessions set version=version+1 where id=room.id returning * into room;
   end if;
$board$||anchor);
 EXECUTE src;
END;
$migration$;

COMMIT;
