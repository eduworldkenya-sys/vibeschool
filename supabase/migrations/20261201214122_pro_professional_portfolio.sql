-- authorization-test: public.pro_professional_portfolio
-- Owner-only rows; public discovery uses the canonical opted-in professional profile.
create table public.pro_professional_portfolio (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 kind text not null check (kind in ('work_sample','project','achievement')),
 title text not null check (char_length(btrim(title)) between 1 and 120),
 description text not null default '' check (char_length(description) <= 2000),
 publication_id uuid references public.vibe_publications(id) on delete set null,
 is_public boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint pro_portfolio_contact_check check (
 not is_public or ((title || ' ' || description) !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
 and (title || ' ' || description) !~ '(\+?254|0)[17][0-9]{8}'
 and (title || ' ' || description) !~* 'https?://|www\.'))
);
create index pro_portfolio_owner_idx on public.pro_professional_portfolio(owner_id,created_at desc,id);
alter table public.pro_professional_portfolio enable row level security;
revoke all on public.pro_professional_portfolio from public, anon, authenticated;
grant select,insert,delete on public.pro_professional_portfolio to authenticated;
grant update(kind,title,description,publication_id,is_public) on public.pro_professional_portfolio to authenticated;
create policy pro_portfolio_own_read on public.pro_professional_portfolio for select to authenticated
 using (owner_id=(select auth.uid()));
create policy pro_portfolio_own_insert on public.pro_professional_portfolio for insert to authenticated
 with check (owner_id=(select auth.uid()));
create policy pro_portfolio_own_update on public.pro_professional_portfolio for update to authenticated
 using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy pro_portfolio_own_delete on public.pro_professional_portfolio for delete to authenticated
 using (owner_id=(select auth.uid()));
create function public.pro_portfolio_guard() returns trigger language plpgsql
security invoker set search_path='' as $$
begin
 if new.publication_id is not null and not exists (
  select 1 from public.vibe_publications p where p.id=new.publication_id and p.author_id=new.owner_id
 ) then raise exception 'Only your own publications may be attached' using errcode='42501'; end if;
 if new.is_public and (tg_op='INSERT' or not old.is_public) and not exists (
  select 1 from public.global_public_profiles p where p.profile_id=new.owner_id and p.professional_public
 ) then raise exception 'Enable your professional profile first' using errcode='42501'; end if;
 if tg_op='UPDATE' then new.updated_at=now(); end if;
 return new;
end $$;
revoke all on function public.pro_portfolio_guard() from public, anon, authenticated;
create trigger pro_portfolio_guard before insert or update on public.pro_professional_portfolio
 for each row execute function public.pro_portfolio_guard();
-- Public RPC omits owner UUID, draft publications, storage paths and identity details.
create function public.pro_get_public_portfolio(p_username text,p_limit integer default 30,p_offset integer default 0)
returns table(id uuid,kind text,title text,description text,publication_id uuid,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select x.id,x.kind,x.title,x.description,
 case when p.author_id=x.owner_id and p.status='published'
 and public.post_secondary_publication_visible(p.id) then p.id else null end,
 x.created_at
 from public.pro_professional_portfolio x
 join public.vs_identities i on i.auth_user_id=x.owner_id and i.kind='person'
 join public.global_get_public_professional_profile(p_username) g on g.username=i.username
 left join public.vibe_publications p on p.id=x.publication_id
 where x.is_public and lower(i.username)=lower(btrim(p_username))
 order by x.created_at desc,x.id
 limit least(greatest(coalesce(p_limit,30),1),100) offset least(greatest(coalesce(p_offset,0),0),10000)
$$;
revoke all on function public.pro_get_public_portfolio(text,integer,integer) from public, anon, authenticated;
grant execute on function public.pro_get_public_portfolio(text,integer,integer) to anon, authenticated;
