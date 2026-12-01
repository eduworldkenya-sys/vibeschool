// Native host controls. Only confirmed backend state is shown as shared.
let liveRoom=null, liveBusy=false, livePolling=false;
const priorUpdateMode=updateMode, priorFooter=renderFooter, priorInspector=renderLiveInspector, priorSummary=renderSummary, priorFinish=finishSession, priorReady=openReady, priorPeople=peopleModal, priorInvite=inviteModal, priorPresent=presentCurrent, priorResume=resumeLastSlide, priorQuiz=launchQuiz, priorEndConfirm=endConfirm, priorShowProgram=showProgram, priorHostStudio=hostStudio, priorRooms=rooms;
function realHost(){return !!(liveRoom&&session&&studioMode==='live')}
function syncCounts(){
  if(!realHost())return;
  const b=$('lPeople');if(b)b.innerHTML=ico('users')+' Vibers'+(liveRoom.waitingCount?' · '+liveRoom.waitingCount+' waiting':'');
  const counts=$('inspector').querySelector('.classCounts');if(counts)counts.innerHTML='<span>'+session.people.filter(p=>p.hand).length+' raised hands</span><span>'+liveRoom.waitingCount+' waiting</span>';
}
hostStudio=function(){priorHostStudio();if(realHost())R.hidden=true};
rooms=function(){return priorRooms().filter(r=>!realHost()||r.id!=='own-live')};
const priorJoin=join;join=function(id){if(realHost()&&id==='own-live')return toast('Use a separate signed-in Viber account to join.');return priorJoin(id)};
showProgram=function(){
  priorShowProgram();
  if(realHost()&&view==='program'&&!programBlank&&liveRoom.prompt&&!liveRoom.prompt.slide&&!liveRoom.prompt.board){
    $('programStage').innerHTML='<div class="programEmpty"><h2>Shared content</h2><p>This content uses the existing classroom renderer.</p><button class="secondary" id="nativeProgramHandoff">Open classroom</button></div>';
    $('nativeProgramHandoff').onclick=liveHandoff;
  }
};
endConfirm=function(){
  priorEndConfirm();if(realHost()){const h=$('modalBody').querySelector('.hint');if(h)h.textContent='End the real classroom for everyone. Your private V2 drafts stay on this device.'}
};
function liveHandoff(){if(!liveRoom)return;save(false);location.assign('/onlineteacherv1?resumeRoom='+encodeURIComponent(liveRoom.id))}
function projectLive(room){
  if(!room||!roomIdPattern.test(room.id)||!['active','paused','ended'].includes(room.status)||!Number.isInteger(room.version))throw Error('Invalid classroom acknowledgement');
  if(liveRoom&&room.id===liveRoom.id&&room.version<liveRoom.version)return;
  if(liveRoom&&room.id!==liveRoom.id)throw Error('Classroom changed');
  const prev=liveRoom;liveRoom=room;
  if(!session)return;
  session.name=room.title;session.paused=room.status==='paused';
  session.people=(room.participants||[]).map(p=>({name:p.name,initial:initials(p.name),id:p.id,status:'admitted',mic:false,hand:p.hand}));
  const s=room.prompt?.slide;
  if(s){
    const page={id:room.prompt.id,title:esc(s.title),body:esc(s.body),theme:s.theme==='night'?'dark':'paper',layout:s.layout==='portrait'?'portrait':'text',size:s.font==='large'?'large':'normal',objects:[],ink:[]};
    program={kind:'slide',slide:page,index:s.number-1};programBlank=room.presentationBlank===true;
    if(prev?.prompt?.id!==room.prompt.id)session.slides.add(s.number);
  }else if(room.prompt?.board){const b=room.prompt.board;program={kind:'board',slide:{id:room.prompt.id,title:'',body:'',theme:'plain',layout:'text',size:'normal',objects:[],ink:b.ink},index:b.page-1};programBlank=room.presentationBlank===true;if(prev?.prompt?.id!==room.prompt.id)session.boards.add(b.page)}else{program=null;programBlank=room.presentationBlank===true}
  if(room.status==='ended'&&studioMode==='live'){priorFinish();return}
  if(studioMode==='live'){
    $('modeChip').innerHTML='<i></i> '+(session.paused?'Paused':'Live');
    if(view==='program'&&(prev?.prompt?.id!==room.prompt?.id||prev?.presentationBlank!==room.presentationBlank))showProgram();
    if(prev?.status!==room.status)renderFooter();
    syncCounts();
  }
}
async function liveCall(action,extra={}){
  if(!liveRoom)throw Error('No classroom connected');
  return connectionRequest(action,{roomId:liveRoom.id,version:liveRoom.version,...extra});
}
async function mutateLive(action,extra={}){
  if(liveBusy)return false;
  liveBusy=true;
  try{const next=await liveCall(action,extra);projectLive(next);return true}
  catch(e){toast(e.message);return false}
  finally{liveBusy=false}
}
openReady=function(){
  if(!user)return toast('Sign in to start a live class.');
  priorReady();
  const hint=$('modalBody').querySelector('.hint');if(hint)hint.textContent='Your prepared material stays private until you present. Vibers request admission. Audio currently uses the existing classroom controls.';
  const access=$('roomAccess');if(access){access.innerHTML='<option value="waiting">Waiting room · admit Vibers</option>';access.disabled=true}
  // Retain the original footer layout; replace the demo and extra handoff buttons.
  const foot=$('modalFoot');for(const b of [...foot.querySelectorAll('button')])if(!['modalDone','startDemo'].includes(b.id))b.remove();
  const start=$('startDemo');start.textContent='Start live';
  start.onclick=async()=>{
    if(liveBusy)return;const name=$('readyName').value.trim();if(!name)return toast('Enter a session title');
    liveBusy=true;start.disabled=true;
    try{
      const room=await connectionRequest('live-start',{title:name});
      if(!roomIdPattern.test(room?.id)||!['active','paused'].includes(room.status))throw Error('Classroom did not start');
      if(surface==='board')switchSurface('slides');
      liveRoom=null;session={name:room.title,access:'waiting',started:Date.now(),endedAt:null,mic:false,paused:false,people:[],messages:[],events:[],slides:new Set(),boards:new Set(),lastSlide:null,quizzes:0,note:'',takeHome:'',activity:null};
      program=null;programBlank=false;programCue='none';studioMode='live';view='draft';projectLive(room);closeModal();save(false);updateMode();toast('Classroom connected');
    }catch(e){toast(e.message)}finally{liveBusy=false;start.disabled=false}
  };
};
updateMode=function(){priorUpdateMode();if(realHost()){$('modeChip').innerHTML='<i></i> '+(session.paused?'Paused':'Live');R.hidden=true}};
renderFooter=function(){
  priorFooter();if(!realHost())return;
  const mic=$('liveMic'),chat=$('liveChat');if(mic){mic.onclick=liveHandoff;mic.title='Open canonical classroom audio controls'}if(chat){chat.onclick=chatModal;chat.title='VibeChat classroom messages'}
  $('liveMore').onclick=e=>menuAt(e.currentTarget,[{label:session.paused?'Resume session':'Pause session',icon:'pause',fn:()=>void mutateLive(session.paused?'live-resume':'live-pause').then(ok=>{if(ok)updateMode()})},{label:'Invite Vibers',icon:'link',fn:inviteModal},{label:'Open audio and chat controls',icon:'mic',fn:liveHandoff},{label:'Private notes',icon:'note',fn:()=>openTab('Notes')}]);
};
renderLiveInspector=function(){
  priorInspector();if(!realHost())return;syncCounts();
  const box=$('inspector');for(const id of ['launchActivity','lResume']){const b=$(id);if(b){b.disabled=true;b.title='Not connected in V2 yet'}}
  const p=box.querySelector('.miniProgram');if(liveRoom.prompt&&!liveRoom.prompt.slide&&!liveRoom.prompt.board&&p)p.textContent='Shared content uses the canonical classroom renderer';
};
function simpleText(html){
  const d=document.createElement('div');d.innerHTML=clean(html);
  // Reject styled or rich content rather than silently flattening its appearance.
  if([...d.querySelectorAll('*')].some(x=>!['BR','DIV','P'].includes(x.tagName)||x.attributes.length))throw Error('Rich-text presentation is not connected yet. Your draft is preserved.');
  return plain(d.innerHTML.replace(/<br\s*\/?\s*>/gi,'\n').replace(/<\/(?:div|p)>/gi,'\n')).trim();
}
presentCurrent=async function(){
  if(!realHost())return priorPresent();if(liveBusy||session.paused)return;
  const s=cur();
  try{
    if(surface==='board'){
      if(s.objects?.length)throw Error('Board objects are not connected yet. Your draft stays private.');
      save(false);const number=idx+1,total=deck.slides.length;
      if(await mutateLive('live-board',{ink:s.ink,number,total,requestId:crypto.randomUUID()})){view='program';updateMode();logEvent('board','Whiteboard '+number);toast('Whiteboard shared')}
      return;
    }
    if(surface!=='slides'||s.objects?.length||s.ink?.length||!['paper','dark'].includes(s.theme)||!['text','portrait'].includes(s.layout)||s.diagram&&s.diagram!=='none')throw Error('This visual format is not connected yet. Your draft stays private.');
    const slide={title:simpleText(s.title),body:simpleText(s.body),theme:s.theme==='dark'?'night':'paper',layout:s.layout==='portrait'?'portrait':'wide',font:s.size==='large'?'large':'normal'};
    const number=idx+1,total=deck.slides.length;
    save(false);
    if(await mutateLive('live-present',{slide,number,total,requestId:crypto.randomUUID()})){view='program';updateMode();logEvent('slide',slide.title||'Untitled slide');toast('Slide presented to the classroom')}
  }catch(e){toast(e.message)}
};
resumeLastSlide=function(){if(realHost())return toast('Select a draft slide and present it again.');return priorResume()};
launchQuiz=function(){if(realHost())return toast('Live activities are not connected in V2 yet.');return priorQuiz()};
peopleModal=async function(){
  if(!realHost())return priorPeople();
  try{
    const fresh=await liveCall('live-get');projectLive(fresh);
    if(!realHost())return;
    const data=await liveCall('live-wait-list');
    const waiting=data.requests||[],joined=liveRoom.participants||[];
    modal('Vibers','<div class="stateRow"><strong>Waiting room ('+waiting.length+')</strong></div>'+waiting.map(p=>'<div class="person"><div class="initial">'+E(initials(p.name))+'</div><div class="persontext"><strong>'+E(p.name)+'</strong><small>Waiting</small></div><button class="primary" data-admit="'+E(p.id)+'">Admit</button><button class="secondary" data-deny="'+E(p.id)+'">Decline</button></div>').join('')+'<div class="rule"></div><strong>In class ('+joined.length+')</strong>'+joined.map(p=>'<div class="person"><div class="initial">'+E(initials(p.name))+'</div><div class="persontext"><strong>'+E(p.name)+'</strong><small>'+(p.hand?'Hand raised':'Joined')+'</small></div></div>').join(''));
    for(const b of $('modalBody').querySelectorAll('[data-admit],[data-deny]'))b.onclick=async()=>{if(await mutateLive('live-wait-decide',{studentId:b.dataset.admit||b.dataset.deny,admit:!!b.dataset.admit}))void peopleModal()};
  }catch(e){toast(e.message)}
};
inviteModal=function(){
  if(!realHost())return priorInvite();
  const url=new URL('/onlineteacherv1/join?room='+encodeURIComponent(liveRoom.id),location.origin).href;
  modal('Invite Vibers','<div class="field"><label>Room link</label><input id="realInvite" readonly value="'+E(url)+'"></div><button class="primary" id="copyRealInvite">Copy link</button>');
  $('copyRealInvite').onclick=async()=>{try{await navigator.clipboard.writeText(url);toast('Invitation copied')}catch{ $('realInvite').select();toast('Copy the selected link')}};
};
finishSession=async function(){
  if(!realHost())return priorFinish();
  if(await mutateLive('live-end')){if(studioMode==='live')priorFinish();toast(liveRoom.voiceCleanup==='unconfirmed'?'Class ended; audio closure needs verification.':'Classroom ended')}
};
renderSummary=function(){
  priorSummary();
  if(liveRoom&&liveRoom.status==='ended'){
    const chip=summary.querySelector('.modechip');if(chip)chip.textContent='Ended';
    for(const el of summary.querySelectorAll('p.muted')){el.textContent=el.textContent.replace('Local demo delivery record','Local delivery record').replace('Sample waiting-room activity; no real attendance collected.','Participants last confirmed by the backend; not a complete attendance report.')}
    const hint=summary.querySelector('.hint');if(hint)hint.textContent='Classroom closure confirmed by the backend. Presentation counts and notes reflect this device; complete attendance and media reports are available in the existing classroom.';
  }
};
async function pollNative(){
  if(!realHost()||liveBusy||livePolling||document.visibilityState==='hidden')return;livePolling=true;
  try{const room=await liveCall('live-get');if(!liveBusy&&realHost())projectLive(room)}
  catch{if(realHost())$('modeChip').textContent='Live · reconnecting'}
  finally{livePolling=false}
}
setInterval(()=>void pollNative(),4000);
