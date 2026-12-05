import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {KINDS,publicationMarker,publicationKind,publicPublication,draftInput,readerPath,youtubeVideoId,youtubeWatchUrl,youtubeEmbedUrl,searchText} from '../lib/pro-publishing/contract.mjs'
const id='00000000-0000-4000-8000-000000000001',yt='dQw4w9WgXcQ'
const row={id,format:'ebook',pricing:{type:'free'},tags:['vibepro_ebook'],cbc_aligned:false,cbc_grade:null,cbc_subject:null,status:'published'}
test('canonical types and private draft/public scope',()=>{
 assert.deepEqual(KINDS,{ebook:'ebook',guide:'vibepress',article:'vibepress',video:'vibepress'})
 assert.equal(publicationKind(row),'ebook')
 assert.equal(publicPublication(row),true)
 for(const bad of [{cbc_aligned:true},{cbc_grade:'grade4'},{cbc_subject:'math'},{pricing:{type:'paid'}},{tags:[]},{tags:['vibepro_ebook','vibepro_guide']},{format:'vibetextbook'}])assert.equal(publicationKind({...row,...bad}),null)
 assert.equal(publicPublication({...row,status:'draft'}),false)
 assert.equal(readerPath('mini',id),'/mini/'+id)
 assert.equal(readerPath('guide',id),'/global/read/publication/'+id)
 assert.throws(()=>readerPath('ebook','../private'))
 assert.throws(()=>publicationMarker('textbook'))
})
test('YouTube only: canonical links and safe embedding',()=>{
 for(const url of ['https://youtu.be/'+yt+'?si=abc','https://www.youtube.com/watch?v='+yt+'&t=2','https://youtube.com/shorts/'+yt,'https://m.youtube.com/live/'+yt,'https://www.youtube-nocookie.com/embed/'+yt]){
  assert.equal(youtubeVideoId(url),yt);assert.equal(youtubeEmbedUrl(url),'https://www.youtube-nocookie.com/embed/'+yt)
 }
 for(const url of ['javascript:alert(1)','http://youtube.com/watch?v='+yt,'https://youtube.com.evil.com/watch?v='+yt,'https://youtube.com@evil.com/watch?v='+yt,'https://evil.com@youtube.com/watch?v='+yt,'https://youtube.com/watch?v='+yt+'&v='+yt,'https://youtu.be/'+yt+'/x','https://youtube.com:444/watch?v='+yt,'https://youtube.com/playlist?list=abc','https://www.youtube.com/watch?v=short'])assert.equal(youtubeVideoId(url),null,url)
 assert.equal(youtubeWatchUrl('https://youtu.be/'+yt),'https://www.youtube.com/watch?v='+yt)
})
test('draft validation ignores client ownership, school, price and status',()=>{
 assert.deepEqual(draftInput({id,kind:'video',title:' A guide ',video:'https://youtu.be/'+yt,author_id:'spoof',status:'published',pricing:{type:'paid'},cbc_grade:'grade4'}),{id,kind:'video',title:'A guide',description:'',video:'https://www.youtube.com/watch?v='+yt})
 assert.throws(()=>draftInput({id,kind:'video',title:'a',video:'https://evil.com/video'}))
 assert.throws(()=>draftInput({id,kind:'textbook',title:'a'}))
 assert.equal(searchText('  Kenya),or(status.eq.draft)  '),'Kenya or status eq draft')
})
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
test('server uses owner verification, canonical storage/reader and no direct release transition',()=>{
 const api=read('app/api/pro-publishing/route.ts'),server=read('lib/pro-publishing/server.ts'),editor=read('app/onlineteacherv3/publishing/edit/[id]/page.tsx'),mini=read('app/onlineteacherv3/publishing/minis/page.tsx')
 assert.match(api,/req.headers.get\('origin'\)!==req.nextUrl.origin/);assert.match(api,/private, no-store/)
 assert.match(server,/readV3Account\(db\)/);assert.match(server,/account.id!==expected/)
 assert.match(server,/publicClient\(\)/);assert.match(server,/minisPublicEnabled\(\)/)
 assert.match(server,/toggle_publication_save/);assert.match(server,/vibepress_create_revision/)
 assert.match(server,/publicationDraftToInsert/);assert.match(editor,/PublicationEditor/)
 assert.match(mini,/MiniLiveExplore/);assert.doesNotMatch(server,/service_role|SUPABASE_SERVICE_ROLE_KEY|status:\s*['"]published['"]/)
})
test('canonical editor Pro scope is opt-in; YouTube uses explicit play and no arbitrary iframe',()=>{
 const editor=read('components/global/publish/PublicationEditor.tsx'),setup=read('components/global/publish/PublicationSetupDrawer.tsx'),video=read('lib/pro-publishing/YouTubePublicationVideo.tsx'),renderer=read('components/global/publish/ContentBlockEditor.tsx')
 assert.match(editor,/if\(!proKind\)\{updateCanonicalPublication\(patch\);return\}/)
 assert.match(editor,/pricing:\{type:'free'\}/);assert.match(setup,/!freeOnly &&/)
 assert.match(video,/loaded===src\?<iframe/);assert.match(video,/youtubeEmbedUrl\(url\)/);assert.match(renderer,/label==='Video'&&youtubeVideoId\(url\)/)
})

test('Pro uses role-neutral Mini drafts, owner revision and desired-state saves',()=>{
 const mini=read('app/onlineteacherv3/publishing/minis/page.tsx'),actions=read('lib/minis/actions.ts'),composer=read('components/public/MiniLiveExplore.tsx'),server=read('lib/pro-publishing/server.ts')
 assert.match(mini,/proOwner=\{account.id\}/);assert.doesNotMatch(mini,/MINI_TEACHER_PHOTO_POSTING_ENABLED/)
 assert.match(actions,/mini_update_pro_draft/);assert.match(actions,/mini_unpublish_pro/);assert.match(actions,/if\(saveDraft\)return/)
 assert.match(composer,/openProDraft/);assert.match(composer,/Save draft/);assert.match(server,/p_saved:body.saved/)
 assert.match(server,/rpc\('unpublish_publication'/)
})

// Direct/shared readers and referrer-suppressed V3 navigation recover to the
// public product, while ordinary same-origin legacy reader history still works.
import { publicationReturnAction } from '../lib/read/publication-navigation.mjs'
test('publication recovery never follows an external history entry',()=>{
 const origin='https://vibeschool.co.ke'
 assert.equal(publicationReturnAction('',origin,3),'home')
 assert.equal(publicationReturnAction(origin+'/vibeschool/publishing',origin,2),'back')
 assert.equal(publicationReturnAction(origin+'/learn',origin,2),'back')
 assert.equal(publicationReturnAction(origin+'/learn',origin,1),'home')
 for(const ref of ['https://example.com/','https://vibeschool.co.ke.evil.test/','javascript:alert(1)','not a url'])assert.equal(publicationReturnAction(ref,origin,2),'home')
 const reader=read('app/global/read/publication/[id]/page.tsx')
 assert.doesNotMatch(reader,/router\.push\('\/global'\)/)
 assert.match(reader,/onClick=\{returnToSource\}/)
 assert.match(reader,/setRetry\(value => value \+ 1\)/)
 assert.match(reader,/if \(pe\) throw pe/)
 assert.match(reader,/if \(chapterError\) throw chapterError/)
 assert.match(reader,/\.eq\('status', 'published'\)/)
 assert.match(reader,/router\.replace\(storyLandingHref\(id\)\)/)
})

test('publication reader provides real chapter navigation and hides unavailable purchase action',()=>{
 const reader=read('app/global/read/publication/[id]/page.tsx')
 const css=read('app/global/read/publication/[id]/PublicationReader.module.css')
 assert.match(reader,/aria-current=\{idx === activeIndex \? 'step'/)
 assert.match(reader,/onClick=\{\(\) => selectChapter\(idx\)\}/)
 assert.match(reader,/headingRef\.current\?\.focus\(\)/)
 assert.match(reader,/index < 0 \|\| index >= chapters\.length/)
 assert.match(reader,/canReadChapter\(activeChapter\) \?/)
 assert.match(reader,/readOnly=\{true\}/)
 assert.match(reader,/Purchasing is not available in this reader/)
 assert.doesNotMatch(reader,/Unlock via M-Pesa/)
 assert.match(reader,/router\.replace\('\/read\/textbook\//)
 assert.match(reader,/router\.replace\(storyLandingHref\(id\)\)/)
 assert.match(css,/min-height: 44px/)
 assert.match(css,/--publication-accent: #0755ef/)
 assert.match(css,/prefers-reduced-motion/)
})
