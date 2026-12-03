-- #2312: preserve canonical inbox producers and owner-scoped RLS; recipients
-- may change only their read/archive state. No notification data is rewritten.
revoke update on table public.notifications from public, anon, authenticated;
revoke update (id, school_id, user_id, title, body, type, related_id, created_at)
  on table public.notifications from public, anon, authenticated;
grant update (is_read, deleted_at) on table public.notifications to authenticated;

-- Fail closed if an inherited privilege would defeat the column boundary.
do $$
declare c text;
begin
  foreach c in array array['id','school_id','user_id','title','body','type','related_id','created_at']
  loop
    if has_column_privilege('authenticated','public.notifications',c,'UPDATE')
       or has_column_privilege('anon','public.notifications',c,'UPDATE') then
      raise exception 'notification immutable column still writable: %', c;
    end if;
  end loop;
  if not has_column_privilege('authenticated','public.notifications','is_read','UPDATE')
     or not has_column_privilege('authenticated','public.notifications','deleted_at','UPDATE')
     or not has_table_privilege('authenticated','public.notifications','INSERT')
     or not has_table_privilege('service_role','public.notifications','INSERT') then
    raise exception 'notification reader or producer privileges unexpectedly removed';
  end if;
end $$;
