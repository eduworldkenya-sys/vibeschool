// Bound inside the approved V3 creator IIFE; the canonical room command owns all evidence.
// Archive state is kept in memory only; private reflections are never written to draft storage.
let v3Archive=null,v3ArchiveRoom=null,v3ArchiveOwner=null,v3ArchiveRequest=0,v3ArchiveEnding=false,v3ReflectionDraft=null
async function v3ArchiveCall(action,payload={}){
  const owner=window.__v3Account?.id
  if(!owner||user?.id!==owner)throw Error('Sign in to use VibeClass.')
  const result=await v3LiveCall(action,payload)
  if(window.__v3Account?.id!==owner||user?.id!==owner)throw Error('Your account changed. Reopen VibeClass.')
  return result
}
const v3ArchiveArray=value=>Array.isArray(value)?value:[]
const v3ArchiveDate=value=>{
  if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))return 'Not recorded'
  return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))
}
const v3ArchiveNumber=value=>Number.isFinite(value)&&value>=0?String(value):'Not recorded'
const v3ArchiveDuration=value=>{
  if(!Number.isFinite(value)||value<0)return 'Not recorded'
  const seconds=Math.floor(value)
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(x=>String(x).padStart(2,'0')).join(':')
}
const v3ArchiveKind=kind=>({teach:'Slide presented',board:'Whiteboard presented',quiz:'Quiz launched',poll:'Poll launched',exercise:'Exercise launched',clock:'Clock presented'})[kind]||'Teaching content presented'
function v3ArchiveAllowed(){return !!v3ArchiveOwner&&window.__v3Account?.id===v3ArchiveOwner&&user?.id===v3ArchiveOwner}
function v3ArchiveBack(){
  ++v3ArchiveRequest;v3Archive=null;v3ArchiveRoom=null;v3ArchiveOwner=null;v3ReflectionDraft=null
  summary.hidden=true;summary.replaceChildren();studioMode='prepare';view='draft';session=null;program=null;programBlank=false;programCue='none';resetInspectorLabels();updateMode();render()
}
function v3ShowArchive(roomId,archive){
  v3ArchiveRoom=roomId;v3ArchiveOwner=window.__v3Account?.id;v3Archive=archive&&archive.sessionId===roomId?archive:null;v3ReflectionDraft=null
  summaryTab='Overview';renderSummary()
}
async function v3OpenArchive(roomId){
  const request=++v3ArchiveRequest
  try{
    const archive=await v3ArchiveCall('archive_get',{roomId})
    if(request!==v3ArchiveRequest)return
    if(!$('overlay').hidden)closeModal()
    v3ShowArchive(roomId,archive)
  }catch(error){if(request===v3ArchiveRequest)toast(error.message)}
}
finishSession=async function(){
  if(!session||!v3RoomId()||v3ArchiveEnding)return
  const roomId=v3RoomId()
  v3ArchiveEnding=true
  try{
    let ended
    try{
      const current=await v3ArchiveCall('get',{roomId})
      if(current?.id!==roomId||!Number.isInteger(current.version))throw Error('Classroom state is unavailable.')
      ended=current.status==='ended'?current:await v3ArchiveCall('end',{roomId,version:current.version})
    }catch(error){
      // Recover an acknowledged end after a lost response; never invent termination.
      const recovered=await v3ArchiveCall('get',{roomId}).catch(()=>null)
      if(recovered?.status!=='ended')throw error
      ended=recovered
    }
    // Some existing command transports acknowledge end with a revision only.
    // Re-read the canonical room; never interpret an incomplete response as ended.
    if(ended?.id!==roomId||ended.status!=='ended'){
      ended=await v3ArchiveCall('get',{roomId})
    }
    if(ended?.id!==roomId||ended.status!=='ended')throw Error('Classroom termination was not confirmed.')
    v3StopRoster();v3CloseRefresh();session.mic=false;session.activity=null
    if(Number.isInteger(ended.version))session.version=ended.version
    if(surface==='board')switchSurface('slides')
    studioMode='ended';view='draft';v3ShowArchive(roomId,ended.archive)
  }catch(error){uStatus(error.message);toast('Class was not ended on the server. Try again.')}
  finally{v3ArchiveEnding=false}
}
renderSummary=function(){
  if(!v3ArchiveAllowed()){summary.hidden=true;summary.replaceChildren();return}
  summary.hidden=false
  const a=v3Archive,events=v3ArchiveArray(a?.deliveryTimeline),attendance=v3ArchiveArray(a?.attendance),responses=v3ArchiveArray(a?.responses),resources=v3ArchiveArray(a?.sharedResources),assignments=v3ArchiveArray(a?.followupAssignments)
  const completeDelivery=typeof a?.deliveryRecordingStartedAt==='string'&&Array.isArray(a.deliveryTimeline)
  const activities=['quiz','poll','exercise']
  const countKinds=kinds=>completeDelivery?String(new Set(events.filter(e=>kinds.includes(e.kind)).map(e=>e.promptId)).size):'Not recorded'
  const participantName=id=>attendance.find(p=>p.studentId===id)?.name||'Viber'
  const stat=(label,value)=>'<div class="stat"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong></div>'
  const row=(label,value)=>'<div class="stateRow"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>'
  const empty=message=>'<p class="muted">'+esc(message)+'</p>'
  const tabs=[['Overview','slides'],['Delivery','flow'],['Vibers','users'],['Follow-up','note']]
  let body=''
  if(!a)body='<div class="hint">Class ended on the server, but archive evidence is unavailable. No local statistics have been substituted.</div><button class="secondary" id="archiveRetry">Reload archive</button>'
  else if(summaryTab==='Overview')body='<p class="muted">'+esc(a.title)+' · Saved classroom evidence</p><div class="summaryStats">'+
    stat('Teaching start',v3ArchiveDate(a.teachingStartedAt))+stat('Teaching end',v3ArchiveDate(a.endedAt))+stat('Duration',v3ArchiveDuration(a.durationSeconds))+stat('Vibers recorded',v3ArchiveNumber(a.joinedCount))+stat('Slides presented',countKinds(['teach']))+stat('Whiteboards presented',countKinds(['board']))+stat('Activities launched',countKinds(activities))+stat('Vibers with recorded responses',Array.isArray(a.responses)?String(new Set(responses.map(x=>x.studentId)).size):'Not recorded')+stat('Currently shared resources',Array.isArray(a.sharedResources)?String(resources.length):'Not recorded')+'</div><div class="hint">Attendance is based on server observations, not proof of attention. '+(completeDelivery?'Counts show distinct recorded prompts.':'Earlier delivery history is incomplete; unavailable totals are not estimated.')+'</div>'
  else if(summaryTab==='Delivery')body='<p class="muted">Server-recorded presentation transitions and submitted responses.</p>'+(!completeDelivery?'<div class="hint">Earlier delivery evidence was not recorded.</div>':'')+(events.length?events.map(e=>'<div class="summaryEvent">'+ico(e.kind==='board'?'board':activities.includes(e.kind)?'quiz':'slides')+'<span>'+esc(v3ArchiveKind(e.kind))+'</span><small>'+esc(v3ArchiveDate(e.at))+'</small></div>').join(''):empty(completeDelivery?'No presentation transitions recorded.':'Not recorded'))+'<h2>Assessment responses</h2>'+(responses.length?responses.map(r=>'<div class="panelCard">'+row(participantName(r.studentId),v3ArchiveDate(r.submittedAt))+'<p>'+esc(r.body)+'</p></div>').join(''):empty('No submitted responses recorded.'))
  else if(summaryTab==='Vibers')body='<p class="muted">Recorded joins, confirmed departures and observed attendance intervals. A network interruption is not a confirmed departure.</p>'+(attendance.length?attendance.map(p=>'<div class="panelCard"><strong>'+esc(p.name||'Viber')+'</strong>'+row('First join',v3ArchiveDate(p.joinedAt))+row('Last observed',v3ArchiveDate(p.lastSeenAt))+row('Observed attendance',v3ArchiveDuration(p.observedAttendanceSeconds))+row('Confirmed departure',v3ArchiveDate(p.leftAt))+row('Class closed',v3ArchiveDate(p.closedAt))+v3ArchiveArray(p.departures).map(i=>row('Departure',v3ArchiveDate(i))).join('')+v3ArchiveArray(p.rejoins).map(i=>row('Rejoin',v3ArchiveDate(i))).join('')+v3ArchiveArray(p.observedIntervals).map(i=>row('Observed interval',v3ArchiveDate(i.from)+' – '+v3ArchiveDate(i.to))).join('')+'</div>').join(''):empty('No participant evidence recorded.'))
  else body='<div class="field"><label for="reflection">Private teacher reflection</label><textarea id="reflection" maxlength="8000" placeholder="What went well? What will you improve?">'+esc(v3ReflectionDraft??a.privateReflection??'')+'</textarea><button class="secondary" id="saveArchiveReflection">Save private reflection</button></div><h2>Currently shared resources</h2>'+(resources.length?resources.map(r=>row(r.title,v3ArchiveDate(r.sharedAt))).join(''):empty('No currently shared classroom resources.'))+'<h2>Follow-up assignments</h2>'+(assignments.length?assignments.map(r=>row(r.title,r.revoked?'Revoked':v3ArchiveDate(r.createdAt))+(!r.revoked?'<button class="secondary" data-archive-revoke="'+esc(r.id)+'">Revoke access</button>':'')).join(''):empty('No follow-up assignments recorded.'))+'<button class="secondary" id="archiveAssign">Assign saved lesson</button><div class="hint">Resource and assignment access remains governed by VibeClass. Revoked materials are not made available through this summary.</div>'
  summary.innerHTML='<header class="top"><div class="brand"><span class="logo"></span>VibeStudio</div><span class="sep"></span><strong>Session summary</strong><span class="modechip">VibeClass ended</span><div style="flex:1"></div><span class="muted">'+esc(a?.title||'Session summary')+'</span></header><main class="summaryMain"><aside class="panel summaryRail">'+tabs.map(([n,i])=>'<button class="'+(summaryTab===n?'selected':'')+'" data-summary="'+n+'">'+ico(i)+n+'</button>').join('')+'</aside><section class="panel summaryContent"><h1>'+esc(summaryTab==='Overview'?'Class ended':summaryTab)+'</h1>'+body+'</section></main><footer class="panel summaryFooter" style="flex-wrap:wrap"><button class="secondary" id="archiveHistory">'+ico('folder')+' Past classes</button><button class="secondary" id="exportSummary" '+(!a?'disabled':'')+'>'+ico('save')+' Export summary</button><button class="primary" id="returnStudio">'+ico('back')+' Back to VibeStudio</button></footer>'
  summary.querySelectorAll('[data-summary]').forEach(b=>b.onclick=()=>{summaryTab=b.dataset.summary;renderSummary()})
  $('archiveRetry')?.addEventListener('click',()=>v3OpenArchive(v3ArchiveRoom))
  $('archiveHistory').onclick=v3OpenArchiveHistory
  $('returnStudio').onclick=v3ArchiveBack
  $('exportSummary').onclick=()=>{if(a&&v3ArchiveAllowed())downloadBlob(new Blob([JSON.stringify(a,null,2)],{type:'application/json'}),'vibeclass-private-summary.json')}
  $('archiveAssign')?.addEventListener('click',v3ArchiveAssign)
  summary.querySelectorAll('[data-archive-revoke]').forEach(b=>b.onclick=()=>v3ArchiveRevoke(b.dataset.archiveRevoke))
  if($('reflection'))$('reflection').oninput=e=>{v3ReflectionDraft=e.target.value}
  if($('saveArchiveReflection'))$('saveArchiveReflection').onclick=async()=>{
    const button=$('saveArchiveReflection'),roomId=v3ArchiveRoom,request=v3ArchiveRequest,value=$('reflection').value
    button.disabled=true
    try{const saved=await v3ArchiveCall('archive_reflection_save',{roomId,reflection:value,revision:a.reflectionRevision})
      if(v3ArchiveAllowed()&&roomId===v3ArchiveRoom&&request===v3ArchiveRequest){v3Archive={...a,privateReflection:saved.reflection,reflectionRevision:saved.revision};v3ReflectionDraft=null;renderSummary();toast('Private reflection saved.')}
    }catch(error){toast(error.message)}finally{button.disabled=false}
  }
}
async function v3ArchiveRefresh(roomId){
  const archive=await v3ArchiveCall('archive_get',{roomId})
  if(!v3ArchiveAllowed()||roomId!==v3ArchiveRoom||archive?.sessionId!==roomId)return
  v3Archive=archive;renderSummary()
}
async function v3ArchiveAssign(){
  if(!v3ArchiveAllowed()||!v3ArchiveRoom)return
  const roomId=v3ArchiveRoom,request=v3ArchiveRequest
  try{
    const library=await v3ArchiveCall('materials_list')
    if(request!==v3ArchiveRequest||roomId!==v3ArchiveRoom||!v3ArchiveAllowed())return
    const materials=v3ArchiveArray(library?.materials).filter(m=>Number.isInteger(m.revision)&&m.revision>0)
    if(!materials.length){toast('Save a lesson in VibeStudio before assigning follow-up.');return}
    modal('Assign follow-up','<div class="hint">Only currently eligible Vibers who joined this ended classroom can receive the saved lesson.</div><div class="field"><label for="archiveMaterial">Saved lesson</label><select id="archiveMaterial">'+materials.map((m,i)=>'<option value="'+i+'">'+esc(m.title)+'</option>').join('')+'</select></div>','<button class="secondary" id="modalDone">Cancel</button><button class="primary" id="archiveAssignConfirm">Assign to Vibers</button>')
    const assignmentId=crypto.randomUUID()
    $('archiveAssignConfirm').onclick=async()=>{
      const button=$('archiveAssignConfirm'),select=$('archiveMaterial'),material=materials[Number(select.value)]
      if(!material)return
      button.disabled=true;select.disabled=true
      try{
        await v3ArchiveCall('archive_followup_create',{roomId,assignmentId,materialId:material.id,revision:material.revision})
        if(request===v3ArchiveRequest&&v3ArchiveAllowed()){closeModal();await v3ArchiveRefresh(roomId);toast('Follow-up assigned.')}
      }catch(error){toast(error.message)}finally{button.disabled=false}
    }
  }catch(error){toast(error.message)}
}
function v3ArchiveRevoke(assignmentId){
  if(!v3ArchiveAllowed()||!v3ArchiveRoom)return
  const roomId=v3ArchiveRoom,request=v3ArchiveRequest
  modal('Revoke follow-up access','<div class="hint">Vibers will no longer be able to open this assignment. The archive will retain the revocation record.</div>','<button class="secondary" id="modalDone">Cancel</button><button class="danger" id="archiveRevokeConfirm">Revoke access</button>')
  $('archiveRevokeConfirm').onclick=async()=>{
    const button=$('archiveRevokeConfirm');button.disabled=true
    try{await v3ArchiveCall('archive_followup_revoke',{roomId,assignmentId});if(request===v3ArchiveRequest&&v3ArchiveAllowed()){closeModal();await v3ArchiveRefresh(roomId);toast('Follow-up access revoked.')}}
    catch(error){toast(error.message)}finally{button.disabled=false}
  }
}
function v3OpenArchiveHistory(){
  if(!window.__v3Account?.id||user?.id!==window.__v3Account.id)return
  let offset=0,loadId=0
  modal('Past classes','<div class="field"><label for="archiveSearch">Search title</label><input id="archiveSearch" maxlength="120" placeholder="Search classroom"></div><div class="field"><label for="archiveFrom">From (UTC date)</label><input type="date" id="archiveFrom"></div><div class="field"><label for="archiveTo">To (UTC date)</label><input type="date" id="archiveTo"></div><button class="secondary" id="archiveSearchButton">Search</button><div id="archiveRows" aria-live="polite"></div><button class="secondary" id="archiveMore" hidden>Load more</button>')
  const load=async(append=false)=>{
    const rows=$('archiveRows'),more=$('archiveMore'),request=++loadId
    if(!rows||!more)return
    more.disabled=true;if(!append){offset=0;rows.textContent='Loading saved classes…'}
    try{
      const query=$('archiveSearch').value.trim(),from=$('archiveFrom').value,to=$('archiveTo').value
      const data=await v3ArchiveCall('archive_list',{query,offset,...(from?{from}:{}),...(to?{to}:{})})
      if(request!==loadId||$('archiveRows')!==rows||$('overlay').hidden)return
      const entries=v3ArchiveArray(data)
      if(!append)rows.replaceChildren()
      if(!entries.length&&!append)rows.textContent='No matching saved classes.'
      for(const item of entries){
        const button=document.createElement('button');button.type='button';button.className='choice'
        button.textContent=(item.title||'Classroom')+' · '+(item.teachingStartedAt?'Started '+v3ArchiveDate(item.teachingStartedAt):'Created '+v3ArchiveDate(item.startedAt)+' · actual start not recorded')
        button.onclick=()=>v3OpenArchive(item.id);rows.append(button)
      }
      offset+=entries.length;more.hidden=entries.length<30||offset>9999
    }catch(error){if(request===loadId&&$('archiveRows')===rows)rows.textContent=error.message}
    finally{more.disabled=false}
  }
  $('archiveSearchButton').onclick=()=>load();$('archiveMore').onclick=()=>load(true);void load()
}
// Insert into the existing modal body, not its constrained mobile footer.
const v3OpenReadyArchive=openReady
openReady=function(){
  v3OpenReadyArchive()
  // Preserve the canonical Go Live control and its server-backed handler.
  const body=$('modalBody')
  if(body){
    const history=document.createElement('button');history.type='button';history.className='secondary';history.textContent='Past classes'
    history.onclick=v3OpenArchiveHistory;body.prepend(history)
  }
}
