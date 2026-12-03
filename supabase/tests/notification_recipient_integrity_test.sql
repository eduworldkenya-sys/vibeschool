-- Run against an isolated migrated DB with psql -v ON_ERROR_STOP=1.
-- Catalog checks deliberately test effective privileges (including inheritance).
begin;
do $$
declare c text;
begin
  foreach c in array array['id','school_id','user_id','title','body','type','related_id','created_at']
  loop
    if has_column_privilege('authenticated','public.notifications',c,'UPDATE')
      or has_column_privilege('anon','public.notifications',c,'UPDATE') then
      raise exception 'immutable notification field exposed: %', c;
    end if;
  end loop;
  if not has_column_privilege('authenticated','public.notifications','is_read','UPDATE')
    or not has_column_privilege('authenticated','public.notifications','deleted_at','UPDATE')
    or has_column_privilege('anon','public.notifications','is_read','UPDATE')
    or has_column_privilege('anon','public.notifications','deleted_at','UPDATE')
    or not has_table_privilege('authenticated','public.notifications','INSERT')
    or not has_table_privilege('service_role','public.notifications','INSERT') then
    raise exception 'read/archive or producer privilege regression';
  end if;
  if not exists(select 1 from pg_class where oid='public.notifications'::regclass and relrowsecurity)
    or not exists(select 1 from pg_policies where schemaname='public' and tablename='notifications'
      and policyname='notifications_own_update' and cmd='UPDATE'
      and qual like '%user_id%auth.uid()%'
      and with_check like '%user_id%auth.uid()%') then
    raise exception 'recipient ownership RLS missing';
  end if;
end $$;
rollback;
