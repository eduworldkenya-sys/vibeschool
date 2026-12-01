import assert from 'node:assert/strict'
import fs from 'node:fs'
const migration=fs.readFileSync(new URL('../supabase/migrations/20261201214122_pro_professional_portfolio.sql',import.meta.url),'utf8')
assert.match(migration,/alter table public\.pro_professional_portfolio enable row level security/i)
assert.match(migration,/for update to authenticated[\s\S]*?using \(owner_id=\(select auth\.uid\(\)\)\) with check \(owner_id=\(select auth\.uid\(\)\)\)/i)
assert.match(migration,/global_get_public_professional_profile\(p_username\)/)
assert.match(migration,/p\.author_id=x\.owner_id and p\.status='published'/)
assert.match(migration,/post_secondary_publication_visible\(p\.id\)/)
assert.match(migration,/revoke all on public\.pro_professional_portfolio from public, anon, authenticated/)
assert.doesNotMatch(migration,/grant (?:select|all) on public\.pro_professional_portfolio to anon/i)
assert.match(migration,/new\.publication_id[\s\S]*p\.author_id=new\.owner_id/)
console.log('Portfolio static contract passed.')
// Isolated PostgreSQL fixture; full Supabase reconstruction is a separate gate.
if (!process.env.PORTFOLIO_PGLITE_MODULE) throw Error('Set PORTFOLIO_PGLITE_MODULE to pinned PGlite module path')
const { PGlite }=await import(process.env.PORTFOLIO_PGLITE_MODULE)
const db=new PGlite()
const A='00000000-0000-4000-8000-000000000001',B='00000000-0000-4000-8000-000000000002',P='00000000-0000-4000-8000-000000000003',Q='00000000-0000-4000-8000-000000000004'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; create table public.profiles(id uuid primary key); create table public.vs_identities(auth_user_id uuid,username text,kind text); create table public.global_public_profiles(profile_id uuid,professional_public boolean); create table public.vibe_publications(id uuid primary key,author_id uuid,status text); grant select on public.global_public_profiles,public.vibe_publications to authenticated; create function public.global_get_public_professional_profile(p_username text) returns table(username text) language sql stable security definer set search_path='' as $$select i.username from public.vs_identities i join public.global_public_profiles p on p.profile_id=i.auth_user_id where p.professional_public and i.username=p_username$$; create function public.post_secondary_publication_visible(uuid) returns boolean language sql stable as $$select true$$;")
 for(const [id,name] of [[A,'alice'],[B,'bob']]){
  await db.query('insert into public.profiles values ($1)',[id])
  await db.query("insert into public.vs_identities values ($1,$2,'person')",[id,name])
  await db.query('insert into public.global_public_profiles values ($1,true)',[id])
 }
 await db.query("insert into public.vibe_publications values ($1,$2,'draft'),($3,$4,'published')",[P,A,Q,B])
 await db.exec(migration)
 const role=async(name,id='')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+name)}
 await role('authenticated',A)
 await db.query("insert into public.pro_professional_portfolio(kind,title,publication_id,is_public) values ('project','Public project',$1,true),('achievement','Private award',null,false)",[P])
 await assert.rejects(db.query("insert into public.pro_professional_portfolio(owner_id,kind,title) values ($1,'project','Spoof')",[B]))
 await assert.rejects(db.query("insert into public.pro_professional_portfolio(kind,title,publication_id) values ('project','Foreign attachment',$1)",[Q]))
 await assert.rejects(db.query('update public.pro_professional_portfolio set owner_id=$1',[B]))
 await assert.rejects(db.query("insert into public.pro_professional_portfolio(kind,title,is_public) values ('project','name@example.com',true)"))
 await role('authenticated',B)
 assert.equal((await db.query('select * from public.pro_professional_portfolio')).rows.length,0)
 await db.exec("update public.pro_professional_portfolio set title='Tampered'")
 await role('anon')
 await assert.rejects(db.query('select * from public.pro_professional_portfolio'))
 let rows=(await db.query("select * from public.pro_get_public_portfolio('alice')")).rows
 assert.equal(rows.length,1);assert.equal(rows[0].title,'Public project');assert.equal(rows[0].publication_id,null);assert.ok(!('owner_id' in rows[0]))
 await db.exec('reset role');await db.query("update public.vibe_publications set status='published' where id=$1",[P])
 await role('anon');rows=(await db.query("select * from public.pro_get_public_portfolio('alice')")).rows;assert.equal(rows[0].publication_id,P)
 await db.exec('reset role');await db.query("update public.global_public_profiles set professional_public=false where profile_id=$1",[A])
 await role('anon');assert.equal((await db.query("select * from public.pro_get_public_portfolio('alice')")).rows.length,0)
 await db.exec('reset role');await db.query('delete from public.vibe_publications where id=$1',[P])
 await role('authenticated',A);assert.equal((await db.query("select publication_id from public.pro_professional_portfolio where is_public")).rows[0].publication_id,null)
 console.log('Portfolio isolated PostgreSQL RLS and visibility tests passed.')
}finally{await db.close()}
