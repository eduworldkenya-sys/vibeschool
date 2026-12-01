-- Explicit VibeChat shares of existing canonical private Studio files.
-- No new bucket, binary copy, public URL, or alternative message store.
-- access: service-only private.vibechat_message_attachments
-- authorization-test: private.vibechat_message_attachments; scripts/test-v3-communication-db.mjs
begin;
create table private.vibechat_message_attachments(
 message_id uuid primary key references public.vc_messages(id) on delete cascade,
 object_id uuid not null references storage.objects(id) on delete restrict,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 hash text not null check(hash ~ '^[0-9a-f]{64}$'),
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png','image/webp')),
 title text not null check(length(btrim(title)) between 1 and 120),
 byte_size bigint not null check(byte_size between 1 and 8388608)
);
create index vibechat_attachment_object_idx on private.vibechat_message_attachments(object_id);
alter table private.vibechat_message_attachments enable row level security;
revoke all on private.vibechat_message_attachments from public,anon,authenticated;

-- Keep ordinary direct/group authorization and reject every school/student/live scope.
create function private.vibechat_pro_attachment_room(p_room uuid,p_write boolean)
returns text language plpgsql stable security definer set search_path='' as $room$
declare actor uuid:=auth.uid(); kind text; peer uuid;
begin
 if actor is null or not exists(select 1 from public.profiles p where p.id=actor and p.account_status::text='active' and not coalesce(p.is_anonymized,false)) then return null;end if;
 select t.type into kind from public.vc_threads t where t.id=p_room and t.school_id is null and t.student_id is null and t.context_tag='general';
 if kind='direct' then
  peer:=private.vibechat_room_peer('vc',p_room);
  if peer is null or (p_write and private.vibechat_pair_blocked(actor,peer)) then return null;end if;
 elsif kind='group' then
  if private.vibechat_group_joined(p_room) is null then return null;end if;
 else return null;end if;
 return kind;
end;$room$;
revoke all on function private.vibechat_pro_attachment_room(uuid,boolean) from public,anon,authenticated;

create function private.vibechat_attachment_visible(p_message uuid)
returns boolean language sql stable security definer set search_path='' as $visible$
 select exists(
  select 1 from public.vc_messages m
  where m.id=p_message and m.deleted_at is null and (
   private.vibechat_pro_attachment_room(m.thread_id,true)='direct' or
   (private.vibechat_pro_attachment_room(m.thread_id,false)='group' and private.vibechat_group_visible_message(m.thread_id,m.sender_id,m.created_at))
  )
 );
$visible$;
revoke all on function private.vibechat_attachment_visible(uuid) from public,anon,authenticated;

create function private.vibechat_attachment_object_read(p_object uuid)
returns boolean language sql stable security definer set search_path='' as $read$
 select exists(select 1 from private.vibechat_message_attachments a where a.object_id=p_object and private.vibechat_attachment_visible(a.message_id));
$read$;
revoke all on function private.vibechat_attachment_object_read(uuid) from public,anon,authenticated;
grant execute on function private.vibechat_attachment_object_read(uuid) to authenticated;
create function private.vibechat_attachment_object_pinned(p_object uuid)
returns boolean language sql stable security definer set search_path='' as $pinned$
 select exists(select 1 from private.vibechat_message_attachments a where a.object_id=p_object);
$pinned$;
revoke all on function private.vibechat_attachment_object_pinned(uuid) from public,anon,authenticated;
grant execute on function private.vibechat_attachment_object_pinned(uuid) to authenticated;

-- The existing owner file policy remains intact. New recipient read is scoped
-- to a visible message. No insert/update/delete grant is given to recipients.
create policy vibechat_shared_private_file_read on storage.objects for select to authenticated
 using(bucket_id='vibe-live-studio-private' and private.vibechat_attachment_object_read(id));
create policy vibechat_pinned_private_file_delete on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'vibe-live-studio-private' or not private.vibechat_attachment_object_pinned(id));
create policy vibechat_pinned_private_file_update on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'vibe-live-studio-private' or not private.vibechat_attachment_object_pinned(id))
 with check(bucket_id<>'vibe-live-studio-private' or not private.vibechat_attachment_object_pinned(id));

-- Single canonical send operation. Check operation ledger under its existing
-- actor lock before attaching: a text-only retry must never acquire a file.
create function public.vibechat_pro_send_attachment(p_owner uuid,p_room uuid,p_operation uuid,p_body text,p_hash text,p_mime text,p_title text)
returns uuid language plpgsql volatile security definer set search_path='' as $send$
declare actor uuid:=auth.uid(); kind text; ext text; path text; obj storage.objects%rowtype; old_message uuid; message uuid; title_text text:=btrim(coalesce(p_title,'')); size_text text;
begin
 if actor is null or p_owner is distinct from actor then raise exception 'Attachment unavailable' using errcode='42501';end if;
 kind:=private.vibechat_pro_attachment_room(p_room,true);
 if kind is null then raise exception 'Attachment unavailable' using errcode='42501';end if;
 ext:=case p_mime when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or ext is null or p_operation is null or length(title_text) not between 1 and 120 or title_text ~ '[[:cntrl:]]' then raise exception 'Invalid attachment' using errcode='22023';end if;
 path:=actor::text||'/'||p_hash||'.'||ext;
 -- Match canonical group send lock ordering before taking its actor lock.
 if kind='group' then
  perform 1 from vibe_live.sessions r where r.vibechat_thread_id=p_room and r.status in ('active','paused') order by r.id for share;
  perform 1 from public.vc_threads t where t.id=p_room and t.type='group' for update;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('vibechat-send:'||actor::text,0));
 select * into obj from storage.objects o where o.bucket_id='vibe-live-studio-private' and o.name=path for key share;
 size_text:=obj.metadata->>'size';
 if obj.id is null or obj.metadata->>'mimetype' is distinct from p_mime or size_text is null or size_text !~ '^[0-9]{1,8}$' then raise exception 'Attachment unavailable' using errcode='42501';end if;
 if size_text::bigint not between 1 and 8388608 then raise exception 'Invalid attachment size' using errcode='22023';end if;
 select o.message_id into old_message from private.vibechat_send_operations o where o.sender_id=actor and o.operation_id=p_operation;
 if old_message is not null and not exists(select 1 from private.vibechat_message_attachments a where a.message_id=old_message and a.object_id=obj.id and a.owner_id=actor and a.hash=p_hash and a.mime=p_mime and a.title=title_text and a.byte_size=size_text::bigint) then raise exception 'Attachment operation key already used' using errcode='22023';end if;
 if kind='group' then message:=public.vibechat_group_send(actor,p_room,p_operation,p_body);
 else message:=public.vibechat_send_rich(actor,'vc',p_room,p_operation,p_body,null);end if;
 if old_message is null then
  insert into private.vibechat_message_attachments(message_id,object_id,owner_id,hash,mime,title,byte_size)
  values(message,obj.id,actor,p_hash,p_mime,title_text,size_text::bigint);
 end if;
 return message;
end;$send$;
revoke all on function public.vibechat_pro_send_attachment(uuid,uuid,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.vibechat_pro_send_attachment(uuid,uuid,uuid,text,text,text,text) to authenticated;

create function public.vibechat_pro_attachments(p_room uuid,p_messages uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $attachments$
begin
 if private.vibechat_pro_attachment_room(p_room,false) is null then raise exception 'Attachment unavailable' using errcode='42501';end if;
 if p_messages is null or cardinality(p_messages)>50 then raise exception 'Invalid attachment query' using errcode='22023';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('message_id',a.message_id,'owner',a.owner_id,'hash',a.hash,'mime',a.mime,'title',a.title,'byte_size',a.byte_size))
  from private.vibechat_message_attachments a join public.vc_messages m on m.id=a.message_id and m.thread_id=p_room
  where a.message_id=any(p_messages) and private.vibechat_attachment_visible(a.message_id)),'[]'::jsonb);
end;$attachments$;
revoke all on function public.vibechat_pro_attachments(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.vibechat_pro_attachments(uuid,uuid[]) to authenticated;
notify pgrst,'reload schema';
commit;
