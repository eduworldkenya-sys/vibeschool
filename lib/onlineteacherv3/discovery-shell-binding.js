// V3 discovery is read-only and delegates to canonical publishing, follow and VibeClass contracts.
const v3DiscoveryId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const v3DiscoveryUser=/^[a-z][a-z0-9_]{2,23}$/;
const v3DiscoveryStates=Object.create(null);
const v3LiveRefreshMs=15000;
function v3DiscoveryOwner(){return user?.id||'guest'}
function v3DiscoveryState(key){
 const owner=v3DiscoveryOwner();
 let state=v3DiscoveryStates[key];
 if(!state)state=v3DiscoveryStates[key]={owner,status:'idle',items:[],seq:0,signature:''};
 if(state.owner!==owner){state.owner=owner;state.status='idle';state.items=[];state.seq++;state.signature=''}
 return state;
}
function v3DiscoverySignature(key){
 const q=typeof query==='string'?query.trim():'';
 return ['following','live','people'].includes(key)?key+':'+q:key+':'+(key==='minis'?'mini':'all')+':'+q;
}
function v3DiscoverySafeItems(key,items){
 if(key==='people')return items.filter(x=>x&&typeof x.username==='string'&&v3DiscoveryUser.test(x.username)&&typeof x.display_name==='string'&&x.display_name.trim())
 if(key==='live')return items.filter(x=>x&&v3DiscoveryId.test(x.id)&&typeof x.title==='string'&&x.title.trim()).map(x=>({
  id:x.id,title:x.title,teacherName:typeof x.teacherName==='string'?x.teacherName:'',
  waitingStatus:['pending','admitted','denied'].includes(x.waitingStatus)?x.waitingStatus:null,
  href:'/onlineteacherv3/join?room='+encodeURIComponent(x.id)
 }))
 return items.filter(x=>x&&v3DiscoveryId.test(x.id)&&['mini','ebook','guide','article','video'].includes(x.kind)&&typeof x.title==='string'&&x.title.trim())
  .map(x=>({...x,readHref:x.kind==='mini'?'/mini/'+x.id:'/global/read/publication/'+x.id}))
  .sort((a,b)=>(Date.parse(b.publishedAt||'')||0)-(Date.parse(a.publishedAt||'')||0)||String(b.id).localeCompare(String(a.id)));
}
function v3DiscoveryUrl(key){
 const q=encodeURIComponent(typeof query==='string'?query.trim():'');
 if(key==='feed'||key==='minis')return '/api/pro-publishing?action=discover&kind='+(key==='minis'?'mini':'all')+'&offset=0&q='+q;
 if(key==='people')return '/api/onlineteacherv3/people?q='+q;
 if(key==='live')return '/api/onlineteacherv3/discovery?view=live&q='+q;
 return '/api/onlineteacherv3/discovery?view=following&offset=0&q='+q;
}
function v3DiscoveryVisible(key){
 if(key==='live')return route==='home'||route==='market'&&zoneTab==='Live';
 if(key==='feed')return route==='home'||route==='market'&&zoneTab==='For you';
 if(key==='minis')return route==='market'&&zoneTab==='Minis';
 if(key==='following')return route==='market'&&zoneTab==='Following';
 return key==='people'&&route==='market'&&zoneTab==='People';
}
function v3DiscoveryLoad(key,force=false){
 const state=v3DiscoveryState(key),signature=v3DiscoverySignature(key),owner=v3DiscoveryOwner();
 if(state.signature!==signature){state.signature=signature;state.status='idle';state.items=[];state.seq++}
 if(!force&&state.status!=='idle')return;
 const seq=++state.seq;
 state.status='loading';state.items=[];
 void (async()=>{
  const controller=typeof AbortController==='function'?new AbortController():null;
  const timeout=controller&&typeof setTimeout==='function'?setTimeout(()=>controller.abort(),10000):null;
  try{
   const response=await fetch(v3DiscoveryUrl(key),{credentials:'same-origin',cache:'no-store',...(controller?{signal:controller.signal}:{})});
   if(seq!==state.seq||owner!==v3DiscoveryOwner()||signature!==v3DiscoverySignature(key))return;
   if(response.status===401||response.status===403){state.status='unauthorized';return}
   if(!response.ok)throw Error('discovery_unavailable');
   const data=await response.json();
   if(seq!==state.seq||owner!==v3DiscoveryOwner()||signature!==v3DiscoverySignature(key))return;
   if(!data||data.ok!==true||!Array.isArray(key==='people'?data.people:data.items))throw Error('discovery_unavailable');
   state.items=v3DiscoverySafeItems(key,key==='people'?data.people:data.items);
   state.status='ready';
  }catch{
   if(seq===state.seq&&owner===v3DiscoveryOwner()&&signature===v3DiscoverySignature(key)){state.status='error';state.items=[]}
  }finally{
   if(timeout!==null)clearTimeout(timeout);
   if(seq===state.seq&&owner===v3DiscoveryOwner()&&v3DiscoveryVisible(key))renderProduct();
  }
 })();
}
// Poll only the visible live surface. Never start overlapping fetches or keep a
// stale live label after an error. Account/query sequence checks fence responses.
function v3RefreshLiveDiscovery(){
 if(typeof document!=='undefined'&&document.visibilityState==='hidden')return;
 if(!v3DiscoveryVisible('live'))return;
 const state=v3DiscoveryState('live');
 if(state.status==='loading'||state.status==='unauthorized')return;
 v3DiscoveryLoad('live',true);
}
if(typeof setInterval==='function')setInterval(v3RefreshLiveDiscovery,v3LiveRefreshMs);
if(typeof document!=='undefined'&&typeof document.addEventListener==='function'){
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')v3RefreshLiveDiscovery()});
}
function v3DiscoveryEnsure(key){const state=v3DiscoveryState(key);if(state.signature!==v3DiscoverySignature(key)){state.signature=v3DiscoverySignature(key);state.status='idle';state.items=[]}if(state.status==='idle')v3DiscoveryLoad(key)}
function v3DiscoveryRetry(key){const valid=['feed','minis','following','live','people'].includes(key)?key:'feed';v3DiscoveryLoad(valid,true);renderProduct()}
function v3DiscoveryMarkup(key){
 const state=v3DiscoveryState(key);v3DiscoveryEnsure(key);
 if(state.status==='loading'||state.status==='idle')return '<p role="status" aria-live="polite">Loading…</p>';
 if(state.status==='unauthorized')return empty('Sign in to view this feed','',B('Sign in','user','go:auth','primary'));
 if(state.status==='error')return empty('This feed is unavailable','Please try again.',B('Retry','refresh','hub-discovery:retry:'+key));
 if(!state.items.length){
  const labels={feed:'No publications yet',minis:'No Minis yet',following:'No publications from people you follow yet',live:'No live sessions right now',people:'No public professionals found'};
  return empty(labels[key]||'Nothing here yet','');
 }
 if(key==='people')return hubGrid(state.items.map(person=>'<article class="p-card hub-tile"><div class="hub-personhead"><span class="p-initial hub-avatar">'+E((person.display_name||'').slice(0,1))+'</span><div><h3>'+E(person.display_name)+'</h3><small>@'+E(person.username)+'</small></div></div>'+(person.headline?'<strong>'+E(person.headline)+'</strong>':'')+(person.skills?'<p class="hub-clamp">'+E(person.skills)+'</p>':'')+(person.rate?'<small>'+E(person.rate)+'</small>':'')+'<div class="p-actions">'+B('Profile','user','hub-discovery:profile:'+person.username,'primary')+(user?B(person.is_following?'Following':'Follow','plus','hub-discovery:follow:'+person.username):'')+'</div></article>'));
 if(key==='live')return hubGrid(state.items.map(room=>{
  const status=room.waitingStatus;
  const label=status==='admitted'?'Join class':status==='pending'?'Check admission':status==='denied'?'View admission status':'Request to join';
  const detail=status==='pending'?'Waiting for teacher approval':status==='denied'?'Admission declined':status==='admitted'?'Admission approved':'Teacher-controlled admission';
  return '<article class="p-card hub-tile"><span class="p-live">Live now</span><h3>'+E(room.title)+'</h3>'+(room.teacherName?'<p>'+E(room.teacherName)+'</p>':'')+'<small>'+detail+'</small><div class="p-actions">'+B(label,'live','hub-discovery:join:'+room.id,'primary')+B('Share','share','hub-discovery:share:'+room.id)+'</div></article>';
 }));

 return hubGrid(state.items.map(item=>'<article class="p-card hub-tile"><small>'+E(item.kind==='mini'?'Mini':item.kind)+'</small><h3>'+E(item.title)+'</h3>'+(item.description?'<p class="hub-clamp">'+E(item.description.slice(0,220))+'</p>':'')+(item.creator?'<small>'+E(item.creator)+'</small>':'')+'<div class="p-actions">'+B('Read','right','hub-discovery:open:'+item.kind+':'+item.id,'primary')+(user?B(v3DiscoveryIsSaved(item.id)?'Saved':'Save','bookmark','hub-savepub:'+item.id):'')+'</div></article>'));
}
function v3DiscoveryIsSaved(id){return typeof v3PersonalWorkspace!=='undefined'&&!!v3PersonalWorkspace?.saved?.some(item=>item.publication_id===id||item.id===id)}
const v3DiscoveryBaseHubZone=hubZone;
hubZone=function(){
 const key=zoneTab==='For you'?'feed':zoneTab==='Minis'?'minis':zoneTab==='Following'?'following':zoneTab==='Live'?'live':null;
 if(!key)return v3DiscoveryBaseHubZone();
 const content=v3DiscoveryMarkup(key);
 return '<div class="p-wrap pro-zone">'+title('VibeZone','',query?B('Clear search','close','hub-clear-search'):'')+zoneTabs(zoneTab)+(query?'<div class="pro-searchresult">'+E(query)+'</div>':'')+content+'</div>';
};
peopleGrid=function(){return v3DiscoveryMarkup('people')};
hubHome=function(){
 v3DiscoveryEnsure('feed');v3DiscoveryEnsure('live');
 const shortcuts=[['VibeStudio','slides','open-studio'],['Schedule','calendar','go:schedule'],['Saved','bookmark','go:saved'],['History','clock','go:history']]
  .map(([name,icon,action])=>'<button data-do="'+action+'">'+I(icon)+'<span>'+name+'</span></button>').join('');
 return '<div class="p-wrap pro-home">'+hero()+'<div class="pro-shortcuts">'+shortcuts+'</div>'
  +section('Live now','',v3DiscoveryMarkup('live'),B('Explore','right','hub-zone:Live'))
  +section('For You','',v3DiscoveryMarkup('feed'),B('Explore','right','hub-zone:For you'))+'</div>';
};
proFeed=function(){return v3DiscoveryMarkup(zoneTab==='Minis'?'minis':'feed')};
adFeed=function(){return ''};
adTrack=function(){};
const v3DiscoveryBaseAction=hubAction;
hubAction=function(cmd,val){
 if(cmd==='hub-zone'&&['For you','Minis','Following','Live'].includes(val)){zoneTab=val;route='market';renderProduct();return true}
 if(cmd==='hub-discovery'){
  const [action,...parts]=val.split(':');
  const key=parts[0],value=parts[0],kind=parts[0],id=parts[1];
  if(action==='retry'){v3DiscoveryRetry(key);return true}
  if(action==='open'){
   const publicationKind=kind,publicationId=id;
   if(!v3DiscoveryId.test(publicationId)||!['mini','ebook','guide','article','video'].includes(publicationKind))return true;
   location.assign(publicationKind==='mini'?'/mini/'+publicationId:'/global/read/publication/'+publicationId);return true;
  }
  if(action==='join'){if(v3DiscoveryId.test(value))location.assign('/onlineteacherv3/join?room='+encodeURIComponent(value));return true}
  if(action==='share'){void v3DiscoveryShare(value);return true}
  if(action==='profile'){if(v3DiscoveryUser.test(value))location.assign('/global/u/'+encodeURIComponent(value));return true}
  if(action==='follow'){void v3DiscoveryFollow(value);return true}
  return true;
 }
 return v3DiscoveryBaseAction(cmd,val);
};
async function v3DiscoveryShare(id){
 const state=v3DiscoveryState('live');
 if(!v3DiscoveryId.test(id)||state.status!=='ready'||state.signature!==v3DiscoverySignature('live')||!state.items.some(room=>room.id===id))return;
 const url='https://vibeschool.co.ke/onlineteacherv3/join?room='+encodeURIComponent(id);
 try{
  if(typeof navigator!=='undefined'&&typeof navigator.share==='function'){await navigator.share({url});return}
  if(typeof navigator!=='undefined'&&navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast('Class link copied.');return}
  toast('Sharing is unavailable on this device.');
 }catch(error){if(error?.name!=='AbortError')toast('Could not share this class. Please retry.')}
}
async function v3DiscoveryFollow(username){
 const owner=v3DiscoveryOwner();if(owner==='guest'){toast('Sign in to follow professionals.');return}
 if(!v3DiscoveryUser.test(username))return;
 const person=v3DiscoveryState('people').items.find(x=>x.username===username);
 const action=person?.is_following?'unfollow':'follow';
 try{
  const response=await fetch('/api/onlineteacherv3/people',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,username,expectedId:owner})});
  if(!response.ok)throw Error('follow_unavailable');
  const data=await response.json();if(data.ok!==true)throw Error('follow_unavailable');
  if(owner!==v3DiscoveryOwner())return;
  const people=v3DiscoveryState('people');people.items=people.items.map(x=>x.username===username?{...x,is_following:action==='follow'}:x);
  const following=v3DiscoveryState('following');following.status='idle';following.items=[];following.seq++;
  if(owner===v3DiscoveryOwner())renderProduct();
 }catch{if(owner===v3DiscoveryOwner())toast('Could not update following. Please retry.')}
}
