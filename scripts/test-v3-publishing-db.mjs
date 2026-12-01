import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
let PGlite
try{({PGlite}=await import('@electric-sql/pglite'))}catch{({PGlite}=require((process.env.PRO_PUBLISH_TEST_MODULES||'/tmp/pro-pub-test/node_modules')+'/@electric-sql/pglite'))}
const db=new PGlite()
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const owner=id(1),outsider=id(2),guide=id(3),chapter=id(4),school=id(5),legacy=id(6),book=id(7),bookChapter=id(8)
const src=readFileSync(new URL('../supabase/migrations/20260820070000_pilot_publication_release_governance.sql',import.meta.url),'utf8')
const start=src.indexOf('create or replace function public.publish_publication('),end=src.indexOf('revoke all on function public.publish_publication(uuid)',start)
assert.ok(start>=0&&end>start)
const canonical=src.slice(start,end)
const lifecycle=readFileSync(new URL('../supabase/migrations/20260808122458_fix_publication_lifecycle_order_and_blocks.sql',import.meta.url),'utf8')
const unpublish=lifecycle.slice(lifecycle.indexOf('create or replace function public.unpublish_publication('))
assert.ok(unpublish.startsWith('create or replace function'))
const migration=readFileSync(new URL('../supabase/migrations/20261201174642_vibepress_pro_free_release.sql',import.meta.url),'utf8')
try{
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;grant usage on schema auth to anon,authenticated,service_role;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.vibe_publications(id uuid primary key,author_id uuid not null,format text not null,title text,cbc_subject text,cbc_grade text,cbc_aligned boolean default false,pricing jsonb default '{"type":"free"}',tags text[] default '{}',status text default 'draft',published_at timestamptz,updated_at timestamptz default now());
 create table public.vibe_chapters(id uuid primary key,publication_id uuid references public.vibe_publications(id),number int default 1,status text default 'draft',blocks jsonb default '[]',published_at timestamptz,updated_at timestamptz default now());
 create table public.content_blocks(id uuid primary key,chapter_id uuid references public.vibe_chapters(id),publication_id uuid,status text default 'draft',updated_at timestamptz default now());
 create table public.publication_release_approvals(publication_id uuid primary key,status text,content_fingerprint text);
 create table public.publication_release_checks(publication_id uuid,status text);
 create table public.fixture_revisions(publication_id uuid,operation text);
 create table public.vibe_workspace_items(viewer_id uuid,publication_id uuid,item_type text,chapter_id uuid,payload jsonb);
 create unique index fixture_save_unique on public.vibe_workspace_items(viewer_id,publication_id) where item_type='publication_save';
 create function public.post_secondary_publication_visible(uuid) returns boolean language sql as $$select true$$;
 -- Disposable Mini fixture: existing identity clearance and scanner are represented
 -- by explicit fixtures, never used to approve real content.
 create function public.mini_creator_can_submit(uuid) returns boolean language sql as $$select $1 is not null$$;
 create function public.mini_active_account(uuid) returns boolean language sql as $$select $1 is not null$$;
 create table public.mini_lessons(id uuid primary key,creator_id uuid not null,title text,body text,subject text,tags text[],quiz_question text,quiz_options text[],quiz_correct smallint,quiz_explanation text,cover_path text,slide_deck jsonb,audio_path text,audio_sha256 text,status text,publication_method text,reviewed_at timestamptz,published_at timestamptz,moderation_note text,updated_at timestamptz default clock_timestamp());
 alter table public.mini_lessons enable row level security;
 grant select on public.mini_lessons to anon,authenticated;
 grant update(slide_deck) on public.mini_lessons to authenticated;
 create policy mini_owner_read on public.mini_lessons for select to authenticated using(creator_id=auth.uid());
 create policy mini_public_read on public.mini_lessons for select to anon,authenticated using(status='approved');
 create policy mini_owner_edit on public.mini_lessons for update to authenticated using(creator_id=auth.uid() and status in ('draft','pending')) with check(creator_id=auth.uid() and status in ('draft','pending'));
 create function public.mini_slide_deck_immutable() returns trigger language plpgsql as $$begin if old.slide_deck is distinct from new.slide_deck then raise exception 'immutable';end if;return new;end$$;
 create trigger fixture_mini_immutable before update on public.mini_lessons for each row execute function public.mini_slide_deck_immutable();
 create function public.fixture_mini_timestamp() returns trigger language plpgsql as $$begin new.updated_at=clock_timestamp();return new;end$$;
 create trigger fixture_mini_timestamp before update on public.mini_lessons for each row execute function public.fixture_mini_timestamp();
 create function public.hq_require_policy_enabled(product text,setting text) returns void language plpgsql as $$begin return;end$$;
 create function public.publication_release_fingerprint(p_id uuid) returns text language sql stable as $$select md5(title||':'||status) from public.vibe_publications where id=p_id$$;
 create function public.ce_capture_publication_revision(p_id uuid,p_operation text) returns void language sql as $$insert into public.fixture_revisions values(p_id,p_operation)$$;
 create function public.sync_vibelearn_textbook_index(p_id uuid) returns void language plpgsql as $$begin return;end$$;
 alter table public.vibe_publications enable row level security;alter table public.vibe_chapters enable row level security;
 grant select on public.vibe_publications,public.vibe_chapters to anon,authenticated;
 grant insert,update,delete on public.vibe_publications,public.vibe_chapters to authenticated;
 create policy owner_publication on public.vibe_publications for all to authenticated using(author_id=auth.uid()) with check(author_id=auth.uid());
 create policy public_publication on public.vibe_publications for select to anon,authenticated using(status='published');
 create policy owner_chapter on public.vibe_chapters for all to authenticated using(exists(select 1 from public.vibe_publications p where p.id=publication_id and p.author_id=auth.uid())) with check(exists(select 1 from public.vibe_publications p where p.id=publication_id and p.author_id=auth.uid()));
 create policy existing_ebook on public.vibe_chapters for select to anon,authenticated using(status='published' and exists(select 1 from public.vibe_publications p where p.id=publication_id and p.format='ebook' and p.status='published' and p.pricing->>'type'='free'));
 -- Existing live VibePress guard: public parent must not precede child updates.
 create function public.fixture_press_guard() returns trigger language plpgsql as $$begin if coalesce(current_setting('vibepress.revision_release',true),'')<>'on' and exists(select 1 from public.vibe_publications p where p.id=new.publication_id and p.format='vibepress' and p.status='published') then raise exception 'live press immutable';end if;return new;end$$;
 create trigger fixture_press_guard before update on public.vibe_chapters for each row execute function public.fixture_press_guard();
 `)
 await db.exec(canonical)
 await db.exec('revoke all on function public.publish_publication(uuid) from public,anon; grant execute on function public.publish_publication(uuid) to authenticated')
 await db.exec(unpublish)
 await db.exec('revoke all on function public.unpublish_publication(uuid) from public,anon; grant execute on function public.unpublish_publication(uuid) to authenticated')
 await db.exec(migration)
 const asUser=async(who,sql,params=[])=>{await db.query("select set_config('request.jwt.claim.sub',$1,false)",[who||'']);await db.exec('set role '+(who?'authenticated':'anon'));try{return await db.query(sql,params)}finally{await db.exec('reset role')}}
 const insert=async(pid,format,tags)=>asUser(owner,"insert into public.vibe_publications(id,author_id,format,title,tags) values($1,$2,$3,'General publication',$4)",[pid,owner,format,tags])
 await insert(guide,'vibepress',['vibepro_guide'])
 await asUser(owner,'insert into public.vibe_chapters(id,publication_id,blocks) values($1,$2,$3::jsonb)',[chapter,guide,JSON.stringify([{type:'paragraph',content:'General guide'}])])
 assert.equal((await asUser(outsider,'select id from public.vibe_publications where id=$1',[guide])).rows.length,0)
 assert.equal((await asUser(null,'select id from public.vibe_chapters where id=$1',[chapter])).rows.length,0)
 await assert.rejects(asUser(owner,"update public.vibe_publications set status='published' where id=$1",[guide]),/canonical reviewed/)
 await assert.rejects(asUser(owner,"update public.vibe_publications set pricing='{\"type\":\"paid\"}' where id=$1",[guide]),/Invalid free general/)
 await assert.rejects(asUser(owner,"update public.vibe_publications set cbc_grade='grade4' where id=$1",[guide]),/Invalid free general/)
 await assert.rejects(asUser(owner,'select * from public.publish_publication($1)',[guide]),/approval_required/)
 await db.query("insert into public.publication_release_approvals values($1,'approved','stale')",[guide])
 await assert.rejects(asUser(owner,'select * from public.publish_publication($1)',[guide]),/approval_stale/)
 await db.query("update public.publication_release_approvals set content_fingerprint=public.publication_release_fingerprint($1) where publication_id=$1",[guide])
 await db.query("insert into public.publication_release_checks values($1,'fail')",[guide])
 await assert.rejects(asUser(owner,'select * from public.publish_publication($1)',[guide]),/checks_not_green/)
 await db.query("delete from public.publication_release_checks where publication_id=$1",[guide])
 await assert.rejects(asUser(outsider,'select * from public.publish_publication($1)',[guide]),/Not authorized/)
 const result=await asUser(owner,'select * from public.publish_publication($1)',[guide])
 assert.equal(result.rows[0].operation,'published')
 assert.equal((await asUser(null,'select id from public.vibe_chapters where id=$1',[chapter])).rows.length,1)
 await assert.rejects(asUser(owner,"update public.vibe_chapters set blocks='[]' where id=$1",[chapter]),/immutable|governed revision/)
 await assert.rejects(asUser(owner,"update public.vibe_publications set tags='{}' where id=$1",[guide]),/canonical reviewed/)
 const save=async(who,desired)=>asUser(who,'select public.toggle_publication_save($1,$2) as result',[guide,desired])
 assert.equal((await save(outsider,true)).rows[0].result.saved,true)
 await save(outsider,true)
 assert.equal((await db.query('select count(*)::int n from public.vibe_workspace_items where viewer_id=$1',[outsider])).rows[0].n,1)
 await save(owner,false)
 assert.equal((await db.query('select count(*)::int n from public.vibe_workspace_items where viewer_id=$1',[outsider])).rows[0].n,1)
 await save(outsider,false);await save(outsider,false)
 assert.equal((await db.query('select count(*)::int n from public.vibe_workspace_items')).rows[0].n,0)
 await assert.rejects(asUser(outsider,'select * from public.unpublish_publication($1)',[guide]),/Not authorized|Only the author/)
 await asUser(owner,'select * from public.unpublish_publication($1)',[guide])
 assert.equal((await asUser(owner,'select status from public.vibe_publications where id=$1',[guide])).rows[0].status,'draft')
 assert.equal((await asUser(null,'select id from public.vibe_publications where id=$1',[guide])).rows.length,0)
 assert.equal((await asUser(null,'select id from public.vibe_chapters where id=$1',[chapter])).rows.length,0)
 await asUser(owner,"update public.vibe_publications set title='Edited privately' where id=$1",[guide])
 await assert.rejects(asUser(owner,'select * from public.publish_publication($1)',[guide]),/approval_stale/)
 const mini=id(9)
 await db.query("insert into public.mini_lessons(id,creator_id,title,body,status,slide_deck) values($1,$2,'Private Mini','Original private explanation','draft','[]')",[mini,owner])
 const miniRev=async()=> (await db.query('select updated_at::text revision from public.mini_lessons where id=$1',[mini])).rows[0].revision
 const rev=await miniRev()
 const content={title:'Edited private Mini',body:'An edited explanation with sufficient detail.',subject:'General',tags:['general'],quiz_options:[],slide_deck:[{title:'Slide one'}]}
 const update=(who,revision,submit)=>asUser(who,'select public.mini_update_pro_draft($1,$2,$3::jsonb,$4)',[mini,revision,JSON.stringify(content),submit])
 await assert.rejects(update(null,rev,false),/permission denied/)
 await assert.rejects(update(outsider,rev,false),/Private draft changed/)
 await assert.rejects(asUser(owner,"update public.mini_lessons set slide_deck='[1]' where id=$1",[mini]),/immutable/)
 await update(owner,rev,false)
 await assert.rejects(update(owner,rev,false),/Private draft changed/)
 assert.equal((await asUser(null,'select id from public.mini_lessons where id=$1',[mini])).rows.length,0)
 await update(owner,await miniRev(),true)
 assert.equal((await asUser(owner,'select status from public.mini_lessons where id=$1',[mini])).rows[0].status,'pending')
 assert.equal((await asUser(null,'select id from public.mini_lessons where id=$1',[mini])).rows.length,0)
 // Simulate ONLY the existing scanner's approval in this disposable database.
 await db.query("update public.mini_lessons set status='approved' where id=$1",[mini])
 assert.equal((await asUser(null,'select id from public.mini_lessons where id=$1',[mini])).rows.length,1)
 const liveRev=await miniRev()
 await assert.rejects(update(owner,liveRev,false),/Private draft changed/)
 assert.equal((await asUser(outsider,'select public.mini_unpublish_pro($1,$2) as ok',[mini,liveRev])).rows[0].ok,false)
 assert.equal((await asUser(owner,'select public.mini_unpublish_pro($1,$2) as ok',[mini,liveRev])).rows[0].ok,true)
 assert.equal((await asUser(null,'select id from public.mini_lessons where id=$1',[mini])).rows.length,0)
 await insert(legacy,'vibepress',[])
 await assert.rejects(asUser(owner,'select * from public.publish_publication($1)',[legacy]),/not supported/)
 await assert.rejects(insert(school,'vibetextbook',['vibepro_guide']),/Invalid free general/)
 await insert(book,'ebook',['vibepro_ebook'])
 await asUser(owner,'insert into public.vibe_chapters(id,publication_id) values($1,$2)',[bookChapter,book])
 await db.query("insert into public.publication_release_approvals values($1,'approved',public.publication_release_fingerprint($1))",[book])
 await asUser(owner,'select * from public.publish_publication($1)',[book])
 assert.equal((await asUser(null,'select id from public.vibe_chapters where id=$1',[bookChapter])).rows.length,1)
 console.log('PASS: canonical release SQL, owner and outsider, required/stale/failed approval, direct release denied, free general VibePress public read, immutable live content and existing eBook release; disposable database only.')
}finally{await db.close()}
