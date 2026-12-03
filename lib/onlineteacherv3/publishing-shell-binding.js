// V3 publication controls delegate to the existing canonical publishing lifecycle.
// This source is intended for the product-shell IIFE, before its initial render.
// Discovery/For You and global saved-item ownership remain with the discovery agent.
const v3PublicationKinds=Object.freeze({mini:'Mini',ebook:'eBook',guide:'Guide',article:'Article',video:'YouTube'});
if(typeof sampleMinis!=='undefined'&&Array.isArray(sampleMinis))sampleMinis.splice(0);
if(Array.isArray(hubState.minis))hubState.minis=[];
const v3PublicationRoot='/onlineteacherv3/publishing';
const v3PublicationId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function v3PublicationCreateHref(kind){
 if(!Object.hasOwn(v3PublicationKinds,kind))return null;
 return kind==='mini'?v3PublicationRoot+'/minis?view=create':v3PublicationRoot+'?create='+kind;
}
function v3PublicationReaderHref(kind,id){
 if(!Object.hasOwn(v3PublicationKinds,kind)||!v3PublicationId(id))return null;
 return (kind==='mini'?'/mini/':'/global/read/publication/')+id;
}
function v3PublicationEditHref(item){
 if(!item||!v3PublicationId(item.id)||!Object.hasOwn(v3PublicationKinds,item.kind))return null;
 if(item.kind==='mini')return v3PublicationRoot+'/minis?view=mine';
 return ['draft','unpublished'].includes(item.status)?v3PublicationRoot+'/edit/'+item.id:null;
}
function v3PublicationNavigate(href){if(!href)return toast('Publication unavailable.');if(D.open)D.close();location.assign(href);}
const v3OwnPublications={owner:null,state:'idle',items:[],sequence:0};
function v3PublicationOwner(){return user?.id||null;}
function v3PublicationSyncOwner(){
 const owner=v3PublicationOwner();
 if(owner!==v3OwnPublications.owner){v3OwnPublications.owner=owner;v3OwnPublications.state='idle';v3OwnPublications.items=[];v3OwnPublications.sequence++;}
 return owner;
}
async function v3PublicationLoadMine(force=false){
 const owner=v3PublicationSyncOwner();
 if(!owner){v3OwnPublications.state='unauthorized';return;}
 if(!force&&v3OwnPublications.state!=='idle')return;
 const sequence=++v3OwnPublications.sequence;
 v3OwnPublications.state='loading';v3OwnPublications.items=[];
 try{
  const response=await fetch('/api/pro-publishing?action=mine',{credentials:'same-origin',cache:'no-store'});
  if(sequence!==v3OwnPublications.sequence||owner!==v3PublicationOwner())return;
  if(response.status===401||response.status===403){v3OwnPublications.state='unauthorized';return;}
  if(!response.ok)throw Error('Publishing unavailable.');
  const data=await response.json();
  if(sequence!==v3OwnPublications.sequence||owner!==v3PublicationOwner())return;
  if(data.ok!==true||!Array.isArray(data.items))throw Error('Publishing unavailable.');
  v3OwnPublications.items=data.items.filter(x=>x&&v3PublicationId(x.id)&&Object.hasOwn(v3PublicationKinds,x.kind)&&typeof x.title==='string'&&typeof x.status==='string');
  v3OwnPublications.state='ready';
 }catch{
  if(sequence===v3OwnPublications.sequence&&owner===v3PublicationOwner()){v3OwnPublications.state='error';v3OwnPublications.items=[];}
 }finally{
  if(sequence===v3OwnPublications.sequence&&owner===v3PublicationOwner()&&route==='me')renderProduct();
 }
}
function v3PublicationMineMarkup(){
 const owner=v3PublicationSyncOwner();
 if(!owner)return empty('Sign in to manage publications','',B('Sign in','user','go:auth'));
 if(v3OwnPublications.state==='idle')void v3PublicationLoadMine();
 const state=v3OwnPublications.state;
 if(state==='loading')return '<p role="status">Loading publications…</p>';
 if(state==='error')return empty('Publications unavailable','Please try again.',B('Retry','right','hub-publishing:retry'));
 if(state==='unauthorized')return empty('Sign-in required','',B('Sign in','user','go:auth'));
 if(!v3OwnPublications.items.length)return empty('No publications','',B('Create','plus','hub-create'));
 return hubGrid(v3OwnPublications.items.map(item=>{
  const read=item.status==='published'||item.kind==='mini'&&item.status==='approved';
  const edit=v3PublicationEditHref(item);
  return '<article class="p-card hub-tile"><small>'+E(v3PublicationKinds[item.kind])+' · '+E(item.status)+'</small><h3>'+E(item.title)+'</h3><p class="hub-clamp">'+E(typeof item.description==='string'?item.description.slice(0,220):'')+'</p><div class="p-actions">'+(read?B('Read','right','hub-publishing:read:'+item.kind+':'+item.id):'')+(edit?B('Edit','edit','hub-publishing:edit:'+item.kind+':'+item.id):'')+B('Manage','folder','hub-publishing:mine')+'</div></article>';
 }));
}
// Preserve the approved create dialog and only extend its existing grid.
const v3PublicationBaseCreate=hubCreate;
hubCreate=function(){
 v3PublicationBaseCreate();
 const grid=D.querySelector('.pro-creategrid');
 if(!grid)return;
 const mini=grid.querySelector('[data-do="hub-new-mini"]');
 const buttons=[['eBook','note','ebook'],['Guide','note','guide'],['Article','note','article'],['YouTube','play','video']].map(([name,icon,kind])=>'<button data-do="hub-publishing:create:'+kind+'">'+I(icon)+'<strong>'+name+'</strong></button>').join('');
 if(mini)mini.insertAdjacentHTML('afterend',buttons);else grid.insertAdjacentHTML('beforeend',buttons);
};
// Replace only the owned-publication section of Me, leaving account and
// unrelated feature shortcuts intact. Hide the old locally-derived Posts count.
const v3PublicationBaseMe=hubMe;
hubMe=function(){
 const legacyItems=[...hubState.minis.filter(own).map(miniCard),...hubState.pods.filter(own).map(podCard)];
 const legacySection=section('My content','',legacyItems.length?hubGrid(legacyItems):empty('No posts','',B('Create','plus','hub-create')));
 const html=v3PublicationBaseMe();
 const sectionMarkup=section('My content','',v3PublicationMineMarkup(),B('Manage','folder','hub-publishing:mine'));
 // Fail closed on a changed template rather than showing browser-local content.
 if(!html.includes(legacySection))return '<div class="p-wrap pro-me">'+sectionMarkup+'</div>';
 return html.replace(legacySection,()=>sectionMarkup).replace('<span><strong>'+legacyItems.length+'</strong> Posts</span>','');
};
const v3PublicationBaseOpen=openHubItem;
openHubItem=function(type,id){
 if(type==='minis'){v3PublicationNavigate(v3PublicationReaderHref('mini',id));return;}
 return v3PublicationBaseOpen(type,id);
};
const v3PublicationBaseAction=hubAction;
hubAction=function(cmd,val){
 if(cmd==='hub-new-mini'||cmd==='hub-publish'&&val==='minis'){v3PublicationNavigate(v3PublicationCreateHref('mini'));return true;}
 if(cmd==='hub-publishing'){
  const [action,kind,id]=val.split(':');
  if(action==='create')v3PublicationNavigate(v3PublicationCreateHref(kind));
  else if(action==='mine')v3PublicationNavigate(v3PublicationRoot+'?view=mine');
  else if(action==='saved')v3PublicationNavigate(v3PublicationRoot+'?view=saved');
  else if(action==='discover')v3PublicationNavigate(v3PublicationRoot);
  else if(action==='read')v3PublicationNavigate(v3PublicationReaderHref(kind,id));
  else if(action==='edit'){
   const owner=v3PublicationSyncOwner();
   const item=owner&&v3OwnPublications.items.find(x=>x.id===id&&x.kind===kind);
   v3PublicationNavigate(v3PublicationEditHref(item));
  }else if(action==='retry'){void v3PublicationLoadMine(true);if(route==='me')renderProduct();}
  else toast('Publishing action unavailable.');
  return true;
 }
 // Legacy Mini cards never execute their local interaction handlers.
 // The canonical reader and publishing panel expose supported interactions.
 if(['hub-open','hub-more','hub-share','hub-report','hub-delete','hub-delete-confirm'].includes(cmd)&&val.startsWith('minis:')){
  const id=val.split(':')[1];
  if(cmd==='hub-delete'||cmd==='hub-delete-confirm')v3PublicationNavigate(v3PublicationRoot+'/minis?view=mine');
  else v3PublicationNavigate(v3PublicationReaderHref('mini',id));
  return true;
 }
 if(['hub-like','hub-learn','hub-save','hub-slide','hub-vote','hub-comment'].includes(cmd)){
  const id=val.split(':')[0];
  if(findItem('minis',id)){
   v3PublicationNavigate(v3PublicationReaderHref('mini',id));return true;
  }
 }
 return v3PublicationBaseAction(cmd,val);
};

// Creator analytics uses the same existing RPC/API; no local counters are authoritative.
let v3AnalyticsOwner=null,v3AnalyticsData=null,v3AnalyticsError='',v3AnalyticsLoading=false,v3AnalyticsEpoch=0,v3AnalyticsDays=30;
function v3AnalyticsReset(){v3AnalyticsOwner=actor();v3AnalyticsData=null;v3AnalyticsError='';v3AnalyticsLoading=false;v3AnalyticsEpoch++;}
async function v3AnalyticsLoad(){
 if(!user)return;
 if(v3AnalyticsOwner!==actor())v3AnalyticsReset();
 if(v3AnalyticsLoading)return;
 const owner=actor(),epoch=++v3AnalyticsEpoch;
 v3AnalyticsLoading=true;v3AnalyticsError='';
 const to=new Date();to.setUTCHours(0,0,0,0);to.setUTCDate(to.getUTCDate()+1);
 const from=new Date(to);from.setUTCDate(from.getUTCDate()-v3AnalyticsDays);
 const params=new URLSearchParams({from:from.toISOString().slice(0,10),to:to.toISOString().slice(0,10),grain:v3AnalyticsDays<=30?'day':'week'});
 try{
  const response=await fetch('/api/onlineteacherv3/creator-metrics?'+params,{credentials:'same-origin',cache:'no-store'});
  const body=await response.json();
  if(!response.ok||body.ok!==true||!body.metrics?.current||!body.metrics?.snapshot||!Array.isArray(body.metrics.series))throw Error('Creator analytics unavailable.');
  if(owner===actor()&&epoch===v3AnalyticsEpoch)v3AnalyticsData=body.metrics;
 }catch{if(owner===actor()&&epoch===v3AnalyticsEpoch){v3AnalyticsData=null;v3AnalyticsError='Creator analytics unavailable. Retry.';}}
 finally{if(owner===actor()&&epoch===v3AnalyticsEpoch){v3AnalyticsLoading=false;if(route==='earn')renderProduct();}}
}
function v3AnalyticsValue(value){return Number.isSafeInteger(value)&&value>=0?String(value):'Unavailable'}
const v3AnalyticsBaseGo=go;
go=function(next){if(next==='earn'&&user){v3AnalyticsReset();void v3AnalyticsLoad();}return v3AnalyticsBaseGo(next);};
hubEarnings=function(){
 if(v3AnalyticsOwner!==actor())v3AnalyticsReset();
 if(user&&!v3AnalyticsData&&!v3AnalyticsLoading&&!v3AnalyticsError)void v3AnalyticsLoad();
 const a=v3AnalyticsData,s=a?.snapshot,c=a?.current,p=a?.previous;
 const val=x=>v3AnalyticsLoading?'Loading…':v3AnalyticsValue(x);
 const card=(label,n)=>'<div class="p-card"><small>'+E(label)+'</small><strong>'+E(val(n))+'</strong></div>';
 const list=(label,items,isMini)=>'<div class="p-card"><strong>'+E(label)+'</strong>'+(!Array.isArray(items)?'<p>Unavailable</p>':items.length===0?'<p>No eligible published content yet.</p>':items.slice(0,10).map(item=>'<p><strong>'+E(typeof item.title==='string'?item.title:'Untitled')+'</strong> · '+(isMini?E(val(item.likes))+' likes · '+E(val(item.saves))+' saves · '+E(val(item.comments))+' approved comments':E(val(item.views))+' views · '+E(val(item.saves))+' saves')+'</p>').join(''))+'</div>';
 const trend=(label,key)=>'<div class="p-card"><small>'+E(label)+'</small><strong>'+E(val(c?.[key]))+'</strong><p>Previous: '+E(val(p?.[key]))+'</p></div>';
 return '<div class="p-wrap">'+title('Creator opportunities','Build an audience and turn knowledge into a career.',B('Set my rate','wallet','expert-edit','primary'))+
 '<div class="hub-metrics">'+card('My published Minis',s?.published_minis)+card('My episodes',null)+card('Sessions hosted',null)+card('Published opportunities',s?.published_teaching_opportunities)+'</div>'+
 '<div class="p-card"><strong>Creator performance</strong><p>UTC date range. Previous period is the same number of days.</p><div class="p-actions">'+B('7 days',null,'hub-analytics:7')+B('30 days',null,'hub-analytics:30')+B('90 days',null,'hub-analytics:90')+B('Refresh','refresh','hub-analytics:'+v3AnalyticsDays)+'</div><small>Selected: '+v3AnalyticsDays+' days</small>'+(v3AnalyticsError?'<p role="alert">'+E(v3AnalyticsError)+'</p>':'')+'</div>'+
 '<div class="hub-metrics">'+trend('Publication views','publication_views')+trend('Retained publication saves','retained_publication_saves')+trend('Retained Mini likes','retained_mini_likes')+trend('Retained Mini saves','retained_mini_saves')+trend('Approved Mini comments','approved_mini_comments')+trend('Opportunities published','opportunities_published')+trend('Retained new followers','retained_new_followers')+card('Current followers',s?.followers)+'</div>'+
 list('Top publications by recorded views',a?.top_publications,false)+list('Top Minis by retained interactions',a?.top_minis,true)+
 '<div class="p-card"><small>Retained interactions exclude removed saves and follows. Views are signed-in recorded views, not impressions or unique viewers. Unavailable metrics are not zero.</small></div>'+
 section('Create your next experience','','<div class="p-actions">'+B('Go Live','live','start','primary')+B('Schedule session','calendar','schedule-new')+B('Publish Mini','note','hub-new-mini')+B('Publish episode','mic','hub-new-pod')+B('View opportunities','right','go:market')+'</div>')+'</div>';
};
const v3AnalyticsBaseAction=hubAction;
hubAction=function(cmd,val){
 if(cmd==='hub-analytics'){
  const days=Number(val);
  if(![7,30,90].includes(days))return true;
  v3AnalyticsDays=days;v3AnalyticsReset();void v3AnalyticsLoad();renderProduct();return true;
 }
 return v3AnalyticsBaseAction(cmd,val);
};
