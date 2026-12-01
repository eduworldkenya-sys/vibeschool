// Executed inside the original product closure. No CSS, layout or editor replacement.
let backendRooms=[], backendStatus=user?'loading':'signed-out', connectionBusy=false;
const backendEndpoint='/onlineteacherv2/connection';
const roomIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function connectionRequest(action, extra={}){
  const response=await fetch(backendEndpoint,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Connection unavailable');
  return result;
}
async function refreshBackend(){
  if(connectionBusy||!user||document.visibilityState==='hidden')return;
  connectionBusy=true;
  try{
    const response=await fetch(backendEndpoint,{credentials:'same-origin',cache:'no-store'});
    if(!response.ok)throw Error('Connection unavailable');
    const data=await response.json();
    if(!data.account||data.account.id!==user.id){location.reload();return}
    backendStatus=data.status;
    backendRooms=Array.isArray(data.rooms)?data.rooms.filter(x=>roomIdPattern.test(x.id)).map(x=>({id:x.id,title:x.title,host:x.teacherName||'VibeClass host',category:'Live class',color:'blue',icon:'live',live:true,real:true,waitingStatus:x.waitingStatus})):[];
  }catch{backendStatus='unavailable';backendRooms=[]}
  finally{connectionBusy=false}
  if(!P.hidden&&!D.open&&route==='market'&&zoneTab==='Live')renderProduct();
}
const originalRooms=rooms;
rooms=function(){return [...backendRooms,...originalRooms().filter(x=>!x.live||x.id==='own-live')]};
const originalCard=card;
card=function(s){
  if(!s.real)return originalCard(s);
  return '<article class="p-card p-tile"><div class="p-cover" data-color="blue">'+I('live')+'<span class="p-live">Live now</span></div><div><h3>'+E(s.title)+'</h3><p>Live class</p></div><div class="p-host"><span class="p-initial">'+E(initials(s.host))+'</span>'+E(s.host)+'</div><div class="p-actions">'+(s.waitingStatus==='denied'?'<small>Admission declined</small>':B(s.waitingStatus==='pending'?'Check admission':s.waitingStatus==='admitted'?'Join live':'Request to join','live','backend-join:'+s.id,'primary'))+'</div></article>';
};
const originalZone=hubZone;
hubZone=function(){
  if(zoneTab!=='Live')return originalZone();
  const list=backendRooms.filter(searchMatch);
  const content=backendStatus==='ready'?(list.length?hubGrid(list.map(card)):empty('No live sessions','No public classes match your search.')):backendStatus==='signed-out'?empty('Sign in to discover classes','',B('Sign in','user','go:auth','primary')):backendStatus==='loading'?empty('Checking live sessions',''):empty('Live discovery unavailable','',B('Retry','undo','backend-refresh'));
  return '<div class="p-wrap pro-zone">'+title('VibeZone','')+zoneTabs('Live')+content+'</div>';
};
const originalAuth=auth;
auth=function(){return originalAuth().replace('Local preview · no Google authorization','Use your existing VibeSchool Google account')};
const oldReady=openReady;
openReady=function(){
  oldReady();
  const hint=$('modalBody').querySelector('.hint');if(hint)hint.textContent='Your V2 presentation stays private on this device. Real delivery currently uses the existing VibeClass live workspace; prepared V2 slides are not transferred yet.';
  const button=$('startDemo');if(button)button.textContent='Start private demo';
  const real=document.createElement('button');real.className='primary';real.textContent='Open live classroom';real.onclick=()=>{save(false);location.assign('/onlineteacherv1')};$('modalFoot').append(real);
};
const originalAction=doAction;
let actionBusy=false;
doAction=async function(a){
  const [cmd,...parts]=a.split(':');const val=parts.join(':');
  if(cmd==='google-demo'){
    if(actionBusy)return;actionBusy=true;
    try{const data=await connectionRequest('google');location.assign(data.url)}catch(e){toast(e.message)}finally{actionBusy=false}return;
  }
  if(cmd==='demo-account'||cmd==='demo-custom')return;
  if(cmd==='confirm-logout'){
    if(actionBusy)return;if(isHostLive()||podRoom?.local)return toast('End the active preview first.');
    actionBusy=true;try{const res=await fetch('/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store'});if(!res.ok||!(await res.json()).ok)throw Error('Sign out failed');location.replace('/onlineteacherv2')}catch(e){toast(e.message)}finally{actionBusy=false}return;
  }
  if(cmd==='save-profile'){
    if(!user||actionBusy)return;actionBusy=true;
    try{const result=await connectionRequest('profile',{name:$('pName').value.trim()});user={...user,name:result.name,handle:$('pHandle')?.value.trim()||'',bio:$('pBio')?.value||''};write('profile',{handle:user.handle,bio:user.bio});go('profile');toast('Display name saved. Username and bio remain on this device.')}catch(e){toast(e.message)}finally{actionBusy=false}return;
  }
  if(cmd==='backend-refresh'){void refreshBackend();return}
  if(cmd==='backend-join'||((cmd==='session'||cmd==='join')&&roomIdPattern.test(val))){
    if(!roomIdPattern.test(val))return;location.assign('/onlineteacherv1/join?room='+encodeURIComponent(val));return;
  }
  if(cmd==='join-code'){
    dialog('Join a class','<label>Room ID or invitation<input id="joinCode" placeholder="Paste room link or ID"></label>'+B('Request to join','live','join-submit','primary'));return;
  }
  if(cmd==='join-submit'){
    let code=$('joinCode')?.value.trim()||'';
    if(!roomIdPattern.test(code)){try{const u=new URL(code,location.origin);if(u.origin!==location.origin||u.pathname!=='/onlineteacherv1/join')throw Error();code=u.searchParams.get('room')||''}catch{code=''}}
    if(!roomIdPattern.test(code))return toast('Enter a valid VibeClass room ID or invitation.');
    location.assign('/onlineteacherv1/join?room='+encodeURIComponent(code));return;
  }
  return originalAction(a);
};
void refreshBackend();
setInterval(()=>void refreshBackend(),15000);
window.addEventListener('online',()=>void refreshBackend());
document.addEventListener('visibilitychange',()=>void refreshBackend());
