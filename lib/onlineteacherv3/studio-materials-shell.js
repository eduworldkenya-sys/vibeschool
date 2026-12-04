// V3's approved shell is a client of the existing canonical teacher materials.
let v3MaterialId=null,v3MaterialRevision=0,v3MaterialSaved='',v3MaterialReady=false,v3MaterialLoading=null,v3MaterialSaving=null,v3MaterialQueued=false,v3MaterialFault=false,v3MaterialRecovery=null,v3MaterialEpoch=0
const v3RecoveryKey=window.__v3Scope+'studio-material-recovery-v1'
const v3RecoveryArchiveKey=v3RecoveryKey+':archive'
function v3DraftDecks(){return {presentation:surface==='slides'?deck:presentationDeck,boards:surface==='board'?deck:boardDeck}}
function v3TextForMaterial(value){return plain(String(value||'').replace(/<br\s*\/?>/gi,'\n').replace(/<\/(?:p|div)>/gi,'\n'))}
function v3DraftPayload(){const api=v3CanvasEditor();if(api&&api.read()?.key===v3CanvasKey()&&view==='draft')v3CanvasStore(api);const x=v3DraftDecks();return v3MaterialProjection(x.presentation,x.boards,v3TextForMaterial)}
function v3RecoveryRead(){try{return JSON.parse(localStorage.getItem(v3RecoveryKey)||'null')}catch{return null}}
function v3RecoveryWrite(){
  try{
    const old=v3RecoveryRead()
    if(old&&old.id!==v3MaterialId){
      const archive=JSON.parse(localStorage.getItem(v3RecoveryArchiveKey)||'[]')
      localStorage.setItem(v3RecoveryArchiveKey,JSON.stringify([old,...archive.filter(x=>x.id!==old.id)]))
    }
    const x=v3DraftDecks();localStorage.setItem(v3RecoveryKey,JSON.stringify({owner:window.__v3Account.id,id:v3MaterialId,revision:v3MaterialRevision,presentation:x.presentation,boards:x.boards}))
  }catch{v3MaterialStatus('Browser recovery unavailable · save to VibeSchool')}
}
function v3RecoveryClear(){try{if(v3RecoveryRead()?.id===v3MaterialId)localStorage.removeItem(v3RecoveryKey)}catch{}}
function v3RecoveryOptions(){
  let archive=[]
  try{archive=JSON.parse(localStorage.getItem(v3RecoveryArchiveKey)||'[]')}catch{}
  return [v3RecoveryRead(),v3MaterialRecovery,...(Array.isArray(archive)?archive:[])].filter((x,i,a)=>x?.owner===window.__v3Account.id&&x.presentation?.slides?.length&&x.boards?.slides?.length&&a.findIndex(y=>y?.id===x.id)===i)
}
function v3MaterialStatus(message){$('saveText').textContent=message}
function v3InstallDecks(next){
  clearTimeout(saveTimer)
  presentationDeck=next.presentation;boardDeck=next.boards
  presentationIndex=boardIndex=idx=0;history=[];future=[];slideHistory=[];slideFuture=[];boardHistory=[];boardFuture=[]
  slideSnapshot=boardSnapshot=lastSnapshot=''
  deck=surface==='board'?boardDeck:presentationDeck
  selected=null;selectedObject=null;v3CanvasLoaded='';view='draft';render();lastSnapshot=snapshot();updateMode()
}
function v3BlankMaterial(){
  v3MaterialEpoch++;v3MaterialId=crypto.randomUUID();v3MaterialRevision=0;v3MaterialSaved='';v3MaterialFault=false
  v3InstallDecks({presentation:{title:'Untitled presentation',slides:[newSlide()],resources:[]},boards:{title:'Untitled presentation',slides:[{...newSlide(),theme:'plain'}],resources:[]}})
  v3MaterialStatus('New lesson · not saved')
}
function v3OpenMaterial(material){
  const next=v3MaterialToDecks(material,newSlide,esc)
  v3MaterialEpoch++;v3MaterialId=material.id;v3MaterialRevision=material.revision;v3MaterialFault=false
  v3InstallDecks(next)
  v3MaterialSaved=v3MaterialFingerprint(v3DraftPayload());v3MaterialStatus('Saved to VibeSchool')
}
async function v3MaterialList(){
  const result=await v3LiveCall('materials_list')
  if(!Array.isArray(result?.materials))throw Error('Invalid lesson library response.')
  return result.materials
}
function v3LegacyRecovery(){
  try{
    const presentation=JSON.parse(localStorage.getItem(window.__v3Scope+'vibestudio-pro-v1')||'null')
    const boards=JSON.parse(localStorage.getItem(window.__v3Scope+'vibestudio-pro-boards-v2')||'null')
    if(!presentation?.slides?.length&&!boards?.slides?.length)return null
    return {owner:window.__v3Account.id,id:null,revision:0,presentation:presentation?.slides?.length?presentation:{title:boards.title||'Recovered presentation',slides:[newSlide()],resources:[]},boards:boards?.slides?.length?boards:{title:presentation.title,slides:[{...newSlide(),theme:'plain'}],resources:[]}}
  }catch{return null}
}
async function v3EnsureMaterial(){
  if(v3MaterialReady)return true
  if(v3MaterialLoading)return v3MaterialLoading
  if(!window.__v3Account?.id||user?.id!==window.__v3Account.id)return false
  v3MaterialLoading=(async()=>{
    v3MaterialStatus('Loading saved lessons…')
    $('app').inert=true
    try{
      v3MaterialRecovery=v3RecoveryRead()||v3LegacyRecovery()
      const items=await v3MaterialList()
      const recovery=v3MaterialRecovery?.owner===window.__v3Account.id?v3MaterialRecovery:null
      const selected=items.find(x=>x.id===recovery?.id)||items[0]
      if(selected)v3OpenMaterial(await v3LiveCall('materials_get',{materialId:selected.id}))
      else v3BlankMaterial()
      if(recovery&&recovery.id===v3MaterialId&&recovery.revision===v3MaterialRevision&&recovery.presentation?.slides?.length&&recovery.boards?.slides?.length){
        v3InstallDecks(recovery);v3MaterialStatus('Recovered unsaved changes · save to sync')
      }else if(recovery){v3MaterialStatus('Local recovery available in My presentations')}
      v3MaterialReady=true
      v3CanvasSync()
      return true
    }catch(error){v3MaterialStatus('Could not load lessons · retry');toast(error.message);return false}
    finally{$('app').inert=!P.hidden;v3MaterialLoading=null}
  })()
  return v3MaterialLoading
}
async function v3SaveMaterial(msg=false){
  if(!v3MaterialReady||!v3MaterialId)return false
  if(v3MaterialSaving){v3MaterialQueued=true;await v3MaterialSaving;return v3MaterialFault?false:v3SaveMaterial(msg)}
  let payload
  try{payload=v3DraftPayload()}catch(error){v3MaterialFault=true;v3RecoveryWrite();v3MaterialStatus('Local recovery · not synced');if(msg)toast(error.message);return false}
  const fingerprint=v3MaterialFingerprint(payload)
  if(fingerprint===v3MaterialSaved){v3RecoveryClear();v3MaterialStatus('Saved to VibeSchool');return true}
  v3RecoveryWrite()
  const id=v3MaterialId,revision=v3MaterialRevision,epoch=v3MaterialEpoch
  v3MaterialQueued=false;v3MaterialFault=false;v3MaterialStatus('Saving to VibeSchool…')
  v3MaterialSaving=(async()=>{
    try{
      const saved=await v3LiveCall('materials_save',{materialId:id,revision,...payload})
      if(saved?.id!==id||saved.revision!==revision+1)throw Error('Invalid lesson save acknowledgment.')
      if(epoch!==v3MaterialEpoch)return false
      v3MaterialRevision=saved.revision;v3MaterialSaved=fingerprint
      if(v3MaterialFingerprint(v3DraftPayload())===fingerprint){v3RecoveryClear();v3MaterialStatus('Saved to VibeSchool');if(msg)toast('Lesson saved to VibeSchool')}
      else {v3RecoveryWrite();v3MaterialQueued=true;v3MaterialStatus('Unsaved changes')}
      return true
    }catch(error){
      if(epoch===v3MaterialEpoch){v3MaterialFault=true;v3RecoveryWrite();v3MaterialStatus('Local recovery · save failed');if(msg)toast(error.message+' Open My presentations to recover a separate copy if the server revision changed.')}
      return false
    }finally{v3MaterialSaving=null}
  })()
  const result=await v3MaterialSaving
  if(result&&v3MaterialQueued){v3MaterialQueued=false;return v3SaveMaterial(msg)}
  return result
}
save=function(msg=true){if(!v3MaterialReady){if(!v3MaterialLoading&&msg)void v3EnsureMaterial();return}void v3SaveMaterial(msg)}
const v3LocalHostStudio=hostStudio
hostStudio=function(){
  v3LocalHostStudio()
  if(P.hidden)void v3EnsureMaterial()
}
const v3LocalStudioPage=studioPage
studioPage=function(){return v3LocalStudioPage().replace('· Local draft','· Saved lessons in My presentations')}
libraryModal=function(){
  modal('My presentations','<div id="v3MaterialRows" role="status">Loading saved lessons…</div>')
  const container=$('v3MaterialRows')
  void (async()=>{
    if(!await v3EnsureMaterial())throw Error('Could not load lessons.')
    const items=await v3MaterialList()
    if(!container.isConnected)return
    container.textContent=''
    const button=(label,description,action)=>{
      const b=document.createElement('button');b.className='choice';b.type='button'
      const title=document.createElement('strong');title.textContent=label;b.append(title)
      const small=document.createElement('small');small.textContent=description;b.append(small)
      b.onclick=async()=>{b.disabled=true;try{await action()}catch(error){toast(error.message)}finally{b.disabled=false}}
      container.append(b)
    }
    if(v3PortableReady()){
      button('Import presentation','Paste AI JSON or upload a JSON file',async()=>v3PortableImportModal())
      button('Export presentation','Download portable slides JSON',async()=>v3PortableExportModal())
      button('Free AI Preparation Kit','Download instructions, schema and example lesson',async()=>{
        const link=document.createElement('a');link.href='/vibeschool-ai-preparation-kit.zip';link.download='VibeSchool_Free_AI_Preparation_Kit.zip';link.click()
      })
    }
    if(!items.length){const p=document.createElement('p');p.textContent='No saved lessons yet.';container.append(p)}
    for(const item of items)button(item.title,item.slideCount+' slides · '+(item.boardCount||0)+' whiteboards',async()=>{
      if(!await v3SaveMaterial(false)&&!confirm('Current changes are not saved to VibeSchool. Open another lesson? Your recovery copy will be retained.'))return
      v3MaterialRecovery=v3RecoveryRead()||v3MaterialRecovery
      v3OpenMaterial(await v3LiveCall('materials_get',{materialId:item.id}));closeModal()
    })
    button('New presentation','Create a new permanent lesson',async()=>{
      if(!await v3SaveMaterial(false)&&!confirm('Current changes are not saved to VibeSchool. Create a new lesson? Your recovery copy will be retained.'))return
      v3MaterialRecovery=v3RecoveryRead()||v3MaterialRecovery;v3BlankMaterial();closeModal()
    })
    for(const recovery of v3RecoveryOptions())button('Recover '+(recovery.presentation.title||'local draft')+' as a new lesson','Preserve the server version and recover your browser copy',async()=>{
      if(v3MaterialSaving)await v3MaterialSaving
      v3MaterialEpoch++;v3MaterialId=crypto.randomUUID();v3MaterialRevision=0;v3MaterialSaved='';v3MaterialFault=false
      v3InstallDecks(recovery);v3RecoveryWrite();closeModal();await v3SaveMaterial(true)
    })
  })().catch(error=>{if(container.isConnected)container.textContent=error.message+' Close and reopen to retry.'})
}
const v3PreviousBegin=beginLive
beginLive=async function(name,access,visibility,onStarted){
  if(!await v3EnsureMaterial()||!await v3SaveMaterial(true))throw Error('Save the prepared lesson before starting VibeClass.')
  const material=v3DraftPayload()
  await v3PreviousBegin(name,access,visibility)
  const roomId=v3RoomId()
  onStarted?.()
  try{
    const state=await v3LiveCall('workspace_get',{roomId})
    if(v3RoomId()!==roomId||studioMode!=='live')return
    if(state?.revision!==0)throw Error('Classroom draft already exists.')
    const result=await v3LiveCall('workspace_save',{roomId,revision:0,draft:v3MaterialWorkspace(material)})
    if(result?.revision!==1)throw Error('Classroom draft was not acknowledged.')
  }catch(error){if(v3RoomId()===roomId&&studioMode==='live'){uStatus('Class started; prepared lesson handoff needs retry. '+error.message);toast('Class is live. Prepared lesson remains saved in My presentations.')}}
}
window.addEventListener('pagehide',()=>{if(v3MaterialReady&&v3MaterialId){try{if(v3MaterialFingerprint(v3DraftPayload())!==v3MaterialSaved)v3RecoveryWrite()}catch{v3RecoveryWrite()}}})
window.addEventListener('online',()=>{if(v3MaterialReady&&P.hidden)void v3SaveMaterial(false)})
const v3MaterialPublicSlide=pubSlide
pubSlide=function(slide){const out=v3MaterialPublicSlide(slide);delete out.v3StoredNotes;return out}


// Reuse the approved floating Resources panel. The permanent library is read
// from the account backend; local recordings are not represented as saved files.
let v3ResourceEpoch=0,v3ResourcePreviewUrl=null,v3ResourceFilter={search:'',folder:'',mime:'',archived:false}
let v3ResourceFilterOwner=null
const v3ResourceCopies=new Map()
let v3ResourceUploadAbort=null
function v3ReleaseResourceUpload(){if(v3ResourceUploadAbort){v3ResourceUploadAbort.abort();v3ResourceUploadAbort=null}}
function v3ResourceUploadMessage(event,frame,owner,origin){return event.origin===origin&&event.source===frame.contentWindow&&event.data?.type==='v3-private-resource-uploaded'&&event.data.ownerId===owner}
function v3ResourceOwner(){return window.__v3Account?.id&&user?.id===window.__v3Account.id?user.id:null}
function v3ReleaseResourcePreview(){if(v3ResourcePreviewUrl){URL.revokeObjectURL(v3ResourcePreviewUrl);v3ResourcePreviewUrl=null}}
const v3ResourcesClose=uClose
uClose=function(){v3ResourceEpoch++;v3ReleaseResourcePreview();v3ReleaseResourceUpload();v3ResourcesClose()}
function v3ResourceURL(query,owner){
  const params=new URLSearchParams(query)
  params.set('expectedOwner',owner)
  return '/api/onlineteacherv3/resources?'+params
}
async function v3ResourceRequest(query='',payload=null,owner=v3ResourceOwner()){
  if(!owner||owner!==v3ResourceOwner())throw Error('Account changed. Reopen your resources.')
  const response=await fetch(v3ResourceURL(query,owner),payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,expectedOwner:owner}),cache:'no-store'}:{cache:'no-store'})
  const data=await response.json()
  if(owner!==v3ResourceOwner())throw Error('Account changed.')
  if(!response.ok||!data.ok)throw Error(data.message||'Private resource request failed.')
  return data
}
// Keep a duplicate operation key until the server acknowledges its exact result.
// A lost response must not create a second alias when the teacher retries.
async function v3DuplicateResource(owner,file,name){
  const key=JSON.stringify([owner,file.id,name])
  let operation=v3ResourceCopies.get(key)
  if(operation?.pending)throw Error('Copy is already in progress.')
  if(!operation){
    if(v3ResourceCopies.size>=100)throw Error('Too many unconfirmed copies. Reopen the original account to retry.')
    operation={id:crypto.randomUUID(),pending:false};v3ResourceCopies.set(key,operation)
  }
  operation.pending=true
  try{
    const result=await v3ResourceRequest('',{action:'duplicate',id:file.id,name,operationId:operation.id},owner)
    if(!result.id||result.id===file.id||result.hash!==file.hash||result.mime!==file.mime||result.filename!==name||result.archivedAt!==null)
      throw Error('Copy could not be confirmed. Retry the same file and name.')
    v3ResourceCopies.delete(key)
    return result
  }finally{operation.pending=false}
}
const v3ResourcesOpen=uOpen
uOpen=function(t='tools'){if(t!=='resources'){v3ResourceEpoch++;v3ReleaseResourcePreview();v3ReleaseResourceUpload()}v3ResourcesOpen(t)}
resourcePanel=function(){
  v3ReleaseResourcePreview();v3ReleaseResourceUpload()
  const generation=++v3ResourceEpoch
  uHead('Resources','<div class="u-status" id="v3ResourceQuota" role="status">Loading account storage…</div><div class="field"><label for="v3ResourceSearch">Search saved files</label><input id="v3ResourceSearch" type="search" maxlength="128"><label for="v3ResourceFolder">Folder</label><input id="v3ResourceFolder" maxlength="120"><label for="v3ResourceMime">File type</label><select id="v3ResourceMime"><option value="">All types</option><option value="application/pdf">PDF</option><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option><option value="audio/webm">Audio WebM</option><option value="audio/mp4">Audio MP4</option><option value="audio/ogg">Audio Ogg</option><option value="video/webm">Video WebM</option><option value="video/mp4">Video MP4</option></select><label><input id="v3ResourceArchived" type="checkbox"> Archived files</label><button id="v3ResourceSearchButton" class="secondary" type="button">Search</button></div><div id="v3ResourceUpload" class="u-row"></div><div id="v3ResourceRows" class="u-list" aria-live="polite"></div><div id="v3ResourcePreview"></div><div class="hint">Permanent private documents, images and saved recordings. Recordings are not shared automatically.</div>')
  const rows=$('v3ResourceRows'),owner=v3ResourceOwner(),quota=$('v3ResourceQuota')
  const active=()=>generation===v3ResourceEpoch&&rows.isConnected&&owner===v3ResourceOwner()
  if(v3ResourceFilterOwner!==owner){v3ResourceFilterOwner=owner;v3ResourceFilter={search:'',folder:'',mime:'',archived:false}}
  let previewEpoch=0
  $('v3ResourceSearch').value=v3ResourceFilter.search;$('v3ResourceFolder').value=v3ResourceFilter.folder;$('v3ResourceMime').value=v3ResourceFilter.mime;$('v3ResourceArchived').checked=v3ResourceFilter.archived
  function button(label,action,parent){
    const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label
    b.onclick=async()=>{if(!active())return;b.disabled=true;try{await action()}catch(error){if(active())uStatus(error.message)}finally{if(b.isConnected)b.disabled=false}}
    parent.append(b);return b
  }
  function upload(){
    if(!active())return
    v3ReleaseResourceUpload()
    const container=$('v3ResourceUpload');container.replaceChildren()
    const frame=document.createElement('iframe')
    frame.title='Upload private resource'
    frame.src='/onlineteacherv3/resources/upload?'+new URLSearchParams({expectedOwner:owner})
    frame.referrerPolicy='no-referrer';frame.style.width='100%';frame.style.height='240px';frame.style.border='0'
    const controller=new AbortController();v3ResourceUploadAbort=controller
    window.addEventListener('message',event=>{
      if(!active()||!v3ResourceUploadMessage(event,frame,owner,location.origin))return
      v3ResourceFilter={search:'',folder:'',mime:'',archived:false}
      resourcePanel();uStatus('File saved to your private library.')
    },{signal:controller.signal})
    container.append(frame)
  }
  async function mutate(action,file,extra={}){
    await v3ResourceRequest('',{action,id:file.id,...extra},owner);if(active())resourcePanel()
  }
  async function preview(file){
    const version=++previewEpoch
    const response=await fetch(v3ResourceURL({hash:file.hash,mime:file.mime},owner),{cache:'no-store'})
    if(!response.ok)throw Error('Private file unavailable.')
    const blob=await response.blob()
    if(!active()||version!==previewEpoch)return
    v3ReleaseResourcePreview();v3ResourcePreviewUrl=URL.createObjectURL(blob)
    const target=$('v3ResourcePreview');target.replaceChildren()
    if(file.mime.startsWith('image/')){
      const img=document.createElement('img');img.src=v3ResourcePreviewUrl;img.alt=file.filename;img.style.maxWidth='100%';target.append(img)
    }
    if(file.mime.startsWith('audio/')||file.mime.startsWith('video/')){
      const media=document.createElement(file.mime.startsWith('audio/')?'audio':'video')
      media.src=v3ResourcePreviewUrl;media.controls=true;media.preload='metadata';media.style.maxWidth='100%';target.append(media)
      if(!file.archivedAt)button('Show on clean output',()=>{
        if(!active()||version!==previewEpoch)throw Error('Reopen the recording.')
        if(studioMode==='live')throw Error('Saved recording playback is private during a live class.')
        const controller=creatorGet();outputWindow=controller.open('audience');creatorContent={kind:'local',blob,title:file.filename};outputEnabled=true;syncOutput(true)
      },target)
    }
    const link=document.createElement('a');link.href=v3ResourcePreviewUrl;link.download=file.filename;link.textContent='Download '+file.filename;target.append(link)
  }
  async function attach(file){
    if(surface!=='slides'||view!=='draft'||studioMode==='rehearse'||!v3MaterialReady)throw Error('Open a saved lesson slide in preparation mode first.')
    const slide=cur()
    if(v3SlideResource(slide)&&!confirm('Replace the current slide attachment?'))return
    if(!active())return
    v3SetSlideResource(slide,file)
    changed();if(await v3SaveMaterial(true)){if(active())uStatus('Private attachment saved with this slide. Share explicitly in VibeClass.')}
    else if(active())uStatus('Attachment retained in local recovery; retry saving.')
  }
  $('v3ResourceSearchButton').onclick=()=>{if(!active())return;v3ResourceFilter={search:$('v3ResourceSearch').value.trim(),folder:$('v3ResourceFolder').value.trim(),mime:$('v3ResourceMime').value,archived:$('v3ResourceArchived').checked};resourcePanel()}
  async function load(offset=0){
    const params=new URLSearchParams({offset:String(offset),search:v3ResourceFilter.search,archived:String(v3ResourceFilter.archived),includeRecordings:'true'})
    if(v3ResourceFilter.folder)params.set('folder',v3ResourceFilter.folder)
    if(v3ResourceFilter.mime)params.set('mime',v3ResourceFilter.mime)
    const data=await v3ResourceRequest('?'+params,null,owner)
    if(!active())return
    if(!offset)rows.replaceChildren()
    if(!Array.isArray(data.items))throw Error('Invalid resource library response.')
    if(!offset&&!data.items.length)rows.textContent='No matching permanent files.'
    for(const file of data.items){
      const item=document.createElement('div');item.className='u-resource'
      const label=document.createElement('div');label.textContent=file.filename+' · '+(file.folder||'Unfiled')+' · '+Math.ceil(file.byteSize/1024)+' KB';item.append(label)
      const controls=document.createElement('div');controls.className='u-row';item.append(controls)
      button('Preview / download',()=>preview(file),controls)
      if(file.archivedAt)button('Restore',()=>mutate('restore',file),controls)
      else{
        if(file.mime==='application/pdf'||file.mime.startsWith('image/'))button('Attach to slide',()=>attach(file),controls)
        button('Rename',()=>{const name=prompt('Resource name',file.filename);if(name!==null&&name.trim())return mutate('rename',file,{name:name.trim()})},controls)
        button('Duplicate',()=>{const name=prompt('Copy name',file.filename);if(name!==null&&name.trim()){return v3DuplicateResource(owner,file,name.trim()).then(()=>{if(active())resourcePanel()})}},controls)
        button('Move to folder',()=>{const folder=prompt('Folder name (blank for Unfiled)',file.folder);if(folder!==null)return mutate('organize',file,{folder:folder.trim()})},controls)
        button('Archive',()=>{if(confirm('Archive this library entry? Existing lesson attachments remain available.'))return mutate('archive',file)},controls)
      }
      rows.append(item)
    }
    if(data.nextOffset!==null){const more=button('Load more',async()=>{await load(data.nextOffset);more.remove()},rows)}
  }
  if(!owner){rows.textContent='Sign in to access private resources.';quota.textContent='';return}
  button('Upload private file',upload,$('v3ResourceUpload'))
  void v3ResourceRequest('?quota=true',null,owner).then(value=>{if(active())quota.textContent=(value.usedBytes/1048576).toFixed(1)+' MB used · '+(value.reservedBytes/1048576).toFixed(1)+' MB reserved · '+(value.availableBytes/1048576).toFixed(1)+' MB available'}).catch(error=>{if(active())quota.textContent=error.message})
  void load().catch(error=>{if(active())rows.textContent=error.message+' Reopen Resources to retry.'})
}
