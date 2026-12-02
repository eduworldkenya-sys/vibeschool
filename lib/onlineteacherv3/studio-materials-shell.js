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
beginLive=async function(name,access){
  if(!await v3EnsureMaterial())return
  if(!await v3SaveMaterial(true)){toast('Save the prepared lesson before starting VibeClass.');return}
  const material=v3DraftPayload()
  await v3PreviousBegin(name,access)
  if(studioMode!=='live'||!v3RoomId())return
  try{
    const state=await v3LiveCall('workspace_get',{roomId:v3RoomId()})
    if(state?.revision!==0)throw Error('Classroom draft already exists.')
    const result=await v3LiveCall('workspace_save',{roomId:v3RoomId(),revision:0,draft:v3MaterialWorkspace(material)})
    if(result?.revision!==1)throw Error('Classroom draft was not acknowledged.')
  }catch(error){uStatus('Class started; prepared lesson handoff needs retry. '+error.message);toast('Class is live. Prepared lesson remains saved in My presentations.')}
}
window.addEventListener('pagehide',()=>{if(v3MaterialReady&&v3MaterialId){try{if(v3MaterialFingerprint(v3DraftPayload())!==v3MaterialSaved)v3RecoveryWrite()}catch{v3RecoveryWrite()}}})
window.addEventListener('online',()=>{if(v3MaterialReady&&P.hidden)void v3SaveMaterial(false)})
const v3MaterialPublicSlide=pubSlide
pubSlide=function(slide){const out=v3MaterialPublicSlide(slide);delete out.v3StoredNotes;return out}

