// Runs in an isolated closure inside the approved product IIFE.
const v3SchedClient=createSchedulingClient()
let v3SchedPublic=[],v3SchedRsvps=[],v3SchedExperts=[],v3SchedPhase='loading',v3BookPhase='loading',v3SchedError='',v3BookError='',v3SchedBusy=false,v3SchedLoadGeneration=0
let v3SchedSignedIn=false,v3SchedCanManage=false
const v3SchedUuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const v3SchedTime=value=>new Date(value).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
const v3SchedMinutes=row=>Math.round((Date.parse(row.ends_at)-Date.parse(row.starts_at))/60000)
const v3SchedRow=row=>({...row,when:row.starts_at,duration:v3SchedMinutes(row),desc:row.description||'',category:'General',access:'public',host:row.host_name||nm(),color:'blue',icon:'calendar',live:row.is_live===true,scheduleEvent:true})
const v3SchedValid=row=>row&&v3SchedUuid.test(row.id)&&typeof row.title==='string'&&Number.isFinite(Date.parse(row.starts_at))&&Number.isFinite(Date.parse(row.ends_at))
const v3SchedRender=()=>{if(!P.hidden&&['home','discover','market','schedule','saved','profile'].includes(route))renderProduct()}
function v3SchedState(phase,error,emptyTitle){
  if(phase==='loading')return '<p class="p-muted" role="status">Loading…</p>'
  if(phase==='error')return '<div role="alert"><p>'+E(error)+'</p>'+B('Retry',null,'vsched:refresh')+'</div>'
  if(phase==='unauthorized')return '<p class="p-muted">Sign in to manage your schedule.</p>'+B('Sign in','user','go:auth')
  return empty(emptyTitle,'',B('Refresh',null,'vsched:refresh'))
}
async function v3SchedRefresh(){
  const generation=++v3SchedLoadGeneration
  const accountId=user?.id||null
  v3SchedPhase='loading';v3BookPhase=accountId?'loading':'unauthorized';v3SchedRender()
  const jobs=[v3SchedClient.listSchedule(),accountId?v3SchedClient.listAppointments():Promise.resolve(null)]
  const [publicResult,bookResult]=await Promise.allSettled(jobs)
  if(generation!==v3SchedLoadGeneration||(user?.id||null)!==accountId)return
  if(publicResult.status==='fulfilled'){
    const data=publicResult.value
    v3SchedPublic=data.events.filter(v3SchedValid).map(v3SchedRow)
    schedule=data.mine.filter(v3SchedValid).map(v3SchedRow).filter(x=>!x.cancelled_at)
    v3SchedRsvps=data.rsvps.filter(id=>typeof id==='string'&&v3SchedUuid.test(id))
    v3SchedSignedIn=data.signedIn===true;v3SchedCanManage=data.canManage===true
    v3SchedPhase='ready';v3SchedError=''
  }else{
    v3SchedPublic=[];schedule=[];v3SchedRsvps=[];v3SchedCanManage=false;v3SchedSignedIn=false
    v3SchedPhase='error';v3SchedError=publicResult.reason?.message||'Schedule unavailable.'
  }
  if(bookResult.status==='fulfilled'&&bookResult.value?.signedIn===true){
    bookings=bookResult.value.bookings.filter(v3SchedValid)
    v3BookPhase='ready';v3BookError=''
  }else if(bookResult.status==='rejected'){
    bookings=[];v3BookPhase=bookResult.reason?.status===401||bookResult.reason?.status===403?'unauthorized':'error';v3BookError=bookResult.reason?.message||'Appointments unavailable.'
  }else{bookings=[];v3BookPhase='unauthorized'}
  v3SchedRender()
}
function v3SchedPublicCard(row){
  return '<article class="p-card p-tile"><div class="p-cover" data-color="blue">'+I('calendar')+(row.live?'<span class="p-live">Live now</span>':'')+'</div><div><h3>'+E(row.title)+'</h3><p>'+E(v3SchedTime(row.starts_at))+' · '+E(v3SchedMinutes(row))+' min</p></div><div class="p-host"><span class="p-initial">'+E(initials(row.host))+'</span>'+E(row.host)+'</div><div class="p-actions">'+B(row.live?'View live class':'Details','calendar','vsched:event:'+row.id,'primary')+'</div></article>'
}
function v3SchedList(){
  const now=Date.now()
  if(!user||v3SchedPhase==='ready'&&!v3SchedSignedIn)return v3SchedState('unauthorized','','No scheduled sessions')
  if(v3SchedPhase!=='ready')return v3SchedState(v3SchedPhase,v3SchedError,'No scheduled sessions')
  const rows=schedule.filter(x=>!x.cancelled_at&&Date.parse(x.ends_at)>now)
  if(!rows.length)return empty('No upcoming sessions','',B('Schedule a session','calendar','vsched:new','primary'))
  return rows.map(row=>'<div class="p-row"><span class="p-initial">'+I('calendar')+'</span><div><strong>'+E(row.title)+'</strong><small>'+E(v3SchedTime(row.starts_at))+' · '+E(v3SchedMinutes(row))+' min</small></div><div class="p-actions">'+(row.room_id?B('Resume','live','vsched:start:'+row.id,'primary'):B('Prepare','slides','vsched:prepare:'+row.id)+B('Edit','edit','vsched:edit:'+row.id)+B('Start','live','vsched:start:'+row.id,'primary')+B('Cancel',null,'vsched:cancel:'+row.id,'danger'))+'</div></div>').join('')
}
bookingList=function(){
  let body
  if(v3BookPhase!=='ready'||!bookings.length)body=v3SchedState(v3BookPhase,v3BookError,'No appointments')
  else body=bookings.map(row=>'<div class="p-row"><span class="p-initial">'+I('calendar')+'</span><div><strong>'+E(row.title)+'</strong><small>'+E(row.expert_name||'Expert')+' · '+E(v3SchedTime(row.starts_at))+' · '+E(v3SchedMinutes(row))+' min</small></div><span class="p-status">'+E(row.status)+'</span><div class="p-actions">'+(row.can_accept?B('Accept','check','vsched:accept:'+row.id,'primary'):'')+(row.can_decline?B('Decline',null,'vsched:decline:'+row.id):'')+(row.can_reschedule?B('Reschedule','calendar','vsched:reschedule:'+row.id):'')+(row.can_cancel?B('Cancel',null,'vsched:booking-cancel:'+row.id,'danger'):'')+'</div></div>').join('')
  return '<section class="p-card"><div class="p-title"><h2>Private appointments</h2>'+B('Request appointment','plus','vsched:book')+'</div><p class="p-muted">Agree on a time. No payment or private-room access is granted.</p>'+body+'</section>'
}
schedulePage=function(){
  const upcoming=v3SchedPhase==='ready'&&v3SchedPublic.length?v3SchedPublic.map(v3SchedPublicCard).join(''):v3SchedState(v3SchedPhase,v3SchedError,'No public upcoming sessions')
  return '<div class="p-wrap">'+title('Schedule','',B('Schedule a session','plus','vsched:new','primary'))+'<section class="p-card"><h2>My upcoming sessions</h2>'+v3SchedList()+'</section>'+bookingList()+'<section class="p-block"><div class="p-title"><h2>Upcoming public sessions</h2>'+B('Refresh',null,'vsched:refresh')+'</div><div class="p-grid two">'+upcoming+'</div></section></div>'
}
// The V3 discovery binding supplies actual Live Now rooms separately.
// Only current server-confirmed scheduled rows may reach this compatibility surface.
rooms=function(){return [...v3SchedPublic]}
card=function(row){const current=v3SchedPublic.find(x=>x.id===row?.id);return current?v3SchedPublicCard(current):''}
openSession=function(id){const row=v3SchedPublic.find(x=>x.id===id);if(row)v3SchedOpen(row);else toast('Session unavailable. Refresh discovery.')}
const v3SchedPriorFiltered=filtered
filtered=function(){if(v3SchedPhase!=='ready'&&filter==='Upcoming')return v3SchedState(v3SchedPhase,v3SchedError,'No upcoming sessions');return v3SchedPriorFiltered()}
const v3SchedPriorZone=hubZone
hubZone=function(){
  const result=v3SchedPriorZone()
  if(zoneTab!=='Upcoming')return result
  const marker='<div class="p-grid hub-grid"></div>'
  return result.includes(marker)?result.replace(marker,'<div class="p-grid hub-grid">'+v3SchedState(v3SchedPhase,v3SchedError,'No matching upcoming sessions')+'</div>'):result
}
const v3SchedPriorHubHome=hubHome
hubHome=function(){
  const result=v3SchedPriorHubHome()
  if(!user||v3SchedPhase==='ready'&&schedule.some(x=>Date.parse(x.starts_at)>Date.now()))return result
  const end=result.lastIndexOf('</div>')
  return end<0?result:result.slice(0,end)+section('Your next session','',v3SchedState(v3SchedPhase,v3SchedError,'No upcoming sessions'),B('Schedule','right','go:schedule'))+result.slice(end)
}
const v3SchedPriorSaved=hubSaved
hubSaved=function(){
  const rows=v3SchedPublic.filter(x=>v3SchedRsvps.includes(x.id))
  return v3SchedPriorSaved()+section('Saved classes','',rows.length?hubGrid(rows.map(v3SchedPublicCard)):v3SchedState(v3SchedPhase,v3SchedError,'No saved classes'))
}
const v3SchedPriorHome=home
home=function(){
  let result=v3SchedPriorHome()
  if(v3SchedPhase!=='ready'||!v3SchedPublic.some(x=>!x.live)){
    const marker='<div class="p-grid two"></div>'
    if(result.includes(marker))result=result.replace(marker,'<div class="p-grid two">'+v3SchedState(v3SchedPhase,v3SchedError,'No upcoming sessions')+'</div>')
  }
  return result
}
function v3SchedOpen(row){
  const ownRow=schedule.find(x=>x.id===row.id)
  dialog(row.title,'<p>'+E(row.description||'')+'</p><p>'+E(row.host)+' · '+E(v3SchedTime(row.starts_at))+'</p><div class="p-actions">'+(ownRow?B(ownRow.room_id?'Resume':'Prepare','slides','vsched:'+(ownRow.room_id?'start':'prepare')+':'+row.id,'primary'):row.live?B('Join live class','live','vsched:join:'+row.id,'primary'):B(v3SchedRsvps.includes(row.id)?'Remove saved class':'Save class','bookmark','vsched:rsvp:'+row.id))+'</div><small>Saving a class does not grant admission or send a reminder.</small>')
}
function v3SchedLocalValue(value){if(!value)return dateDefault();const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function v3SchedForm(row){
  dialog(row?'Edit scheduled session':'Schedule a session','<div class="p-form"><label>Session title<input id="v3SchedTitle" maxlength="120" value="'+E(row?.title||'')+'"></label><label>Starts (your local time)<input id="v3SchedWhen" type="datetime-local" value="'+E(v3SchedLocalValue(row?.starts_at))+'"></label><label>Duration (minutes)<input id="v3SchedDuration" type="number" min="1" max="120" value="'+E(row?v3SchedMinutes(row):45)+'"></label><label>Description<textarea id="v3SchedDesc" maxlength="1200">'+E(row?.description||'')+'</textarea></label><p class="p-muted">Public · free</p>'+B('Save session','calendar','vsched:save:'+(row?.id||''),'primary')+'</div>')
}
function v3SchedRange(prefix){
  const starts_at=localSessionTime($(prefix+'When').value),minutes=Number($(prefix+'Duration').value)
  if(!Number.isInteger(minutes)||minutes<1||minutes>120)throw Error('Choose 1–120 minutes.')
  return {starts_at,ends_at:new Date(Date.parse(starts_at)+minutes*60000).toISOString()}
}
async function v3SchedBook(target){
  if(!guard('book:'+target))return
  try{
    const response=await fetch('/api/onlineteacherv1/marketplace/listings',{credentials:'same-origin',cache:'no-store'})
    const data=await response.json()
    if(!response.ok||!Array.isArray(data.tutors))throw Error(data.error||'Experts unavailable.')
    v3SchedExperts=data.tutors.filter(x=>v3SchedUuid.test(x.profile_id)&&x.profile_id!==user?.id&&typeof x.display_name==='string')
    if(!v3SchedExperts.length){dialog('Request appointment','<p>No eligible experts are available.</p>');return}
    const exact=v3SchedExperts.find(x=>x.profile_id===target)
    dialog('Request appointment','<div class="p-form"><label>Expert<select id="v3BookExpert">'+v3SchedExperts.map(x=>'<option value="'+E(x.profile_id)+'" '+(x===exact?'selected':'')+'>'+E(x.display_name)+'</option>').join('')+'</select></label><label>Topic<input id="v3BookTitle" maxlength="120"></label><label>Starts (your local time)<input id="v3BookWhen" type="datetime-local" value="'+E(dateDefault())+'"></label><label>Duration (minutes)<input id="v3BookDuration" type="number" min="1" max="120" value="60"></label>'+B('Send request','send','vsched:book-save','primary')+'</div>')
  }catch(error){dialog('Request appointment','<p role="alert">'+E(error.message)+'</p>'+B('Retry',null,'vsched:book:'+target))}
}
function v3SchedReschedule(row){
  dialog('Propose a new time','<div class="p-form"><p>The other participant must accept the new time.</p><label>Starts (your local time)<input id="v3BookWhen" type="datetime-local" value="'+E(v3SchedLocalValue(row.starts_at))+'"></label><label>Duration (minutes)<input id="v3BookDuration" type="number" min="1" max="120" value="'+E(v3SchedMinutes(row))+'"></label>'+B('Propose new time','calendar','vsched:reschedule-save:'+row.id,'primary')+'</div>')
}
function v3SchedPrepare(row){
  if(!guard('studio'))return
  if(studioMode==='live'&&v3RoomId()!==row.room_id)throw Error('End the active class before preparing another session.')
  hostStudio()
  if(studioMode==='prepare'){if(surface==='board')switchSurface('slides');deck.title=row.title;changed();render();updateMode()}
}
async function v3SchedStart(row){
  const result=await v3SchedClient.updateSchedule({action:'start',id:row.id})
  if(!v3SchedUuid.test(result.room_id))throw Error('Invalid classroom response.')
  const room=await v3LiveCall('get',{roomId:result.room_id})
  if(room.id!==result.room_id||room.teacher!==true||room.mode!=='open')throw Error('Classroom access denied.')
  if(studioMode==='live'&&v3RoomId()===room.id){hostStudio();return}
  v3SchedPrepare({...row,room_id:room.id})
  session={id:room.id,roomId:room.id,name:room.title||row.title,access:'public',started:Date.now(),endedAt:null,mic:false,paused:room.status==='paused',people:[],messages:[],events:[],slides:new Set(),boards:new Set(),lastSlide:null,quizzes:0,note:'',takeHome:'',activity:null,version:room.version||0,chatEnabled:room.chat_enabled!==false}
  program=null;programBlank=false;studioMode='live';view='draft';programCue='none';save(false);updateMode()
  toast('Scheduled VibeClass ready')
}
async function v3SchedAction(command,id=''){
  if(command==='refresh'){await v3SchedRefresh();return}
  if(command==='event'){const row=v3SchedPublic.find(x=>x.id===id);if(row)v3SchedOpen(row);return}
  if(!guard('schedule'))return
  if(v3SchedBusy)return
  const row=schedule.find(x=>x.id===id),booking=bookings.find(x=>x.id===id)
  if(command==='new'){if(!v3SchedCanManage){toast(v3SchedError||'Scheduling is unavailable to your account.');return}v3SchedForm();return}
  if(command==='edit'&&row){v3SchedForm(row);return}
  if(command==='book'){await v3SchedBook(id);return}
  if(command==='reschedule'&&booking?.can_reschedule){v3SchedReschedule(booking);return}
  if(command==='prepare'&&row){try{v3SchedPrepare(row)}catch(error){toast(error.message)}return}
  v3SchedBusy=true
  try{
    if(command==='save'){
      await v3SchedClient.updateSchedule({action:id?'edit':'create',...(id?{id}:{}),title:$('v3SchedTitle').value,description:$('v3SchedDesc').value,...v3SchedRange('v3Sched')})
    }else if(command==='cancel'&&row){
      await v3SchedClient.updateSchedule({action:'cancel',id})
    }else if(command==='start'&&row){
      await v3SchedStart(row);if(D.open)D.close();return
    }else if(command==='join'){
      const result=await v3SchedClient.updateSchedule({action:'join_link',id})
      if(!v3SchedUuid.test(result.room_id))throw Error('Classroom unavailable.')
      location.assign('/onlineteacherv3/join?room='+encodeURIComponent(result.room_id));return
    }else if(command==='rsvp'){
      await v3SchedClient.updateSchedule({action:v3SchedRsvps.includes(id)?'unrsvp':'rsvp',id})
    }else if(command==='book-save'){
      const expert=$('v3BookExpert').value
      if(!v3SchedExperts.some(x=>x.profile_id===expert))throw Error('Select an eligible expert.')
      await v3SchedClient.updateAppointment({action:'request',id:expert,title:$('v3BookTitle').value,...v3SchedRange('v3Book')})
    }else if(command==='reschedule-save'&&booking?.can_reschedule){
      await v3SchedClient.updateAppointment({action:'reschedule',id,proposal_version:booking.proposal_version,...v3SchedRange('v3Book')})
    }else if(booking&&['accept','decline','booking-cancel'].includes(command)){
      const action=command==='booking-cancel'?'cancel':command
      if(!booking['can_'+action])throw Error('This appointment action is not available.')
      await v3SchedClient.updateAppointment({action,id,proposal_version:booking.proposal_version})
    }else return
    if(D.open)D.close()
    await v3SchedRefresh()
    toast('Updated')
  }catch(error){toast(error.message||'Could not update schedule.');if(error.status===409)await v3SchedRefresh()}
  finally{v3SchedBusy=false}
}
const v3SchedOldAction=doAction
doAction=function(action){
  const [cmd,...rest]=action.split(':'),id=rest.join(':')
  if(cmd==='vsched'){const [name,...args]=rest;void v3SchedAction(name,args.join(':'));return}
  const mapped={'schedule-new':'new','schedule-save':'save','cancel-schedule':'cancel','prepare':'prepare','start-scheduled':'start','book':'book','book-save':'book-save','booking-accept':'accept','booking-cancel':'booking-cancel','remind':'rsvp'}
  if(mapped[cmd]){void v3SchedAction(mapped[cmd],id);return}
  if(cmd==='save'&&v3SchedPublic.some(x=>x.id===id)){void v3SchedAction('rsvp',id);return}
  return v3SchedOldAction(action)
}
const v3SchedOldGo=go
go=function(next){const result=v3SchedOldGo(next);if(['home','discover','market','schedule','saved'].includes(next)&&v3SchedPhase!=='loading')void v3SchedRefresh();return result}
void v3SchedRefresh()
