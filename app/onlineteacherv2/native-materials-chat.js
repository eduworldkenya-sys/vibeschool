// V2 cloud library uses the same versioned private material records as V1.
// Only explicitly requested compatible content is uploaded; local saves are unchanged.
const priorLibrary=libraryModal;
let materialBusy=false;
function projectDraftForCloud(draft){
  if(!draft||draft.resources?.length||!Array.isArray(draft.slides)||!draft.slides.length||draft.slides.length>30)throw Error('This deck contains resources or unsupported content. Local draft preserved.');
  return draft.slides.map(s=>{
    if(s.objects?.length||s.ink?.length||!['paper','dark'].includes(s.theme)||!['text','portrait'].includes(s.layout)||s.diagram&&s.diagram!=='none'||!['normal','large'].includes(s.size))throw Error('Only compatible text slides can be saved to the cloud yet. Local draft preserved.');
    return {title:simpleText(s.title),body:simpleText(s.body),theme:s.theme==='dark'?'night':'paper',layout:s.layout==='portrait'?'portrait':'wide',font:s.size,notes:s.notes||'',minutes:s.minutes||0};
  });
}
async function saveCloud(copy=false){
  if(!user||materialBusy||studioMode!=='prepare'||surface!=='slides')return;
  materialBusy=true;
  const target=deck;
  try{
    const slides=projectDraftForCloud(target);
    const existing=copy?null:target.cloudMaterial;
    const id=existing?.id||crypto.randomUUID(),revision=existing?.revision||0;
    const title=target.title.trim();
    if(!title)throw Error('Name the presentation first.');
    const snapshotBefore=JSON.stringify(target);
    const result=await connectionRequest('live-materials-save',{id,revision,title,slides});
    if(result.material?.id!==id||result.material?.revision!==revision+1)throw Error('Cloud save was not acknowledged.');
    if(deck===target&&surface==='slides'){
      const same=JSON.stringify(target)===snapshotBefore;
      target.cloudMaterial={id,revision:result.material.revision};save(false);
      if(same){$('saveText').textContent='Saved to cloud';toast('Presentation saved to cloud')}
      else toast('Earlier version saved. New edits remain local.');
    }else toast('Cloud copy saved. Current draft unchanged.');
    if(!$('overlay').hidden&&$('modalTitle').textContent==='My presentations')void libraryModal();
  }catch(e){toast(e.message)}finally{materialBusy=false}
}
async function openCloud(id){
  if(materialBusy||studioMode!=='prepare'||surface!=='slides')return;
  if(!confirm('Open the cloud presentation? Export your current local draft first if you need to keep it.'))return;
  materialBusy=true;const before=deck,serialized=JSON.stringify(deck);
  try{
    const result=await connectionRequest('live-materials-get',{id});const m=result.material;
    if(m?.id!==id||!Array.isArray(m.slides)||!m.slides.length)throw Error('Invalid cloud presentation.');
    if(deck!==before||JSON.stringify(deck)!==serialized||surface!=='slides'||studioMode!=='prepare')throw Error('Your draft changed. Open the cloud presentation again.');
    const textHtml=s=>esc(s).replace(/\n/g,'<br>');
    const next={title:m.title,slides:m.slides.map(s=>({...newSlide(textHtml(s.title),textHtml(s.body)),theme:s.theme==='night'?'dark':'paper',layout:s.layout==='portrait'?'portrait':'text',size:s.font,notes:s.notes,minutes:s.minutes})),resources:[],cloudMaterial:{id:m.id,revision:m.revision}};
    clearTimeout(saveTimer);deck=next;presentationDeck=next;idx=0;history=[];future=[];selected=null;selectedObject=null;lastSnapshot=snapshot();render();save(false);closeModal();toast('Cloud presentation opened');
  }catch(e){toast(e.message)}finally{materialBusy=false}
}
libraryModal=async function(){
  priorLibrary();
  if(!user||studioMode!=='prepare'||surface!=='slides')return;
  const body=$('modalBody'),box=document.createElement('div');box.className='assetlist';
  box.innerHTML='<div class="rule"></div><strong>Cloud presentations</strong><button class="primary" id="saveCloudDeck">Save to cloud</button><button class="secondary" id="copyCloudDeck">Save separate copy</button><small id="cloudStatus">Loading…</small>';
  body.append(box);$('saveCloudDeck').onclick=()=>void saveCloud();$('copyCloudDeck').onclick=()=>void saveCloud(true);
  const status=$('cloudStatus');
  try{
    const data=await connectionRequest('live-materials-list');
    if(!box.isConnected||$('overlay').hidden)return;
    status.textContent=data.materials?.length?'Select a saved presentation.':'No cloud presentations yet.';
    for(const m of data.materials||[]){
      const button=document.createElement('button');button.className='choice';button.textContent=m.title+' · '+m.slideCount+' slides · v'+m.revision;button.onclick=()=>void openCloud(m.id);box.append(button);
    }
  }catch(e){if(status.isConnected)status.textContent=e.message}
};

// Host group messaging uses canonical classroom chat commands. No fake delivery.
const previewChat=chatModal;
let chatGeneration=0,chatLoading=false,chatSending=false,chatRetry=null;
chatModal=function(){
  if(!realHost())return previewChat();
  const generation=++chatGeneration,room=liveRoom.id;
  modal('VibeChat · classroom','<div class="stateRow"><strong>Class group</strong><button class="secondary" id="realChatToggle" disabled>Loading</button></div><div id="chatList" class="chatList" role="log" aria-live="polite"></div><small id="realChatStatus" role="status">Connecting…</small><div class="chatCompose"><input id="chatText" maxlength="500" placeholder="Write a message" aria-label="Message"><button class="primary" id="chatSend" disabled>Send</button></div><button class="secondary" id="realPrivateChat">Private chat and groups</button>');
  const active=()=>generation===chatGeneration&&realHost()&&liveRoom.id===room&&!$('overlay').hidden&&!!$('realChatStatus');
  $('realPrivateChat').onclick=liveHandoff;
  let enabled=false;
  async function refresh(){
    if(!active()||chatLoading||document.visibilityState==='hidden')return;chatLoading=true;
    try{
      const data=await liveCall('live-chat-list');
      if(!active())return;
      const c=data.chat;if(!c||!Array.isArray(c.messages))throw Error('Class chat unavailable');
      enabled=c.enabled&&!c.scopeDenied;
      const list=$('chatList'),wasBottom=list.scrollHeight-list.scrollTop-list.clientHeight<30;
      list.innerHTML=c.messages.map(m=>'<div class="chatBubble '+(m.own?'mine':'')+'"><small>'+E(m.own?'You':m.author)+'</small>'+E(m.hidden?'Hidden by host':m.body)+(m.hidden?'':'<button class="secondary" data-hide-chat="'+E(m.id)+'">Hide</button>')+'</div>').join('')||'<small>No messages yet.</small>';
      if(wasBottom)list.scrollTop=list.scrollHeight;
      for(const b of list.querySelectorAll('[data-hide-chat]'))b.onclick=async()=>{if(!confirm('Hide this message from Vibers?'))return;try{await liveCall('live-chat-hide',{messageId:b.dataset.hideChat});await refresh()}catch(e){if(active())$('realChatStatus').textContent=e.message}};
      $('realChatToggle').disabled=c.scopeDenied||chatSending;$('realChatToggle').textContent=enabled?'Pause chat':'Enable chat';
      $('chatSend').disabled=!enabled||session.paused||chatSending;
      $('realChatStatus').textContent=c.scopeDenied?'Chat unavailable for this account.':session.paused?'Class paused.':enabled?'Connected':'Class messaging paused';
    }catch(e){if(active()){enabled=false;$('chatSend').disabled=true;$('realChatStatus').textContent=e.message}}finally{chatLoading=false}
  }
  $('realChatToggle').onclick=async()=>{try{await liveCall('live-chat-toggle',{enabled:!enabled});await refresh()}catch(e){if(active())$('realChatStatus').textContent=e.message}};
  $('chatSend').onclick=async()=>{
    if(!active()||!enabled||chatSending||session.paused)return;
    const input=$('chatText'),body=input.value.trim();if(!body)return;
    if(!chatRetry||chatRetry.room!==room||chatRetry.body!==body)chatRetry={room,body,id:crypto.randomUUID()};
    chatSending=true;$('chatSend').disabled=true;
    try{await liveCall('live-chat-send',{body,requestId:chatRetry.id});chatRetry=null;if(active()&&input.value.trim()===body)input.value='';if(active())toast('Message sent')}
    catch(e){if(active())toast(e.message)}
    finally{chatSending=false;if(active()){await refresh();if(active())$('chatSend').disabled=!enabled||session.paused}}
  };
  $('chatText').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('chatSend').click()}};
  void refresh();
  const timer=setInterval(()=>{if(!active()){clearInterval(timer);return}void refresh()},2500);
};
