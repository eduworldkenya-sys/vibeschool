// Server-confirmed continuity; never manufacture a session or change admission.
let v3ContinuityRooms=[],v3ContinuityKnown=false,v3ContinuityBusy=null,v3ContinuityAccount=null
const v3ContinuityStart=beginLive,v3ContinuityReady=openReady,v3ContinuityAction=doAction,v3ContinuityFinish=finishSession,v3ContinuityMode=updateMode
function v3ContinuityOwner(){return v3ContinuityRooms.find(r=>r.own===true)}
function v3ContinuityLabel(r){return r.own!==true&&r.waitingStatus==='pending'?'Waiting · Return to class':r.status==='paused'?'Paused · Return to class':r.own===true?'LIVE · Return to class':'Return to class'}
function v3ContinuityReturn(r){
  if(!r||!isRoomId(r.id))return
  if(r.own===true){
    if(v3RoomId()===r.id&&studioMode==='live'){hostStudio();return}
    location.assign('/onlineteacherv3/studio?resumeRoom='+encodeURIComponent(r.id));return
  }
  location.assign(classroomJoinHref(r.id))
}
function v3ContinuityPaint(){
  const owner=v3ContinuityOwner(),account=window.__v3Account?.id
  const label=!account?'Go Live':owner?v3ContinuityLabel(owner):v3ContinuityKnown?'Go Live':'Check classroom'
  for(const b of document.querySelectorAll('[data-do="start"]')){
    if(b.dataset.v3ContinuityLabel!==label){b.textContent=label;b.dataset.v3ContinuityLabel=label}
    b.classList.toggle('v3-live-return',!!owner)
  }
  let links=P.querySelector('[data-v3-continuity]')
  const rows=owner?[owner,...v3ContinuityRooms.filter(r=>r!==owner)]:v3ContinuityRooms
  const key=JSON.stringify(rows.map(r=>[r.id,r.own,r.waitingStatus,r.title,r.status]))
  if(!P.hidden&&account&&rows.length){
    if(!links){links=document.createElement('nav');links.dataset.v3Continuity='';links.setAttribute('aria-label','Current classrooms');P.prepend(links)}
    if(links.dataset.key!==key){
      links.replaceChildren();links.dataset.key=key
      for(const r of rows){const b=document.createElement('button');b.type='button';b.className='v3-live-return';b.textContent=v3ContinuityLabel(r);if(r.title)b.setAttribute('title',r.title);b.onclick=()=>v3ContinuityReturn(r);links.append(b)}
    }
  }else links?.remove()
  const top=$('app').querySelector('.top')
  let browse=$('v3BrowseLive')
  if(studioMode==='live'&&v3RoomId()&&top&&!browse){
    browse=document.createElement('button');browse.id='v3BrowseLive';browse.type='button';browse.className='secondary';browse.textContent='Browse VibeSchool';browse.onclick=()=>go('home');top.append(browse)
  }else if(studioMode!=='live')browse?.remove()
}
async function v3ContinuityRefresh(){
  const id=window.__v3Account?.id
  if(id!==v3ContinuityAccount){v3ContinuityAccount=id;v3ContinuityKnown=false;v3ContinuityRooms=[]}
  if(!id||user?.id!==id){v3ContinuityRooms=[];v3ContinuityKnown=false;v3ContinuityPaint();return false}
  if(v3ContinuityBusy)return v3ContinuityBusy
  v3ContinuityBusy=(async()=>{try{
    const result=await v3LiveCall('continuity')
    if(id!==window.__v3Account?.id)return false
    if(!Array.isArray(result?.rooms))throw Error('Classroom status not confirmed.')
    v3ContinuityRooms=result.rooms;v3ContinuityKnown=true;return true
  }catch{v3ContinuityKnown=false;return false}finally{v3ContinuityBusy=null;v3ContinuityPaint()}})()
  return v3ContinuityBusy
}
async function v3ContinuityCanStart(){
  if(!window.__v3Account?.id)return true
  if(!await v3ContinuityRefresh()){toast('Classroom status unavailable. Retry before starting.');return false}
  const owner=v3ContinuityOwner()
  if(owner){v3ContinuityReturn(owner);return false}
  return true
}
doAction=function(action){if(action==='start'){void(async()=>{if(await v3ContinuityCanStart())v3ContinuityAction(action)})();return}return v3ContinuityAction(action)}
openReady=async function(...args){if(await v3ContinuityCanStart())return v3ContinuityReady(...args)}
beginLive=async function(...args){if(!await v3ContinuityCanStart())return;try{return await v3ContinuityStart(...args)}finally{await v3ContinuityRefresh()}}
finishSession=async function(...args){try{return await v3ContinuityFinish(...args)}finally{await v3ContinuityRefresh()}}
updateMode=function(...args){const result=v3ContinuityMode(...args);v3ContinuityPaint();return result}
const v3ContinuityStyle=document.createElement('style')
v3ContinuityStyle.textContent=`
.v3-live-return{background:#b91c1c!important;color:white!important;border:1px solid #991b1b!important;font-weight:700}
[data-v3-continuity]{display:flex;flex-wrap:wrap;gap:6px;padding:6px 12px;justify-content:center}
[data-v3-continuity] button{min-height:40px;padding:6px 12px;border-radius:8px;cursor:pointer}
@media(max-width:600px) and (orientation:portrait){
#app,.p-main,.p-wrap{min-width:0;max-width:100%}
#app .top{flex-wrap:wrap;height:auto;gap:5px}
#app .title-edit{min-width:0;flex:1 1 100px}
#app .title-edit input{min-width:0;width:100%}
#app button,#app input,#app textarea{max-width:100%}
#stage,#programStage{min-width:0;max-width:100%;overflow:auto}
#app .top #v3BrowseLive{font-size:11px;white-space:normal}
dialog{max-width:calc(100vw - 16px);max-height:calc(100dvh - 16px);overflow:auto}
[data-v3-continuity]{padding:4px;gap:4px}
[data-v3-continuity] button{min-height:44px;max-width:100%;white-space:normal}
body:has(dialog[open]) #roleSwitch{display:none!important}
}
`
document.head.append(v3ContinuityStyle)
new MutationObserver(v3ContinuityPaint).observe(P,{childList:true,subtree:true})
new MutationObserver(v3ContinuityPaint).observe(D,{childList:true,subtree:true})
window.addEventListener('focus',()=>void v3ContinuityRefresh())
window.addEventListener('online',()=>void v3ContinuityRefresh())
setInterval(()=>{if(!document.hidden)void v3ContinuityRefresh()},4000)
queueMicrotask(()=>void v3ContinuityRefresh())
