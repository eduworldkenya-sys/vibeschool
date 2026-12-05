// Added inside the existing V3 creator IIFE. No new editor or persistence path.
function v3PortableReady(){return P.hidden&&view==='draft'&&studioMode!=='live'&&studioMode!=='rehearse'&&v3MaterialReady}
// Bind async results to the account and material that opened the dialog.
function v3PortableContext(){return {owner:window.__v3Account?.id,epoch:v3MaterialEpoch,id:v3MaterialId}}
function v3PortableSameContext(context){return !!context.owner&&context.owner===window.__v3Account?.id&&context.epoch===v3MaterialEpoch&&context.id===v3MaterialId&&v3PortableReady()}
function v3PortableImportModal(){
  if(!v3PortableReady()){toast('Open VibeStudio preparation before importing a presentation.');return}
  modal('Import presentation','<div class="field"><label for="v3PortableFile">Upload a JSON file</label><input id="v3PortableFile" type="file" accept=".json,application/json"><label for="v3PortableText">Or paste AI-generated JSON</label><textarea id="v3PortableText" rows="7" spellcheck="false"></textarea></div><button type="button" class="secondary" id="v3PortableValidate">Validate and preview</button><div id="v3PortableStatus" role="status" aria-live="polite"></div><div id="v3PortablePreview"></div><button type="button" class="secondary" id="v3PortableInstall" disabled>Import as new presentation</button>')
  const file=$('v3PortableFile'),input=$('v3PortableText'),status=$('v3PortableStatus'),preview=$('v3PortablePreview'),validate=$('v3PortableValidate'),install=$('v3PortableInstall')
  const context=v3PortableContext()
  let candidate=null,sequence=0,busy=false
  const reset=()=>{sequence++;candidate=null;install.disabled=true;preview.replaceChildren();status.textContent='';return sequence}
  input.oninput=()=>reset()
  file.onchange=async()=>{
    const serial=reset();input.value='';const selected=file.files?.[0];if(!selected)return
    try{
      if(selected.size>512000)throw Error('Presentation file exceeds the existing 512 KB portable format limit.')
      const source=await selected.text();if(serial!==sequence||!input.isConnected)return
      input.value=source;status.textContent='File loaded. Validate and preview before importing.'
    }catch(error){if(serial===sequence)status.textContent=error.message}
  }
  validate.onclick=async()=>{
    const serial=reset(),source=input.value
    if(!v3PortableSameContext(context)){status.textContent='The active lesson or account changed. Reopen Import presentation.';return}
    validate.disabled=true
    try{
      if(new TextEncoder().encode(source).length>512000)throw Error('Presentation file exceeds the existing 512 KB portable format limit.')
      let parsed;try{parsed=JSON.parse(source)}catch{throw Error('Invalid JSON. Copy the JSON only, without Markdown code fences.')}
      const result=await v3LiveCall('portable_import',{source:parsed})
      if(serial!==sequence||!input.isConnected)return
      if(!v3PortableSameContext(context))throw Error('The active lesson or account changed. Reopen Import presentation.')
      if(result?.format!=='vibeschool-slides'||result.version!==1||!Array.isArray(result.slides)||!result.slides.length)throw Error('Invalid presentation response.')
      // Validate the local material projection before touching the current draft.
      const decks=v3MaterialToDecks({id:crypto.randomUUID(),revision:0,title:result.title,slides:result.slides,boardPages:['']},newSlide,esc)
      const payload=v3MaterialProjection(decks.presentation,decks.boards,v3TextForMaterial)
      if(payload.slides.some((s,i)=>s.title!==result.slides[i].title||s.body!==result.slides[i].body))throw Error('This presentation cannot be imported without changing its content.')
      const title=document.createElement('strong');title.textContent=result.title;preview.append(title)
      const list=document.createElement('ol')
      for(const slide of result.slides){
        const item=document.createElement('li'),heading=document.createElement('strong'),detail=document.createElement('p')
        heading.textContent=slide.title||'Untitled slide';item.append(heading)
        if(slide.body.startsWith('VSLIDEVIS1:VBOARD1:')){
          const board=JSON.parse(slide.body.slice('VSLIDEVIS1:VBOARD1:'.length))
          detail.textContent='Editable Canvas: '+board.objects.map(o=>o.demo?.kind||o.text||o.kind).join(' · ')
        }else if(slide.body.startsWith('VSLIDEASK1:')){
          const activity=JSON.parse(slide.body.slice('VSLIDEASK1:'.length))
          detail.textContent=activity.question+' — '+activity.options.join(' / ')
        }else detail.textContent=slide.body
        item.append(detail);list.append(item)
      }
      preview.append(list)
      candidate=decks;install.disabled=false;status.textContent=result.slides.length+' slides validated. Your current lesson has not changed.'
    }catch(error){if(serial===sequence&&input.isConnected)status.textContent=error.message}
    finally{if(input.isConnected)validate.disabled=false}
  }
  install.onclick=async()=>{
    if(busy||!candidate)return
    if(!v3PortableSameContext(context)){reset();status.textContent='The active lesson or account changed. Reopen Import presentation.';return}
    busy=true;install.disabled=true;validate.disabled=true;input.disabled=true;file.disabled=true
    const next=candidate
    try{
      // Save first: invalid imports or an unavailable server must never replace work.
      if(!await v3SaveMaterial(false))throw Error('Current lesson could not be saved. Retry saving before importing.')
      if(!install.isConnected)return
      if(!v3PortableSameContext(context))throw Error('The active lesson or account changed. Reopen Import presentation.')
      if(surface==='board')switchSurface('slides')
      v3MaterialEpoch++;v3MaterialId=crypto.randomUUID();v3MaterialRevision=0;v3MaterialSaved='';v3MaterialFault=false
      v3InstallDecks(next);v3RecoveryWrite();closeModal()
      if(!await v3SaveMaterial(true))toast('Imported lesson is in local recovery. Retry Save to sync it to VibeSchool.')
    }catch(error){if(status.isConnected)status.textContent=error.message;else toast(error.message)}
    finally{busy=false;if(install.isConnected){install.disabled=!candidate;validate.disabled=false;input.disabled=false;file.disabled=false}}
  }
}
function v3PortableExportModal(){
  if(!v3PortableReady()){toast('Open VibeStudio preparation before exporting a presentation.');return}
  modal('Export presentation','<p>Exports slides as portable JSON. Whiteboard pages and private resource files are not included.</p><label><input type="checkbox" id="v3PortableNotes"> Include private presenter notes (share only with trusted recipients)</label><button type="button" class="secondary" id="v3PortableExport">Download JSON</button><div id="v3PortableExportStatus" role="status"></div>')
  const button=$('v3PortableExport'),status=$('v3PortableExportStatus'),notes=$('v3PortableNotes')
  const context=v3PortableContext()
  button.onclick=async()=>{
    if(!v3PortableSameContext(context)){status.textContent='The active lesson or account changed. Reopen Export presentation.';return}
    button.disabled=true
    try{
      const payload=v3DraftPayload()
      const result=await v3LiveCall('portable_export',{title:payload.title,slides:payload.slides,includeNotes:notes.checked})
      if(!button.isConnected)return
      if(!v3PortableSameContext(context))throw Error('The active lesson or account changed. Export cancelled.')
      if(typeof result?.json!=='string')throw Error('Invalid export response.')
      downloadBlob(new Blob([result.json],{type:'application/json'}),'vibeschool-presentation.json');status.textContent='Presentation downloaded.'
    }catch(error){if(status.isConnected)status.textContent=error.message}
    finally{if(button.isConnected)button.disabled=false}
  }
}
