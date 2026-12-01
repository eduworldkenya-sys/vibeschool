-- authorization-test: public.pro_ad_campaigns scripts/test-pro-vibeads-db.mjs
-- User-created review-only campaigns. No serving, payment, billing, impression collection or behavioral targeting.
create table public.pro_ad_campaigns (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 name text not null check(char_length(btrim(name)) between 3 and 80),
 message text not null check(char_length(btrim(message)) between 1 and 500),
 publication_id uuid references public.vibe_publications(id) on delete set null,
 contextual_topics text[] not null default '{}' check(cardinality(contextual_topics)<=5 and array_position(contextual_topics,null) is null
  and contextual_topics <@ array['education','technology','business','careers','arts','health','agriculture','general']::text[]),
 state text not null default 'draft' check(state in ('draft','submitted','approved','rejected','withdrawn')),
 review_note text check(char_length(review_note)<=500),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 submitted_at timestamptz,
 reviewed_at timestamptz,
 check ((name||' '||message) !~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|(\+?254|0)[17][0-9]{8}|https?://|www\.')
);
create index pro_ad_campaigns_owner_idx on public.pro_ad_campaigns(owner_id,updated_at desc,id);
create index pro_ad_campaigns_review_idx on public.pro_ad_campaigns(submitted_at,id) where state='submitted';
-- access: service-only public.pro_ad_review_audit
-- authorization-test: public.pro_ad_review_audit scripts/test-pro-vibeads-db.mjs
create table public.pro_ad_review_audit (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.pro_ad_campaigns(id) on delete cascade,
 reviewer_id uuid not null references public.profiles(id) on delete restrict,
 decision text not null check(decision in ('approved','rejected')),
 note text not null check(char_length(btrim(note)) between 1 and 500),
 reviewed_at timestamptz not null default now()
);
alter table public.pro_ad_campaigns enable row level security;
alter table public.pro_ad_review_audit enable row level security;
revoke all on public.pro_ad_campaigns,public.pro_ad_review_audit from public,anon,authenticated;
grant select on public.pro_ad_campaigns to authenticated;
create policy pro_ad_owner_read on public.pro_ad_campaigns for select to authenticated
 using(owner_id=(select auth.uid()) and public.mini_verified_adult((select auth.uid())));

-- Founder review only; no new permission is inferred from an unrelated HQ content role.
create function public.pro_ad_can_review() returns boolean
language sql stable security definer set search_path='' as $$
 select public.mini_active_account((select auth.uid())) and exists(
 select 1 from public.hq_human_members h where h.profile_id=(select auth.uid()) and h.role='founder'
 and h.status='active' and h.revoked_at is null and h.suspended_at is null
 and (h.access_expires_at is null or h.access_expires_at>now()))
$$;
revoke all on function public.pro_ad_can_review() from public,anon,authenticated;
grant execute on function public.pro_ad_can_review() to authenticated;

create function public.pro_save_ad_campaign(p_id uuid,p_name text,p_message text,p_topics text[],p_publication uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result uuid;
begin
 if not coalesce(public.mini_verified_adult(actor),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 if p_publication is not null and not exists(select 1 from public.vibe_publications p where p.id=p_publication and p.author_id=actor)
 then raise exception 'Publication ownership required' using errcode='42501'; end if;
 if p_id is null then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pro-ad-create:'||actor::text,0));
  if (select count(*) from public.pro_ad_campaigns where owner_id=actor)>=100 then raise exception 'Campaign limit reached' using errcode='22023'; end if;
  insert into public.pro_ad_campaigns(owner_id,name,message,contextual_topics,publication_id)
  values(actor,btrim(p_name),btrim(p_message),coalesce(p_topics,'{}'),p_publication) returning id into result;
 else
  update public.pro_ad_campaigns set name=btrim(p_name),message=btrim(p_message),contextual_topics=coalesce(p_topics,'{}'),publication_id=p_publication,updated_at=now()
  where id=p_id and owner_id=actor and state='draft' returning id into result;
  if not found then raise exception 'Editable owned draft required' using errcode='42501'; end if;
 end if;
 return result;
end $$;
revoke all on function public.pro_save_ad_campaign(uuid,text,text,text[],uuid) from public,anon,authenticated;
grant execute on function public.pro_save_ad_campaign(uuid,text,text,text[],uuid) to authenticated;

create function public.pro_transition_ad_campaign(p_id uuid,p_action text) returns text
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); c public.pro_ad_campaigns%rowtype;
begin
 if not coalesce(public.mini_verified_adult(actor),false) then raise exception 'Verified adult required' using errcode='42501'; end if;
 select * into c from public.pro_ad_campaigns where id=p_id and owner_id=actor for update;
 if not found then raise exception 'Campaign owner required' using errcode='42501'; end if;
 if p_action='submit' then
  if c.state='submitted' then return c.state; end if;
  if c.state<>'draft' then raise exception 'Draft required' using errcode='22023'; end if;
  if c.publication_id is not null and not exists(select 1 from public.vibe_publications p where p.id=c.publication_id and p.author_id=actor and p.status='published' and public.post_secondary_publication_visible(p.id))
  then raise exception 'Choose an owned public publication' using errcode='42501'; end if;
  update public.pro_ad_campaigns set state='submitted',submitted_at=now(),updated_at=now(),review_note=null,reviewed_at=null where id=p_id;
  return 'submitted';
 elsif p_action='withdraw' then
  if c.state='withdrawn' then return c.state; end if;
  update public.pro_ad_campaigns set state='withdrawn',updated_at=now() where id=p_id; return 'withdrawn';
 elsif p_action='revise' then
  if c.state='draft' then return c.state; end if;
  if c.state not in ('rejected','withdrawn') then raise exception 'Withdraw before revising' using errcode='22023'; end if;
  update public.pro_ad_campaigns set state='draft',updated_at=now(),submitted_at=null,reviewed_at=null,review_note=null where id=p_id; return 'draft';
 end if;
 raise exception 'Invalid campaign transition' using errcode='22023';
end $$;
revoke all on function public.pro_transition_ad_campaign(uuid,text) from public,anon,authenticated;
grant execute on function public.pro_transition_ad_campaign(uuid,text) to authenticated;

create function public.pro_ad_review_queue(p_limit integer default 30,p_offset integer default 0)
returns table(id uuid,name text,message text,publication_id uuid,contextual_topics text[],submitted_at timestamptz)
language sql stable security definer set search_path='' as $$
 select c.id,c.name,c.message,c.publication_id,c.contextual_topics,c.submitted_at
 from public.pro_ad_campaigns c where public.pro_ad_can_review() and c.state='submitted' and c.owner_id<>auth.uid()
 order by c.submitted_at,c.id limit least(greatest(coalesce(p_limit,30),1),100) offset least(greatest(coalesce(p_offset,0),0),10000)
$$;
revoke all on function public.pro_ad_review_queue(integer,integer) from public,anon,authenticated;
grant execute on function public.pro_ad_review_queue(integer,integer) to authenticated;

create function public.pro_review_ad_campaign(p_id uuid,p_decision text,p_note text) returns text
language plpgsql security definer set search_path='' as $$
declare c public.pro_ad_campaigns%rowtype; actor uuid:=auth.uid();
begin
 if not coalesce(public.pro_ad_can_review(),false) then raise exception 'Authorized founder reviewer required' using errcode='42501'; end if;
 if p_decision is null or p_decision not in ('approved','rejected') or p_note is null or char_length(btrim(p_note)) not between 1 and 500 then
 raise exception 'Decision and reason required' using errcode='22023'; end if;
 select * into c from public.pro_ad_campaigns where id=p_id and state='submitted' for update;
 if not found or c.owner_id=actor then raise exception 'Independent review required' using errcode='42501'; end if;
 if p_decision='approved' and (not public.mini_verified_adult(c.owner_id) or
  (c.publication_id is not null and not exists(select 1 from public.vibe_publications p where p.id=c.publication_id and p.author_id=c.owner_id and p.status='published' and public.post_secondary_publication_visible(p.id))))
 then raise exception 'Campaign or publication no longer eligible' using errcode='42501'; end if;
 insert into public.pro_ad_review_audit(campaign_id,reviewer_id,decision,note) values(p_id,actor,p_decision,btrim(p_note));
 update public.pro_ad_campaigns set state=p_decision,review_note=btrim(p_note),reviewed_at=now(),updated_at=now() where id=p_id;
 return p_decision;
end $$;
revoke all on function public.pro_review_ad_campaign(uuid,text,text) from public,anon,authenticated;
grant execute on function public.pro_review_ad_campaign(uuid,text,text) to authenticated;

-- Actual lifecycle analytics, never invented reach or impressions.
create function public.pro_ad_campaign_analytics()
returns table(state text,campaign_count bigint)
language sql stable security invoker set search_path='' as $$
 select c.state,count(*) from public.pro_ad_campaigns c where c.owner_id=auth.uid() group by c.state order by c.state
$$;
revoke all on function public.pro_ad_campaign_analytics() from public,anon,authenticated;
grant execute on function public.pro_ad_campaign_analytics() to authenticated;
