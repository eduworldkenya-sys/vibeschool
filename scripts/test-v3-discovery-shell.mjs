import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const binding=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-binding.js',import.meta.url),'utf8');
const shellHtml=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8');
const sourceLoader=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-source.ts',import.meta.url),'utf8');
const routeSource=readFileSync(new URL('../app/onlineteacherv3/route.ts',import.meta.url),'utf8');
const id='00000000-0000-4000-8000-000000000001';
function response(status,body){return {status,ok:status>=200&&status<300,json:async()=>body}}
function harness(fetcher=async()=>response(200,{ok:true,items:[]})){
 const h={user:{id},route:'market',zoneTab:'For you',query:'',urls:[],renders:0,alerts:[],fetch:fetcher,
  location:{assign(href){h.urls.push(href)}},renderProduct(){h.renders++},toast(x){h.alerts.push(x)},
  E(x){return String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')},
  B(label,icon,action,variant=''){return '<button data-do="'+action+'" class="'+variant+'">'+label+'</button>'},I(){return ''},
  title(label){return '<h1>'+label+'</h1>'},empty(label,description='',action=''){return '<div class="p-empty"><strong>'+label+'</strong>'+description+action+'</div>'},
  section(label,description,content,action=''){return '<section><h2>'+label+'</h2>'+content+action+'</section>'},
  hubGrid(items){return '<div class="hub-grid">'+items.join('')+'</div>'},zoneTabs(){return '<nav></nav>'},hero(){return '<div class="hero">VibeClass</div>'},
  hubZone(){return 'legacy samples'},hubHome(){return 'legacy home'},peopleGrid(){return 'legacy creators'},proFeed(){return 'legacy feed'},adFeed(){return 'legacy sponsored'},adTrack(){return 'legacy tracking'},hubAction(){return false}};
 vm.createContext(h);vm.runInContext(binding,h);return h;
}
test('exact For You, Home, Following, Live and People bindings replace local samples and ads',()=>{
 assert.match(binding,/const v3DiscoveryBaseHubZone=hubZone/);
 assert.match(binding,/hubHome=function/);
 assert.match(binding,/peopleGrid=function/);
 const h=harness();
 assert.match(h.hubZone(),/Loading/);
 assert.equal(h.adFeed(), '');
 h.zoneTab='People';assert.match(h.peopleGrid(),/Loading/);
 h.zoneTab='For you';assert.match(h.hubHome(),/Live now/);
 assert.doesNotMatch(h.hubHome(),/legacy|upcoming|record:/i);
});
test('For You loads canonical published items, escapes text and opens only canonical readers',async()=>{
 const item={id,kind:'article',title:'<real lesson>',description:'Safe text',publishedAt:'2026-12-02T00:00:00Z',readHref:'/ignored'};
 const h=harness(async(url,opts)=>{assert.match(url,/\/api\/pro-publishing\?action=discover/);assert.equal(opts.cache,'no-store');return response(200,{ok:true,items:[item]})});
 h.hubZone();await new Promise(setImmediate);const html=h.hubZone();
 assert.match(html,/&lt;real lesson&gt;/);assert.doesNotMatch(html,/legacy sponsored|ignored/);
 assert.equal(h.hubAction('hub-discovery','open:article:'+id),true);assert.equal(h.urls.at(-1),'/global/read/publication/'+id);
});
test('Following shows signed-out, empty, loading, error and retry states without local fallback',async()=>{
 let calls=0;const h=harness(async url=>{calls++;assert.match(url,/view=following/);if(calls===1)return response(401,{ok:false});if(calls===2)return response(503,{ok:false});return response(200,{ok:true,items:[]})});
 h.user=null;h.zoneTab='Following';h.hubZone();await new Promise(setImmediate);assert.match(h.hubZone(),/Sign in/);
 h.user={id};h.hubZone();await new Promise(setImmediate);assert.match(h.hubZone(),/unavailable/);
 h.hubAction('hub-discovery','retry:following');await new Promise(setImmediate);assert.match(h.hubZone(),/No publications from people you follow/);
});
test('live discovery uses the isolated VibeClass endpoint and joins with the canonical session id',async()=>{
 const h=harness(async url=>{assert.match(url,/view=live/);return response(200,{ok:true,items:[{id,title:'Actual lesson',teacherName:'Teacher'}]})});
 h.zoneTab='Live';h.hubZone();await new Promise(setImmediate);assert.match(h.hubZone(),/Actual lesson/);
 h.hubAction('hub-discovery','join:'+id);assert.equal(h.urls.at(-1),'/onlineteacherv1/join?room='+id);
});
test('people cards and follows use the canonical professional API',async()=>{
 const h=harness(async(url,opts)=>opts?.method==='POST'?response(200,{ok:true}):response(200,{ok:true,people:[{username:'teacher_1',display_name:'Real Teacher',headline:'Maths',is_following:false}] }));
 h.zoneTab='People';h.peopleGrid();await new Promise(setImmediate);assert.match(h.peopleGrid(),/Real Teacher/);
 h.hubAction('hub-discovery','follow:teacher_1');await new Promise(setImmediate);
 assert.equal(h.alerts.length,0);assert.ok(h.renders>0);
});
test('source adapter composes after Publishing without touching HTML or increasing script count',()=>{
 assert.match(routeSource,/bindV3DiscoveryShell\(bindV3SchedulingShell\(bindV3CommunitiesShell\(bindV3CreatorShell\(source\)\)\)\)/);
 assert.match(sourceLoader,/discovery-shell-binding\.js/);
 const anchor="if(location.hash==='#companion')uOpen('companion');";
 assert.equal(shellHtml.split(anchor).length,2);
 assert.doesNotMatch(binding,/<\/script/i);
 const bound=shellHtml.replace(anchor,()=>binding+'\n;\n'+anchor);
 const scripts=html=>[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(x=>x[1]);
 assert.equal(scripts(bound).length,scripts(shellHtml).length);
 for(const script of scripts(bound))new vm.Script(script);
});
test('route follows only canonical active follows and eligible free publications',()=>{
 const api=readFileSync(new URL('../app/api/onlineteacherv3/discovery/route.ts',import.meta.url),'utf8');
 assert.match(api,/global_profile_follows/);
 assert.match(api,/status','published/);
 assert.match(api,/status','approved/);
 assert.match(api,/cbc_aligned',false/);
 assert.match(api,/pricing->>type','free/);
 assert.match(api,/vibe_live_command/);
 assert.doesNotMatch(api,new RegExp('\\bas\\s+'+'any\\b'));
 assert.doesNotMatch(api,/service[_-]?role|personaliz|adFeed/i);
});
