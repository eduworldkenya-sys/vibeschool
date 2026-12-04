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
 return items.filter(x=>x&&v3DiscoveryId.test(¶»§q«^