import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(new URL('../lib/onlineteacherv3/publishing-shell-binding.js',import.meta.url),'utf8');
const ID='00000000-0000-4000-8000-000000000001';
function shell(fetcher=async()=>({ok:true,status:200,json:async()=>({ok:true,items:[]})})){
 const h={user:{id:ID},route:'me',hubState:{minis:[],pods:[]},own:()=>true,miniCard:x=>x.title,podCard:x=>x.title,
  hubGrid:xs=>xs.join(''),empty:(a,b,c='')=>a+b+c,section:(a,b,c,d='')=>a+c+d,B:(a,b,c)=>a+':'+c,
  E:x=>String(x).replaceAll('<','&lt;'),I:()=>'',D:{open:false,close(){},querySelector:()=>null},
  location:{assign:href=>h.urls.push(href)},urls:[],errors:[],toast:x=>h.errors.push(x),fetch:fetcher,renderProduct:()=>{},
  hubCreate:()=>{},hubMe:()=>'<span><strong>0</strong> Posts</span>My contentNo postsCreate:hub-create',
  openHubItem:()=>{},hubAction:()=>false,findItem:()=>null};
 vm.createContext(h);vm.runInContext(code,h);return h;
}
test('create controls route to canonical free editors and reject unknown types',()=>{
 const h=shell();
 for(const [k,p] of Object.entries({mini:'/minis?view=create',ebook:'?create=ebook',guide:'?create=guide',article:'?create=article',video:'?create=video'})){
  assert.equal(h.hubAction('hub-publishing','create:'+k),true);assert.equal(h.urls.at(-1),'/onlineteacherv3/publishing'+p);
 }
 h.hubAction('hub-publishing','create:paid');assert.equal(h.errors.at(-1),'Publication unavailable.');
 h.hubAction('hub-publish','minis');assert.equal(h.urls.at(-1),'/onlineteacherv3/publishing/minis?view=create');
});
test('readers reject fabricated IDs and ownership is not inferred from UI',()=>{
 const h=shell();h.openHubItem('minis','demo');assert.equal(h.urls.length,0);
 h.openHubItem('minis',ID);assert.equal(h.urls.at(-1),'/mini/'+ID);
 h.hubAction('hub-publishing','edit:ebook:'+ID);assert.equal(h.errors.at(-1),'Publication unavailable.');
 h.hubAction('hub-publishing','read:article:'+ID);assert.equal(h.urls.at(-1),'/global/read/publication/'+ID);
});
test('mine uses canonical server list and escapes title, never falls back to local samples',async()=>{
 const h=shell(async(url,opts)=>{assert.equal(url,'/api/pro-publishing?action=mine');assert.equal(opts.cache,'no-store');return {ok:true,status:200,json:async()=>({ok:true,items:[{id:ID,kind:'ebook',title:'<unsafe>',status:'draft'},{id:'fake',kind:'mini',title:'Fabricated',status:'approved'}]})}});
 await h.v3PublicationLoadMine();
 const markup=h.v3PublicationMineMarkup();assert.match(markup,/&lt;unsafe>/);assert.doesNotMatch(markup,/Fabricated/);
 h.hubAction('hub-publishing','edit:ebook:'+ID);assert.equal(h.urls.at(-1),'/onlineteacherv3/publishing/edit/'+ID);
});
test('failure and unauthorized are distinct, retry recovers',async()=>{
 let n=0;const h=shell(async()=>{n++;if(n===1)return {ok:false,status:503};if(n===2)return {ok:false,status:401};return {ok:true,status:200,json:async()=>({ok:true,items:[]})}});
 await h.v3PublicationLoadMine();assert.match(h.v3PublicationMineMarkup(),/unavailable/);
 await h.v3PublicationLoadMine(true);assert.match(h.v3PublicationMineMarkup(),/Sign-in required/);
 await h.v3PublicationLoadMine(true);assert.match(h.v3PublicationMineMarkup(),/No publications/);
});
test('stale account responses cannot populate another account',async()=>{
 let resolve;const h=shell(()=>new Promise(r=>resolve=r));const pending=h.v3PublicationLoadMine();h.user={id:'new-owner'};
 resolve({ok:true,status:200,json:async()=>({ok:true,items:[{id:ID,kind:'ebook',title:'Private',status:'draft'}]})});await pending;
 assert.doesNotMatch(h.v3PublicationMineMarkup(),/Private/);
});


test('production loader inserts the isolated adapter into the exact existing shell script, preserving CSP script count',()=>{
 const source=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8');
 const loader=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-source.ts',import.meta.url),'utf8');
 assert.match(loader,/publishing-shell-binding\.js/);assert.match(loader,/\[mic,inline,binding,publishing\]/);
 const anchor="if(location.hash==='#companion')uOpen('companion');";
 assert.equal(source.split(anchor).length,2);assert.doesNotMatch(code,/<\/script/i);
 const bound=source.replace(anchor,()=>code+'\n;\n'+anchor);
 const scripts=html=>[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]);
 assert.equal(scripts(bound).length,scripts(source).length);
 for(const script of scripts(bound))new vm.Script(script);
});
test('the real Me template retains the profile and removes fabricated local posts',async()=>{
 const source=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8');
 const start=source.indexOf('function hubMe()');const end=source.indexOf('\nfunction ',start+1);
 assert.ok(start>=0&&end>start);
 const h=shell();h.title=(a,b,c)=>a+c;h.initials=()=>'';h.nm=()=> 'Real account';h.following=[];h.records=[];
 h.hubState.minis=[{title:'Prototype local post'}];
 vm.runInContext(source.slice(start,end),h);
 // Reinstall in a fresh lexical scope around the real template.
 vm.runInContext('(()=>{'+code+'})()',h);
 await new Promise(r=>setImmediate(r));const markup=h.hubMe();
 assert.match(markup,/Real account/);assert.doesNotMatch(markup,/Prototype local post|\d+<\/strong> Posts/);assert.match(markup,/Manage:hub-publishing:mine/);
});
