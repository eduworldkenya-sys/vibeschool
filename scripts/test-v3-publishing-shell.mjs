import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {bindV3AdultVerificationShell} from '../lib/onlineteacherv3/adult-verification-shell-source.ts';
import {bindV3CommunitiesShell} from '../lib/onlineteacherv3/communities-shell-source.ts';
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts';
import {bindV3DiscoveryShell} from '../lib/onlineteacherv3/discovery-shell-source.ts';
import {bindV3PersonalShell} from '../lib/onlineteacherv3/personal-shell-source.ts';
import {bindV3SchedulingShell} from '../lib/onlineteacherv3/scheduling-shell-source.ts';
const code=readFileSync(new URL('../lib/onlineteacherv3/publishing-shell-binding.js',import.meta.url),'utf8');
const ID='00000000-0000-4000-8000-000000000001';
function shell(fetcher=async()=>({ok:true,status:200,json:async()=>({ok:true,items:[]})})){
 const styles=[];
 const h={document:{createElement:()=>({}),head:{append:style=>styles.push(style.textContent)}},styles,user:{id:ID},route:'me',hubState:{minis:[],pods:[]},own:()=>true,miniCard:x=>x.title,podCard:x=>x.title,
  hubGrid:xs=>xs.join(''),empty:(a,b,c='')=>a+b+c,section:(a,b,c,d='')=>a+c+d,B:(a,b,c)=>a+':'+c,
  E:x=>String(x).replaceAll('<','&lt;'),I:()=>'',D:{open:false,close(){},querySelector:()=>null},
  location:{assign:href=>h.urls.push(href)},urls:[],errors:[],toast:x=>h.errors.push(x),fetch:fetcher,renderProduct:()=>{},
  hubCreate:()=>{},hubMe:()=>'<span><strong>0</strong> Posts</span>My contentNo postsCreate:hub-create',
  openHubItem:()=>{},hubAction:()=>false,findItem:()=>null,go:next=>{h.route=next},actor:()=>h.user?.id||'@guest',title:a=>a,URLSearchParams};
 vm.createContext(h);vm.runInContext(code,h);return h;
}
test('pilot hides deferred creation and guards direct dispatch without removing readers',()=>{
 const h=shell();
 for(const [cmd,val] of [['hub-new-mini',''],['hub-start-pod',''],['hub-new-pod',''],['hub-publish','minis'],['hub-publish','pods'],['hub-publishing','create:ebook'],['hub-publishing','create:guide'],['hub-publishing','create:article'],['hub-publishing','create:video']]){
  assert.equal(h.hubAction(cmd,val),true);
  assert.match(h.errors.at(-1),/temporarily unavailable/);
 }
 assert.deepEqual(h.urls,[]);
 assert.match(h.styles[0],/hub-publishing:create:/);
 assert.match(h.styles[0],/ad-manage/);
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


test('production loader composes all approved adapters in order and preserves inline-script CSP hashes',()=>{
 const source=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8');
 const route=readFileSync(new URL('../app/onlineteacherv3/route.ts',import.meta.url),'utf8');
 const loader=readFileSync(new URL('../lib/onlineteacherv3/creator-shell-source.ts',import.meta.url),'utf8');
 assert.match(loader,/publishing-shell-binding\.js/);
 assert.match(loader,/const body=\[mic,inline,binding,archive,materialModel,materialShell,portableShell,publishing\]/);
 assert.match(route,/if\s*\(hashes\.length\s*!==\s*5\)/);
 const anchor="if(location.hash==='#companion')uOpen('companion');";
 assert.equal(source.split(anchor).length,2);
 const account={id:ID,name:'Publishing contract fixture',handle:'@fixture'};
 const bootstrap='<script>window.__v3Account='+JSON.stringify(account)+';window.__v3Scope="vibe-v3:"+window.__v3Account.id+":";</script>';
 const bound=bindV3AdultVerificationShell(bindV3PersonalShell(bindV3DiscoveryShell(bindV3SchedulingShell(bindV3CommunitiesShell(bindV3CreatorShell(source)))))).replace('</head>',()=>bootstrap+'</head>');
 const scripts=html=>[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]);
 const originalScripts=scripts(source),composedScripts=scripts(bound);
 assert.equal(composedScripts.length,originalScripts.length+1,'production shell adapters preserve the approved script count and add only the account bootstrap');
 assert.equal(composedScripts.length,5,'the exact production composition satisfies its five-script CSP contract');
 assert.notEqual(originalScripts.findIndex(script=>script.includes(anchor)),-1,'the approved creator-tools shell script exists before composition');
 const composedIndex=composedScripts.findIndex(script=>script.includes(anchor));
 assert.notEqual(composedIndex,-1,'the approved creator-tools shell script remains after composition');
 const composed=composedScripts[composedIndex];
 const adapterMarkers=['class MicController','const CREATOR_PROTOCOL=','let creatorController=null','let v3Archive=null','const v3VisualPrefix=','let v3MaterialId=null','function v3PortableImportModal(','const v3PublicationKinds='];
 const adapterPositions=adapterMarkers.map(marker=>composed.indexOf(marker));
 assert.ok(adapterPositions.every(position=>position>=0),'every canonical adapter is present in the composed script');
 assert.deepEqual(adapterPositions,[...adapterPositions].sort((a,b)=>a-b),'canonical adapters retain their required composition order');
 for(const script of composedScripts)new vm.Script(script);
 const cspHashes=composedScripts.map(script=>"'sha256-"+createHash('sha256').update(script).digest('base64')+"'");
 const scriptDirective="script-src "+cspHashes.join(' ');
 assert.equal((scriptDirective.match(/sha256-/g)||[]).length,composedScripts.length,'CSP hash count matches the composed inline scripts');
 assert.match(route,/createHash\('sha256'\)\.update\(match\[1\]\)\.digest\('base64'\)/,'production hashes each final composed script body');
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

test('creator opportunities render canonical counts, range comparisons and unavailable states',async()=>{
 const requests=[];
 const h=shell(async url=>{requests.push(url);return {ok:true,json:async()=>({ok:true,metrics:{snapshot:{published_minis:0,published_teaching_opportunities:2,followers:3},current:{publication_views:5},previous:{publication_views:1},series:[],top_publications:[{title:'<script>',views:5,saves:2}],top_minis:[]}})}});
 h.go('earn');await new Promise(resolve=>setImmediate(resolve));
 const html=h.hubEarnings();
 assert.match(html,/My published Minis<\/small><strong>0/);
 assert.match(html,/My episodes<\/small><strong>Unavailable/);
 assert.match(html,/Sessions hosted<\/small><strong>Unavailable/);
 assert.match(html,/Published opportunities<\/small><strong>2/);
 assert.match(html,/Publication views<\/small><strong>5<\/strong><p>Previous: 1/);
 assert.match(html,/Top publications by recorded views/);
 assert.ok(html.includes('&lt;script>'));
 assert.ok(!html.includes('<script>'));
 assert.match(html,/No eligible published content yet/);
 assert.match(requests[0],/creator-metrics\?from=/);
 h.hubAction('hub-analytics','7');await new Promise(resolve=>setImmediate(resolve));
 assert.match(h.hubEarnings(),/Selected: 7 days/);
});
