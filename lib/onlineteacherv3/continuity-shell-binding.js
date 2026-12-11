// Server-confirmed continuity; never manufacture a session or change admission.
let v3ContinuityRooms=[],v3ContinuityKnown=false,v3ContinuityBusy=null,v3ContinuityAccount=null,v3ContinuityRestoreBusy=false
const v3ContinuityStart=beginLive,v3ContinuityReady=openReady,v3ContinuityAction=doAction,v3ContinuityFinish=finishSession,v3ContinuityMode=updateMode
function v3ContinuityOwner(){return v3ContinuityRooms.find(r=>r.own===true)}
function v3ContinuityLabel(r){return r.own!==true&&r.waitingStatus==='pending'?'Waiting · Return to class':r.status==='paused'?'Paused · Return to class':r.own===true?'LIVE · Return to class':'Return to class'}
// The URL is a recovery hint, never an authority or a request to start a room.
function v3ContinuityRoomUrl(id){
  const url=new URL(location.href)
  if(id)url.searchParams.set('resumeRoom',id)
  else url.searchParams.delete('resumeRoom')
  window.history.replaceState(window.history.state,'',url)
}
function v3ContinuityStartKey(account,id){return 'vibe-v3:'+account+':room-start:'+id}
function v3ContinuityStarted(account,id,room){
  const server=Date.parse(room.startedAt||room.createdAt||'')
  if(Number.isFinite(server))return server
  try{
    const raw=localStorage.getItem(v3ContinuityStartKey(account,id)),value=raw===null?NaN:Number(raw)
    if(Number.isFinite(value)&&value>0&&value<=Date.now())return value
  }catch{}
  return null
}
const v3ContinuityLiveTime=liveTime
// Use the existing authorized room snapshot and roster refresh; never derive
// registered users from connected devices or start a separate timer/transport.
let v3ContinuityMetrics=null
function v3ContinuitySetMetrics(room){
  const m=room?.sessionMetrics,owner=session,account=window.__v3Account?.id
  if(!owner||room?.id!==v3RoomId()||room.teacher!==true||account!==user?.id)return false
  if(!m||!Number.isSafeInteger(m.registeredParticipantCount)||m.registeredParticipantCount<0||
     !Number.isFinite(Date.parse(m.sampledAt||''))||
     (m.elapsedSeconds!==null&&(!Number.isSafeInteger(m.elapsedSeconds)||m.elapsedSeconds<0))){
    v3ContinuityMetrics=null;return false
  }
  const sampled=Date.parse(m.sampledAt)
  if(v3ContinuityMetrics?.owner===owner&&sampled<v3ContinuityMetrics.sampled)return false
  v3ContinuityMetrics={owner,account,room:room.id,sampled,count:m.registeredParticipantCount,seconds:m.elapsedSeconds,received:Date.now(),ended:room.status==='ended'}
  return true
}
function v3ContinuityCurrentMetrics(){
  const m=v3ContinuityMetrics
  return m&&m.owner===session&&m.room===v3RoomId()&&m.account===window.__v3Account?.id&&m.account===user?.id?m:null
}
liveTime=function(){
  const m=v3ContinuityCurrentMetrics()
  if(!m)return v3ContinuityIsActive()&&$('sessionClock')?'--:--:--':session&&session.started===null?'--:--':v3ContinuityLiveTime()
  if(m.seconds===null)return '--:--:--'
  const seconds=m.seconds+(m.ended?0:Math.max(0,Math.floor((Date.now()-m.received)/1000)))
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function v3ContinuityPaintMetrics(){
  const clock=$('sessionClock'),app=$('app')
  if(!clock||!app)return
  let count=$('v3RegisteredVibers')
  if(!v3ContinuityIsActive()||!P.hidden){count?.remove();clock.removeAttribute('aria-label');return}
  clock.setAttribute('aria-label','Elapsed teaching time')
  clock.hidden=false;clock.textContent=v3ContinuityCurrentMetrics()?liveTime():'--:--:--'
  if(!count){count=document.createElement('span');count.id='v3RegisteredVibers';count.className='sessionClock';count.setAttribute('aria-label','Registered Vibers');count.title='Registered participants, not connected devices';clock.after(count)}
  count.textContent=(v3ContinuityCurrentMetrics()?.count??'—')+' registered'
}
// The incumbent roster read is the only polling authority. Extend its
// successful result, and clear the session's metrics and private popups
// when the incumbent deactivation path revokes authority.
if(typeof v3ReadRoster==='function'){
  const read=v3ReadRoster
  v3ReadRoster=async function(){const result=await read();if(result?.room&&v3ContinuityIsActive()){v3ContinuitySetMetrics(result.room);v3ContinuityReconcileProgram(result.room);v3ContinuityPaintMetrics()}return result}
}
if(typeof v3DeactivateLiveSurface==='function'){
  const deactivate=v3DeactivateLiveSurface
  v3DeactivateLiveSurface=function(){v3ContinuityMetrics=null;if($('overlay')&&!$('overlay').hidden)closeModal();const result=deactivate();v3ContinuityPaintMetrics();return result}
}
function v3ContinuityProgram(room){
  const id=room.presentedPromptId===undefined?room.prompt?.id:room.presentedPromptId
  if(!id)return null
  const prompt=room.prompt?.id===id?room.prompt:room.history?.find(p=>p.id===id)
  if(!prompt||typeof prompt.body!=='string')throw Error('Shared program could not be restored. Retry.')
  const slide={title:esc(String(room.title||'Classroom')),body:esc(prompt.body).replace(/\n/g,'<br>'),theme:'plain',layout:'text',size:'normal',objects:[],ink:[]}
  if(prompt.kind==='teach'&&prompt.body.startsWith('VSLIDE1:')){
    const original=JSON.parse(prompt.body.slice(8)),themes={paper:'paper',night:'dark',forest:'mint',ocean:'ocean'}
    Object.assign(slide,{title:esc(String(original.title||'')),body:esc(/^VSLIDE[A-Z0-9]+:/.test(original.body)?'':String(original.body||'')).replace(/\n/g,'<br>'),theme:themes[original.theme]||'plain',layout:original.layout==='portrait'?'portrait':'text',size:original.font==='large'?'large':'normal'})
    return {kind:'slide',index:Math.max(0,(Number(original.number)||1)-1),slide,v3CanvasSnapshot:{kind:'slide',body:prompt.body},v3RestoredPrompt:id,v3RestoredRevision:room.version}
  }
  if(prompt.kind==='board')return {kind:'board',index:0,slide:{...slide,title:'Shared whiteboard',body:''},v3CanvasSnapshot:{kind:'board',body:prompt.body},v3RestoredPrompt:id,v3RestoredRevision:room.version}
  return {kind:'slide',index:0,slide,v3RestoredPrompt:id,v3RestoredRevision:room.version}
}
// Reconcile the selected canonical publication, never a private draft ID.
function v3ContinuityLastSlide(room){
  const previous=v3LastTeachingPrompt(room)
  return previous?v3ContinuityProgram({...room,presentedPromptId:previous.id,prompt:previous}):null
}
function v3ContinuityActivity(room){
  const p=v3ActivityPrompt(room)
  if(!p||!['quiz','poll','exercise'].includes(p.kind))return null
  const lines=p.body.split(/\r?\n/)
  return {promptId:p.id,kind:p.kind,label:lines[0],options:lines.slice(1).map(x=>x.replace(/^[A-F][.)]\s*/,'')),revealed:p.revealed===true}
}
function v3ContinuityReconcileProgram(room){
  if(!v3ContinuityIsActive()||room?.id!==v3RoomId()||room.teacher!==true||room.mode!=='open'||
    !['active','paused'].includes(room.status)||!Number.isSafeInteger(room.version)||room.version<session.version||
    v3PresentBusy||v3ActivityBusy)return false
  const selected=v3ActivityPrompt(room),last=v3ContinuityLastSlide(room),activity=v3ContinuityActivity(room)
  if(last)session.lastSlide=last
  else session.lastSlide=null
  const known=program?.v3PublishedPrompt?.id??program?.v3RestoredPrompt??program?.v3TeachingPrompt?.id
  // Fresh native board/model rendering is retained when it has no public
  // descriptor yet. Only reconcile changed known projections or activities.
  const changed=!!selected&&(!!known&&known!==selected.id||!!activity&&(!known||session.activity?.promptId!==activity.promptId||session.activity?.revealed!==activity.revealed))
  const blank=room.presentationBlank===true
  if(changed){
    const restored=v3ContinuityProgram(room)
    if(!restored)return false
    v3BoardDetach();program=restored;programCue='none';v3CuePrompt=selected.id
  }
  const blankChanged=programBlank!==blank
  programBlank=blank;session.activity=activity
  if((changed||blankChanged)&&view==='program')updateMode()
  return changed||blankChanged
}
// Fresh ordinary publication carries the acknowledged projection descriptor;
// restoration retains its existing public prompt path. Neither is authority:
// HostProgram independently checks the signed-in owner and current projection.
function v3ContinuityProgramEntry(){
  const roomId=v3RoomId()
  if(studioMode!=='live'||view!=='program'||programBlank||!isRoomId(roomId)||!session)return null
  const fresh=program?.v3PublishedPrompt
  const entry=fresh??{id:program?.v3RestoredPrompt,roomId,revision:program?.v3RestoredRevision}
  if(entry.roomId!==roomId||!isRoomId(entry.id)||!Number.isSafeInteger(entry.revision)||entry.revision<0||entry.revision>session.version)return null
  if(fresh&&!((program.kind==='slide'&&program.v3CanvasSnapshot?.kind==='plain-slide')||(program.kind==='board'&&program.v3CanvasSnapshot?.kind==='board')))return null
  return entry
}
const v3ContinuityShowProgram=showProgram
showProgram=function(){
  const entry=v3ContinuityProgramEntry(),host=$('programStage')
  const key=entry?entry.roomId+':'+entry.id+':'+entry.revision:null
  const current=host?.querySelector('iframe[data-v3-host-program]')
  // Roster revisions, paint and resize must not reload a still-current frame.
  // A cue/pause transition runs the incumbent pointer/spotlight wrapper once.
  if(key&&!host.hidden&&current?.dataset.v3ProgramKey===key&&current.dataset.v3ProgramCue===programCue&&current.dataset.v3ProgramPaused===String(!!session.paused)){
    const page=current.closest('.programPage')
    if(page){page.style.transform=`scale(${zoom/100})`;return}
  }
  v3ContinuityShowProgram()
  if(!entry){if(host?.hidden)current?.remove();return}
  const page=host?.querySelector('.programPage')
  if(!page)return
  const frame=document.createElement('iframe')
  frame.title='Shared classroom program'
  frame.dataset.v3HostProgram=entry.id
  frame.dataset.v3ProgramKey=key
  frame.dataset.v3ProgramCue=programCue
  frame.dataset.v3ProgramPaused=String(!!session.paused)
  frame.src='/vibestudio?programRoom='+encodeURIComponent(entry.roomId)+'&programPrompt='+encodeURIComponent(entry.id)+'&programRevision='+encodeURIComponent(entry.revision)
  frame.style.cssText='position:absolute;inset:0;width:100%;height:100%;border:0;background:white;pointer-events:none;z-index:2'
  const cue=page.querySelector('#programCue')
  if(cue)cue.style.zIndex='3'
  page.append(frame)
}
// Restore a private room-owned draft, not the most recent reusable lesson.
// The existing material projection and revision-checked workspace RPC remain authoritative.
let v3ContinuityDraft=null,v3ContinuityDraftSaving=null
function v3ContinuityDraftKey(account,id){return 'vibe-v3:'+account+':class-draft:'+id}
function v3ContinuityDraftCurrent(ctx){return !!ctx&&ctx===v3ContinuityDraft&&window.__v3Account?.id===ctx.account&&user?.id===ctx.account&&v3RoomId()===ctx.id&&studioMode==='live'}
function v3ContinuityDraftPayload(ctx){
  const material=v3DraftPayload()
  const next=v3MaterialWorkspace(material)
  const si=surface==='slides'?idx:presentationIndex,bi=surface==='board'?idx:boardIndex
  next.slideIndex=Math.max(0,Math.min(next.slides.length-1,si||0))
  next.boardPage=Math.max(0,Math.min(next.boardPages.length-1,bi||0))
  next.board=next.boardPages[next.boardPage]
  return {...ctx.base,slides:next.slides,boardPages:next.boardPages,board:next.board,slideIndex:next.slideIndex,boardPage:next.boardPage}
}
function v3ContinuityDraftRead(state,room){
  if(!state||!Number.isSafeInteger(state.revision)||state.revision<0)throw Error('Private classroom draft could not be confirmed.')
  const draft=state.revision===0?{slides:[{title:'',body:'',theme:'paper',layout:'wide',font:'normal',diagram:'none',notes:''}],boardPages:[''],board:'',slideIndex:0,boardPage:0,mode:'teach',body:'',key:'',clock:'0:00',composers:{}}:state.draft
  if(!draft||!Array.isArray(draft.slides)||draft.slides.length<1||draft.slides.length>30||!Array.isArray(draft.boardPages)||draft.boardPages.length<1||draft.boardPages.length>30||
     !Number.isInteger(draft.slideIndex)||draft.slideIndex<0||draft.slideIndex>=draft.slides.length||!Number.isInteger(draft.boardPage)||draft.boardPage<0||draft.boardPage>=draft.boardPages.length||
     !draft.boardPages.every(x=>typeof x==='string'))throw Error('Private classroom draft is invalid.')
  const material={id:room.id,title:room.title,revision:state.revision,slides:draft.slides,boardPages:draft.boardPages}
  const decks=v3MaterialToDecks(material,newSlide,esc)
  return {draft,decks}
}
function v3ContinuityDraftInstall(account,room,state,restore){
  const {draft,decks}=v3ContinuityDraftRead(state,room)
  const ctx={account,id:room.id,revision:state.revision,base:draft,saved:'',conflict:false}
  let recovery=null
  try{recovery=JSON.parse(localStorage.getItem(v3ContinuityDraftKey(account,room.id))||'null')}catch{}
  // A cold return may follow a committed write whose ACK and recovery read
  // were both lost. Rebase only on exact next revision AND full saved payload.
  const recoveredCommit=restore&&recovery&&Number.isSafeInteger(recovery.revision)&&state.revision===recovery.revision+1&&
    v3ContinuityDraftEqual(state.draft,recovery.pending===true?(recovery.attemptedDraft??recovery.draft):recovery.draft)
  if(recoveredCommit){
    recovery={revision:state.revision,draft:recovery.draft}
  }
  // Do not overwrite a newer server revision with an unsent browser draft.
  if(recovery&&recovery.revision!==state.revision)ctx.conflict=true
  if(restore){
    const same=recovery&&recovery.revision===state.revision&&recovery.draft
    const chosen=same?v3ContinuityDraftRead({revision:Math.max(1,state.revision),draft:recovery.draft},room):{draft,decks}
    v3InstallDecks(chosen.decks)
    presentationIndex=chosen.draft.slideIndex;boardIndex=chosen.draft.boardPage
    idx=surface==='board'?boardIndex:presentationIndex
    deck=surface==='board'?boardDeck:presentationDeck
    v3CanvasLoaded='';render();lastSnapshot=snapshot()
  }
  // Disassociate room editing from the reusable lesson/library record.
  v3MaterialEpoch++;v3MaterialId=null;v3MaterialReady=true;v3MaterialFault=false
  v3ContinuityDraft=ctx
  const normalized=v3ContinuityDraftPayload(ctx)
  const dirtyRecovery=restore&&recovery&&recovery.revision===state.revision&&!v3ContinuityDraftEqual(recovery.draft,state.draft)
  ctx.saved=(!restore&&state.revision===0)||dirtyRecovery?'':JSON.stringify(normalized)
  if(recoveredCommit){
    const key=v3ContinuityDraftKey(account,room.id)
    try{if(dirtyRecovery)localStorage.setItem(key,JSON.stringify(recovery));else localStorage.removeItem(key)}catch{}
  }
  v3MaterialStatus(ctx.conflict?'Newer classroom draft found · browser recovery retained':ctx.saved?'Private classroom draft restored':'Unsaved classroom draft recovered')
}
// JSONB preserves values, not object insertion order. Compare the full
// submitted private payload, including notes and all composer fields.
function v3ContinuityDraftEqual(a,b){
  if(a===b)return true
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
  const keys=Object.keys(a)
  return keys.length===Object.keys(b).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(b,k)&&v3ContinuityDraftEqual(a[k],b[k]))
}
// Persist the latest recovery draft and, only when distinct, the exact in-flight payload.
function v3ContinuityDraftRecovery(ctx,draft){
  const pending=ctx.pending
  return {revision:ctx.revision,draft,...(pending?{pending:true,...(!v3ContinuityDraftEqual(pending.draft,draft)?{attemptedDraft:pending.draft}:{})}:{})}
}
const v3ContinuityMaterialSave=v3SaveMaterial
v3SaveMaterial=async function(msg=false){
  if(studioMode!=='live'||!v3RoomId())return v3ContinuityMaterialSave(msg)
  const ctx=v3ContinuityDraft
  if(!v3ContinuityDraftCurrent(ctx))return false
  if(ctx.conflict){if(msg)toast('Newer classroom draft exists. Browser recovery retained; refresh before editing.');return false}
  if(v3ContinuityDraftSaving){await v3ContinuityDraftSaving;return v3ContinuityDraftCurrent(ctx)?v3SaveMaterial(msg):false}
  let draft
  try{draft=v3ContinuityDraftPayload(ctx)}catch(error){if(msg)toast(error.message);return false}
  const key=v3ContinuityDraftKey(ctx.account,ctx.id),fingerprint=JSON.stringify(draft)
  if(!ctx.pending&&ctx.saved===fingerprint)return true
  try{localStorage.setItem(key,JSON.stringify(v3ContinuityDraftRecovery(ctx,draft)))}catch{}
  const acknowledge=(attempt,revision)=>{
    if(!v3ContinuityDraftCurrent(ctx)||ctx.revision!==attempt.revision||revision!==attempt.revision+1)throw Error('Private draft save was not acknowledged.')
    ctx.revision=revision;ctx.base=attempt.draft;ctx.saved=attempt.fingerprint;ctx.pending=null
    const latest=v3ContinuityDraftPayload(ctx)
    try{if(JSON.stringify(latest)===attempt.fingerprint)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify({revision:ctx.revision,draft:latest}))}catch{}
    v3MaterialStatus('Private classroom draft saved');if(msg)toast('Classroom draft saved')
    return true
  }
  const reconcile=async attempt=>{
    if(!v3ContinuityDraftCurrent(ctx)||ctx.revision!==attempt.revision)throw Error('Private classroom scope changed.')
    const state=await v3LiveCall('workspace_get',{roomId:ctx.id})
    if(!v3ContinuityDraftCurrent(ctx)||ctx.revision!==attempt.revision)throw Error('Private classroom scope changed.')
    if(!state||!Number.isSafeInteger(state.revision)||state.revision<attempt.revision)throw Error('Private classroom draft could not be confirmed.')
    if(state.revision===attempt.revision+1&&v3ContinuityDraftEqual(state.draft,attempt.draft))return acknowledge(attempt,state.revision)
    if(state.revision!==attempt.revision){ctx.conflict=true;ctx.pending=null;throw Error('Newer classroom draft exists. Browser recovery retained; refresh before editing.')}
    // An authoritative unchanged revision permits a subsequent explicit retry.
    // The SQL revision guard still prevents a late competing write.
    ctx.pending=null;return false
  }
  v3ContinuityDraftSaving=(async()=>{
    try{
      // A failed recovery read leaves the original attempt pending. Never send
      // a second write before resolving that attempt against the server.
      if(ctx.pending)return await reconcile(ctx.pending)
      const attempt={revision:ctx.revision,draft,fingerprint}
      ctx.pending=attempt
      try{localStorage.setItem(key,JSON.stringify(v3ContinuityDraftRecovery(ctx,draft)))}catch{}
      try{
        const result=await v3LiveCall('workspace_save',{roomId:ctx.id,revision:attempt.revision,draft})
        return acknowledge(attempt,result?.revision)
      }catch(error){
        if(!v3ContinuityDraftCurrent(ctx))throw error
        if(await reconcile(attempt))return true
        throw error
      }
    }catch(error){
      if(v3ContinuityDraftCurrent(ctx)){
        try{localStorage.setItem(key,JSON.stringify(v3ContinuityDraftRecovery(ctx,v3ContinuityDraftPayload(ctx))))}catch{}
        v3MaterialStatus(ctx.conflict?'Newer classroom draft found · browser recovery retained':'Private classroom draft not synced · browser recovery retained')
        if(msg)toast(error.message)
      }
      return false
    }finally{v3ContinuityDraftSaving=null}
  })()
  return v3ContinuityDraftSaving
}
window.addEventListener('pagehide',()=>{
  const ctx=v3ContinuityDraft
  if(!v3ContinuityDraftCurrent(ctx)||ctx.conflict)return
  try{const draft=v3ContinuityDraftPayload(ctx);if(ctx.pending||JSON.stringify(draft)!==ctx.saved)localStorage.setItem(v3ContinuityDraftKey(ctx.account,ctx.id),JSON.stringify(v3ContinuityDraftRecovery(ctx,draft)))}catch{}
})
let v3ContinuityHandoffBusy=false,v3ContinuityActive=null
function v3ContinuityIsActive(){return !!v3ContinuityActive&&v3ContinuityActive.session===session&&v3ContinuityActive.account===window.__v3Account?.id&&v3ContinuityActive.account===user?.id&&v3ContinuityActive.room===v3RoomId()&&studioMode==='live'}
async function v3ContinuityEnterHost(id,account){
  if(v3ContinuityHandoffBusy||!isRoomId(id)||window.__v3Account?.id!==account||user?.id!==account||studioMode!=='live'||v3RoomId()!==id)return false
  v3ContinuityHandoffBusy=true
  try{
    // A confirmed start may have succeeded while the first private workspace
    // read failed. Retry the read without starting a second room or dropping
    // the current prepared deck. An existing revision must be restored by the
    // owner recovery path rather than silently marked saved or overwritten.
    if(!v3ContinuityDraftCurrent(v3ContinuityDraft)){
      try{
        const state=await v3LiveCall('workspace_get',{roomId:id})
        if(window.__v3Account?.id!==account||user?.id!==account||studioMode!=='live'||v3RoomId()!==id)return false
        if(state?.revision!==0)throw Error('Existing classroom draft needs owner recovery. Prepared content retained.')
        v3ContinuityDraftInstall(account,{id,title:session.name},state,false)
      }catch(error){v3MaterialStatus('Private classroom draft handoff unavailable · '+error.message);toast('Private classroom draft not confirmed. Retry before entering.');return false}
    }
    // Even a restored empty revision must have an acknowledged room-owned save.
    if(v3ContinuityDraftCurrent(v3ContinuityDraft)&&v3ContinuityDraft.revision===0)v3ContinuityDraft.saved=''
    if(!v3ContinuityDraftCurrent(v3ContinuityDraft)||!await v3SaveMaterial(false)){
      toast('Private classroom draft has not synced. Retry before entering.');return false
    }
    if(!v3ContinuityDraftCurrent(v3ContinuityDraft)||window.__v3Account?.id!==account||user?.id!==account||v3RoomId()!==id)return false
    // The descriptor is an in-process handoff, never an access credential.
    // Refuse a stale or dirty preparation revision, even after a save ACK.
    const entry=v3StudioLiveEntry(account,id)
    if(!entry){toast('Private preparation changed before entry. Save and retry.');return false}
    // Restore the original Studio in place. The former route supplied a fresh
    // server ownership check: preserve it here before activating any live UI.
    const capturedSession=session
    const current=await v3LiveCall('get',{roomId:entry.roomId})
    const confirmed=v3StudioLiveEntry(account,id)
    if(session!==capturedSession||!confirmed||confirmed.draftRevision!==entry.draftRevision||current?.id!==id||current.teacher!==true||current.mode!=='open'||!['active','paused'].includes(current.status)||!Number.isSafeInteger(current.version)||current.version<confirmed.roomVersion){
      toast('Classroom authority or private preparation changed. Retry before entering.');return false
    }
    session.version=current.version;session.paused=current.status==='paused'
    v3ContinuitySetMetrics(current)
    const alreadyActive=v3ContinuityIsActive()
    if($('overlay')&&!$('overlay').hidden)closeModal()
    hostStudio()
    if(!P.hidden||$('app').inert)return false
    if(!alreadyActive){
      v3CloseRefresh()
      v3ContinuityActive={session,account,room:id}
      v3StartRoster()
      v3CuePrompt=current.presentedPromptId??current.prompt?.id??null
    }
    v3ContinuityReconcileProgram(current)
    if(v3ContinuityIsActive()&&session===capturedSession&&window.__v3Account?.id===account&&user?.id===account)v3RememberPublishedCounts(current,capturedSession,account)
    v3ContinuityRoomUrl(id);updateMode()
    toast('Returned to your existing VibeClass.')
    return true
  }catch(error){toast(error.message||'Classroom entry unavailable. Retry.');return false}
  finally{v3ContinuityHandoffBusy=false}
}
async function v3ContinuityRestore(id){
  const account=window.__v3Account?.id
  if(!isRoomId(id)||!account||user?.id!==account||v3ContinuityRestoreBusy)return false
  if(studioMode==='live'&&v3RoomId()===id)return v3ContinuityEnterHost(id,account)
  if(studioMode==='live'&&v3RoomId())return false
  v3ContinuityRestoreBusy=true
  try{
    if(!await v3ContinuityRefresh()||!v3ContinuityRooms.some(r=>r.id===id&&r.own===true))throw Error('This classroom is not available for your account.')
    const room=await v3LiveCall('get',{roomId:id})
    if(window.__v3Account?.id!==account||user?.id!==account)return false
    if(room?.id!==id||room.teacher!==true||room.mode!=='open'||!['active','paused'].includes(room.status)||!Number.isSafeInteger(room.version)||room.version<0)throw Error('Classroom state could not be confirmed.')
    const restored=v3ContinuityProgram(room)
    const workspace=await v3LiveCall('workspace_get',{roomId:id})
    if(window.__v3Account?.id!==account||user?.id!==account)return false
    if(v3MaterialLoading)await v3MaterialLoading
    if(v3MaterialSaving)await v3MaterialSaving
    if(window.__v3Account?.id!==account||user?.id!==account)return false
    v3ContinuityDraftInstall(account,room,workspace,true)
    session={id,roomId:id,name:room.title,access:'approval',discoveryVisibility:room.discoveryVisibility,started:v3ContinuityStarted(account,id,room),endedAt:null,mic:false,paused:room.status==='paused',people:[],messages:[],events:[],slides:new Set(),boards:new Set(),lastSlide:v3ContinuityLastSlide(room),quizzes:0,note:'',takeHome:'',activity:v3ContinuityActivity(room),version:room.version,chatEnabled:room.chat_enabled!==false}
    program=restored;programBlank=room.presentationBlank===true;programCue='none';studioMode='live';view=restored||programBlank?'program':'draft'
    v3ContinuityRoomUrl(id)
    return await v3ContinuityEnterHost(id,account)
  }catch(error){toast(error.message||'Could not restore classroom. Retry.');return false}
  finally{v3ContinuityRestoreBusy=false}
}
function v3ContinuityReturn(r){
  if(!r||!isRoomId(r.id))return
  if(r.own===true){void v3ContinuityRestore(r.id);return}
  location.assign(classroomJoinHref(r.id)+'&resumeRoom='+encodeURIComponent(r.id))
}
function v3ContinuityResumeHint(){
  const ids=new URL(location.href).searchParams.getAll('resumeRoom')
  if(ids.length===1&&isRoomId(ids[0])&&window.__v3Account?.id&&studioMode!=='live')void v3ContinuityRestore(ids[0])
}
function v3ContinuityPaint(){
  const owner=v3ContinuityOwner(),account=window.__v3Account?.id
  const workspace=$('app')
  if(v3ContinuityIsActive()&&P.hidden&&!workspace.inert){workspace.dataset.v3RoomId=v3RoomId();workspace.dataset.v3SessionRole='teacher';workspace.dataset.v3AccountId=account;workspace.dataset.v3ClassroomWorkspace='true';workspace.dataset.v3StudioLive='original'}
  else{delete workspace.dataset.v3RoomId;delete workspace.dataset.v3SessionRole;delete workspace.dataset.v3AccountId;delete workspace.dataset.v3ClassroomWorkspace;delete workspace.dataset.v3StudioLive}
  v3ContinuityPaintMetrics()
  const label=!account?'Go Live':owner?v3ContinuityLabel(owner):v3ContinuityKnown?'Go Live':'Check classroom'
  for(const b of document.querySelectorAll('[data-do="start"]')){
    if(b.dataset.v3ContinuityLabel!==label){b.textContent=label;b.dataset.v3ContinuityLabel=label}
    b.classList.toggle('v3-live-return',!!owner)
  }
  let links=P.querySelector('[data-v3-continuity]')
  const rows=owner?[owner,...v3ContinuityRooms.filter(r=>r!==owner)]:v3ContinuityRooms
  const key=JSON.stringify(rows.map(r=>[r.id,r.own,r.waitingStatus,r.title,r.status]))
  const content=P.querySelector('.p-main')
  if(!P.hidden&&account&&rows.length&&content){
    if(!links){links=document.createElement('nav');links.dataset.v3Continuity='';links.setAttribute('aria-label','Current classrooms')}
    // Keep the approved product header and navigation in their original grid tracks.
    if(links.parentElement!==content)content.prepend(links)
    if(links.dataset.key!==key){
      links.replaceChildren();links.dataset.key=key
      for(const r of rows){const b=document.createElement('button');b.type='button';b.className='v3-live-return';b.textContent=v3ContinuityLabel(r);if(r.title)b.setAttribute('title',r.title);b.onclick=()=>v3ContinuityReturn(r);links.append(b)}
    }
  }else links?.remove()
  const top=$('app').querySelector('.top')
  let browse=$('v3BrowseLive')
  if(v3ContinuityIsActive()&&top&&!browse){
    browse=document.createElement('button');browse.id='v3BrowseLive';browse.type='button';browse.className='secondary';browse.textContent='Browse VibeSchool';browse.onclick=()=>go('home');top.append(browse)
  }else if(!v3ContinuityIsActive())browse?.remove()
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
  if(v3ContinuityRestoreBusy)return false
  if(!window.__v3Account?.id)return true
  if(!await v3ContinuityRefresh()){toast('Classroom status unavailable. Retry before starting.');return false}
  const owner=v3ContinuityOwner()
  if(owner){v3ContinuityReturn(owner);return false}
  return true
}
doAction=function(action){if(action==='start'){void(async()=>{if(await v3ContinuityCanStart())v3ContinuityAction(action)})();return}return v3ContinuityAction(action)}
openReady=async function(...args){if(await v3ContinuityCanStart())return v3ContinuityReady(...args)}
beginLive=async function(...args){if(!await v3ContinuityCanStart())return;try{
  const result=await v3ContinuityStart(...args),id=v3RoomId(),account=window.__v3Account?.id
  if(id&&account&&studioMode==='live'){
    try{localStorage.setItem(v3ContinuityStartKey(account,id),String(session.started))}catch{}
    v3ContinuityRoomUrl(id)
    await v3ContinuityEnterHost(id,account)
  }
  return result
}finally{await v3ContinuityRefresh()}}
finishSession=async function(...args){const id=v3RoomId(),account=window.__v3Account?.id
try{if(v3ContinuityDraftCurrent(v3ContinuityDraft))await v3SaveMaterial(false);return await v3ContinuityFinish(...args)}finally{
  if(studioMode==='ended'){v3ContinuityActive=null;v3ContinuityDraft=null;v3MaterialReady=false;v3MaterialId=null;v3ContinuityRoomUrl(null);try{localStorage.removeItem(v3ContinuityStartKey(account,id))}catch{}}
  await v3ContinuityRefresh()
}}
updateMode=function(...args){const result=v3ContinuityMode(...args);v3ContinuityPaint();return result}
const v3ContinuityStyle=document.createElement('style')
v3ContinuityStyle.textContent=`
#app[data-v3-studio-live=original][data-v3-session-role=teacher] #sessionClock,#app[data-v3-studio-live=original][data-v3-session-role=teacher] #v3RegisteredVibers{display:inline-flex;align-items:center;flex:0 0 auto;white-space:nowrap;font-variant-numeric:tabular-nums}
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
window.addEventListener('online',()=>{void v3ContinuityRefresh();v3ContinuityResumeHint()})
window.addEventListener('pageshow',v3ContinuityResumeHint)
setInterval(()=>{if(!document.hidden)void v3ContinuityRefresh()},4000)
queueMicrotask(()=>{void v3ContinuityRefresh();v3ContinuityResumeHint()})
