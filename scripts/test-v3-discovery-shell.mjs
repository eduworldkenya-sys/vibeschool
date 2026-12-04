import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {KINDS,publicationMarker,searchText} from '../lib/pro-publishing/contract.mjs';
import {classroomJoinHref} from '../lib/live/v3-join-route.mjs';

const binding=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-binding.js',import.meta.url),'utf8');
const shellHtml=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8');
const sourceLoader=readFileSync(new URL('../lib/onlineteacherv3/discovery-shell-source.ts',import.meta.url),'utf8');
const routeSource=readFileSync(new URL('../app/onlineteacherv3/route.ts',import.meta.url),'utf8');
const id='00000000-0000-4000-8000-000000000001';
function response(status,body){return {status,ok:status>=200&&status<300,json:async()=>body}}
function harness(fetcher=async()=>response(200,{ok:true,items:[]})){
 const h={timer:null,document:{visibilityState:'visible',addEventListener(){}},setInterval(fn,ms){assert.equal(ms,15000);h.timer=fn},user:{id},route:'market',zoneTab:'For you',query:'',urls:[],actions:[],renders:0,alerts:[],fetch:fetcher,doAction(action){h.actions.push(action)},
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
 h.hubAction('hub-discovery','join:'+id);assert.deepEqual(h.actions,['join:'+id]);assert.deepEqual(h.urls,[],'Internal discovery must use the existing compact Join Class action');
 h.hubAction('hub-discovery','join:not-a-room');assert.deepEqual(h.actions,['join:'+id],'Invalid room IDs must not open the popup');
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

test('Live search forwards the query and displays real admission states',async()=>{
 const statuses=[null,'pending','admitted','denied'];
 const items=statuses.map((waitingStatus,i)=>({id:'00000000-0000-4000-8000-00000000000'+(i+1),title:'Maths '+i,waitingStatus}));
 const h=harness(async url=>{assert.match(url,/view=live&q=algebra%20teacher/);return response(200,{ok:true,items})});
 h.zoneTab='Live';h.query='algebra teacher';h.hubZone();await new Promise(setImmediate);
 const html=h.hubZone();
 for(const label of ['Request to join','Check admission','Join class','Admission declined'])assert.ok(html.includes(label),label);
 assert.doesNotMatch(html,/Join live/);
});
test('visible refresh removes ended rooms, avoids overlapping requests and stops when hidden',async()=>{
 let calls=0,release;
 const h=harness(async()=>{calls++;if(calls===1)return response(200,{ok:true,items:[{id,title:'Live lesson'}]});if(calls===2)return new Promise(r=>{release=r});return response(503,{ok:false})});
 h.zoneTab='Live';h.hubZone();await new Promise(setImmediate);assert.match(h.hubZone(),/Live lesson/);
 h.document.visibilityState='hidden';h.timer();assert.equal(calls,1);
 h.document.visibilityState='visible';h.zoneTab='Minis';h.timer();assert.equal(calls,1);
 h.zoneTab='Live';h.timer();h.timer();assert.equal(calls,2);
 release(response(200,{ok:true,items:[]}));await new Promise(setImmediate);
 assert.match(h.hubZone(),/No live sessions right now/);assert.doesNotMatch(h.hubZone(),/Live lesson/);
 h.timer();await new Promise(setImmediate);assert.match(h.hubZone(),/unavailable/);
});
test('an account switch while parsing a discovery response never shows the old account data',async()=>{
 let finish;
 const h=harness(async()=>({status:200,ok:true,json:()=>new Promise(r=>{finish=r})}));
 h.zoneTab='Live';h.hubZone();await new Promise(setImmediate);
 h.user=null;finish({ok:true,items:[{id,title:'Old account lesson'}]});await new Promise(setImmediate);
 assert.doesNotMatch(h.hubZone(),/Old account lesson/);
});
test('sharing is limited to a current listing and uses the canonical V3 join link',async()=>{
 const h=harness(async()=>response(200,{ok:true,items:[{id,title:'Shareable class'}]}));
 const shares=[];h.navigator={share:async payload=>shares.push(payload.url)};
 h.zoneTab='Live';h.hubZone();await new Promise(setImmediate);
 h.hubAction('hub-discovery','share:00000000-0000-4000-8000-000000000099');await new Promise(setImmediate);
 assert.equal(shares.length,0);
 h.hubAction('hub-discovery','share:'+id);await new Promise(setImmediate);
 assert.deepEqual(shares,['https://vibeschool.co.ke/onlineteacherv3/join?room='+id]);
 h.hubAction('hub-discovery','profile:teacher_1');assert.equal(h.urls.at(-1),'/vibeschool/profile/teacher_1');
 h.user=null;h.hubAction('hub-discovery','share:'+id);await new Promise(setImmediate);assert.equal(shares.length,1);
});
test('actual discovery GET filters canonical eligible rooms and never grants guest classroom access',async()=>{
 const api=readFileSync(new URL('../app/api/onlineteacherv3/discovery/route.ts',import.meta.url),'utf8');
 const projection=readFileSync(new URL('../components/vibetutor/OnlineLiveDiscovery.ts',import.meta.url),'utf8');
 let caller={id},calls=0;
 const live={id,title:'Heart biology',mode:'open',status:'active',own:false,canJoin:true,teacherName:'Teacher',waitingStatus:'pending'};
 const rows=[live,{...live,id:'00000000-0000-4000-8000-000000000002',title:'Private biology',mode:'school'},{...live,id:'00000000-0000-4000-8000-000000000003',title:'Ended biology',status:'ended'},{...live,id:'00000000-0000-4000-8000-000000000004',title:'Mathematics'}];
 const h=vm.createContext({KINDS,publicationMarker,searchText,classroomJoinHref,NextResponse:{json:(body,opts)=>({body,...opts})},identityClient:async()=>({auth:{getUser:async()=>({data:{user:caller}})},rpc:async(name,payload)=>{if(name==='v3_public_live_rooms'){calls++;return {data:rows.filter(row=>row.mode==='open'&&row.status==='active'&&row.title.toLowerCase().includes(payload.p_query)).map(row=>({id:row.id,title:row.title,teacherName:row.teacherName,notes:'never return'}))}}assert.ok(caller,'guests must never call classroom command');assert.equal(name,'vibe_live_command');assert.equal(payload.p_action,'list');assert.equal(payload.p_payload.host,false);return {data:rows}}})});
 const executable=source=>stripTypeScriptTypes(source.replace(/^import .*$/gm,'').replace(/\bexport\s+(?=(?:async\s+)?(?:const|function|type)\b)/g,''));
 vm.runInContext(executable(projection)+'\n'+executable(api),h);
 const get=q=>h.GET({nextUrl:new URL('https://vibeschool.co.ke/api/onlineteacherv3/discovery?view=live&q='+encodeURIComponent(q))});
 const result=await get('biology');assert.equal(result.status,200);assert.equal(result.body.items.length,1);assert.equal(result.body.items[0].id,id);assert.equal(result.body.items[0].waitingStatus,'pending');assert.equal(result.headers['Cache-Control'],'private, no-store, max-age=0');
 const invalid=await get('x'.repeat(121));assert.equal(invalid.status,400);assert.equal(calls,1);
 caller=null;const guest=await get('biology');assert.equal(guest.status,200);assert.equal(calls,2);assert.equal(guest.body.items.length,1);assert.equal(guest.body.items[0].waitingStatus,null);assert.equal(guest.body.items[0].notes,undefined);
});
