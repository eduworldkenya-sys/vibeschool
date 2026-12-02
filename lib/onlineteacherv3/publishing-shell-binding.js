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

