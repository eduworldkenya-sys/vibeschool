'use client'
import {useEffect,useState,useRef} from 'react'
import {X,Minus,GripVertical,Upload,Search,Presentation,ChevronLeft,ChevronRight,Lock,Plus,Eye} from 'lucide-react'
import ClassroomIconButton from './ClassroomIconButton'
import design from './VibeResourcePanel.module.css'
import {LiveResourcePicker,type RecentLibraryRef} from './LiveResourcePicker'
import {SlideCanvas,validSlide,type LiveSlide} from './LiveSlideCanvas'
import {StudioFilePreview,uploadStudioFile} from './LiveStudioFiles'
import {PrivateResourceFiles} from './PrivateResourceFiles'
import type {PrivateResource} from '@/lib/live/private-resource-library.mjs'
import {resourceInsertObjects} from './LiveBoardProtocol'
import {setStudioFile,studioFile} from './LiveSlideProtocol'
import {importPresentationFile} from './LivePresentationImport'
import styles from './LiveClassroom.module.css'
import {attachCanvasOverlay} from './CanvasOverlayController'
import {RESOURCE_IMPORT_ACCEPT,resourceImportKind,resourceImportRoute,originalImportFile,type ResourceImportMode} from '@/lib/live/resourceImport'

export type ContentTab='lesson'|'resources'|'presentations'|'uploads'|'recent'
export type ResourceHistory={decks:string[];library:RecentLibraryRef[];compatibleDecks:string[]}
type Command=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
type Summary={id:string;title:string;slideCount:number}
const tabs:[ContentTab,string][]=[['lesson','From this lesson'],['resources','Browse resources'],['presentations','My presentations'],['uploads','Upload files']]
export function LiveContentDrawer({tab,onTab,onClose,classId,lessonPlanId,schemeLessonId,roomId,feedbackMessage,onEditCurrent,command,canAdd,canShow,onAdd,onAddDeck,onShow,onShowText,onManagePresentations,onInsert,insertTarget,history,onHistory,compact=false}:{
 compact?:boolean;history?:ResourceHistory;onHistory?:(kind:'deck'|'library',ref:string|RecentLibraryRef,compatible?:boolean)=>void;tab:ContentTab;onTab:(tab:ContentTab)=>void;onClose:()=>void;classId:string|null;lessonPlanId:string|null;schemeLessonId:string|null;roomId:string;feedbackMessage:string;onEditCurrent?:()=>void;command:Command;canAdd:boolean;canShow:boolean;insertTarget?:string;onInsert?:(slide:LiveSlide)=>void;onAdd:(slide:LiveSlide)=>void;onAddDeck:(slides:LiveSlide[])=>void;onShow:(slide:LiveSlide)=>Promise<void>;onShowText:(body:string)=>void;onManagePresentations:()=>void
}){
 const [decks,setDecks]=useState<Summary[]>([]),[deck,setDeck]=useState<LiveSlide[]>([]),[index,setIndex]=useState(0),[search,setSearch]=useState(''),[uploadDeck,setUploadDeck]=useState<LiveSlide[]>([]),[uploadIndex,setUploadIndex]=useState(0),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState(''),[failure,setFailure]=useState('')
 const [pendingPdf,setPendingPdf]=useState<File|null>(null)
 const panelRef=useRef<HTMLElement>(null)
 const dragRef=useRef<HTMLButtonElement>(null)
 const importRef=useRef<HTMLInputElement>(null)
 const previousTab=useRef<ContentTab>('resources')
 const [decksLoading,setDecksLoading]=useState(false)
 const recentIds=history?.decks??[]
 const recentLibrary=history?.library??[]
 const [libraryPreview,setLibraryPreview]=useState(false)
 const [kindFilter,setKindFilter]=useState<'all'|'deck'|'text'>('all')
 const compatibleDecks=history?.compatibleDecks??[]
 const insertion=useRef({onInsert,insertTarget});insertion.current={onInsert,insertTarget}
 const compatible=(item:LiveSlide)=>{let i=0;return !!resourceInsertObjects(item,()=> 'resource-'+(++i))}
 const [minimized,setMinimized]=useState(false)
 useEffect(()=>{
   const panel=panelRef.current,handle=dragRef.current,workspace=panel?.parentElement
   if(!panel||!handle||!workspace)return
   const trigger=document.activeElement
   const focusTarget=compact&&window.matchMedia('(max-width:600px), (pointer:coarse)').matches?panel.querySelector<HTMLButtonElement>('[aria-label="Close resources"]')??handle:handle
   focusTarget.focus({preventScroll:true})
   const media=window.matchMedia('(min-width: 601px) and (pointer: fine)')
   let controller:ReturnType<typeof attachCanvasOverlay>|null=null
   const configure=()=>{controller?.dispose();controller=null;if(media.matches)controller=attachCanvasOverlay(workspace,panel,handle)}
   configure();media.addEventListener('change',configure)
   return ()=>{
     media.removeEventListener('change',configure);controller?.dispose()
     if(panel.contains(document.activeElement)&&trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus({preventScroll:true})
   }
 },[])
 const alive=useRef(true),lock=useRef(false),request=useRef(0)
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current++}},[])
 useEffect(()=>{if(tab!=='presentations'&&tab!=='recent')return;let active=true;setFailure('');setDecksLoading(true);setDecks([]);void command('materials_list').then(value=>{const list=(value as {materials?:Summary[]}).materials;if(!Array.isArray(list))throw Error('Could not load presentations.');if(active)setDecks(list.filter(item=>typeof item.id==='string'&&typeof item.title==='string'&&Number.isInteger(item.slideCount)))}).catch(()=>{if(active)setFailure('Could not load saved presentations. Reopen this tab to retry.')}).finally(()=>{if(active)setDecksLoading(false)});return()=>{active=false}},[tab,command])
 async function run(job:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setFailure('');setFeedback('');try{await job()}catch(e){if(alive.current)setFailure(e instanceof Error?e.message:'Content could not be prepared.')}finally{lock.current=false;if(alive.current)setBusy(false)}}
 function open(id:string,insert=false){const target=insertTarget;const token=++request.current;void run(async()=>{const value=await command('materials_get',null,null,{id}) as {id?:string;slides?:LiveSlide[]};if(value.id!==id||!Array.isArray(value.slides)||value.slides.length===0||value.slides.length>30||!value.slides.every(validSlide))throw Error('Saved presentation is unavailable.');if(alive.current&&token===request.current){onHistory?.('deck',id,compatible(value.slides[0]));if(insert){if(!insertion.current.onInsert||target!==insertion.current.insertTarget||!compatible(value.slides![0]))throw Error('This resource or teaching target changed. Preview it again.');insertion.current.onInsert(value.slides![0]);return}setDeck(value.slides);setIndex(0)}})}
 function upload(source:File){void run(async()=>{const ref=await uploadStudioFile(originalImportFile(source));const item:LiveSlide={title:source.name.replace(/\.[^.]+$/,'').trim().slice(0,120)||'Prepared file',body:'Prepared teaching file'};const notes=setStudioFile(item,ref);if(!notes)throw Error('Could not attach this file.');if(alive.current){setUploadDeck([{...item,notes}]);setUploadIndex(0)}})}
 function openSavedFile(file:PrivateResource){const item:LiveSlide={title:file.filename,body:'Prepared teaching file'};const notes=setStudioFile(item,{hash:file.hash,mime:file.mime});if(!notes){setFailure('Could not open saved file.');return}setUploadDeck([{...item,notes}]);setUploadIndex(0)}
 function importPresentation(source:File){
   void run(async()=>{
     const imported=await importPresentationFile(source)
     if(alive.current){setUploadDeck(imported.slides);setUploadIndex(0)}
   })
 }
 function chooseImport(source:File){
   if(lock.current)return
   if(compact){if(tab!=='uploads')previousTab.current=tab;onTab('uploads');setUploadDeck([]);setUploadIndex(0)}
   setFailure('');setFeedback('');setPendingPdf(null)
   try{
     const kind=resourceImportKind(source)
     if(kind==='pdf'){setPendingPdf(source);return}
     if(resourceImportRoute(kind)==='upload')upload(source)
     else importPresentation(source)
   }catch(e){setFailure(e instanceof Error?e.message:'Unsupported resource file.')}
 }
 function confirmPdf(mode:ResourceImportMode){
   if(!pendingPdf||lock.current)return
   const source=pendingPdf
   setPendingPdf(null)
   if(resourceImportRoute('pdf',mode)==='upload')upload(source)
   else importPresentation(source)
 }
 const previewDeck=tab==='presentations'||tab==='recent'?deck:tab==='uploads'&&!pendingPdf?uploadDeck:[]
 const previewIndex=tab==='uploads'?uploadIndex:index
 const setPreviewIndex=tab==='uploads'?setUploadIndex:setIndex
 const selected=previewDeck[previewIndex]
 function switchTab(value:ContentTab){setFailure('');setFeedback('');setPendingPdf(null);setDeck([]);setIndex(0);setLibraryPreview(false);setKindFilter('all');onTab(value)}
 const listed=decks.filter(item=>(tab!=='recent'||recentIds.includes(item.id))&&item.title.toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>tab==='recent'?recentIds.indexOf(a.id)-recentIds.indexOf(b.id):0)
 return <aside ref={panelRef} className={styles.contentDrawer+(compact?' '+design.panel:'')} data-minimized={minimized} onDragOver={compact?event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault()}:undefined} onDrop={compact?event=>{event.preventDefault();if(!busy&&event.dataTransfer.files[0])chooseImport(event.dataTransfer.files[0])}:undefined} aria-label={compact?'Resources':'Add content'} onKeyDown={event=>{
    if(event.key==='Escape'&&!event.defaultPrevented&&!event.nativeEvent.isComposing&&!busy){event.preventDefault();event.stopPropagation();onClose()}
  }}>
  {compact?<header className={design.header}><button ref={dragRef} type="button" aria-label="Move resources using drag or arrow keys" title="Move resources" className={design.drag}><GripVertical size={18}/></button><div><strong>Resources</strong><small>Private · stays inside your classroom</small></div><span className={design.spacer}/><ClassroomIconButton type="button" label={minimized?'Restore resources':'Minimize resources'} aria-expanded={!minimized} onClick={()=>setMinimized(v=>!v)}>{minimized?<ChevronRight size={18}/>:<Minus size={18}/>}</ClassroomIconButton><ClassroomIconButton type="button" label="Close resources" disabled={busy} onClick={onClose}><X size={18}/></ClassroomIconButton></header>:<>  <header className={styles.contentDrawerHeader}><button ref={dragRef} type="button" aria-label="Move resources using drag or arrow keys" title="Move resources" className={styles.contentDrag}>⠿</button><div><strong>Add content</strong><small>Browse privately while the lesson continues.</small></div><button type="button" aria-expanded={!minimized} aria-label={minimized?'Restore resources':'Minimize resources'} onClick={()=>setMinimized(value=>!value)}>{minimized?'Restore':'Minimize'}</button><button type="button" aria-label="Close content drawer" disabled={busy} onClick={onClose}><X size={19}/></button></header>
  <nav hidden={minimized} className={styles.contentTabs} aria-label="Content sources">{tabs.map(([value,label])=><button type="button" key={value} disabled={busy} aria-pressed={tab===value} onClick={()=>{setFailure('');setFeedback('');setPendingPdf(null);onTab(value)}}>{label}</button>)}</nav>
</>}
  {compact&&!minimized&&!selected&&!libraryPreview&&!pendingPdf&&<><nav className={design.filters} aria-label="Resource sources">
   {(recentIds.length>0||recentLibrary.length>0)&&<button type="button" disabled={busy} aria-pressed={tab==='recent'} onClick={()=>switchTab('recent')}>Recent</button>}
   <button type="button" disabled={busy} aria-pressed={tab==='presentations'} onClick={()=>switchTab('presentations')}>Mine</button>
   <button type="button" disabled={busy} aria-pressed={tab==='resources'} onClick={()=>switchTab('resources')}>Library</button>
   {lessonPlanId&&<button type="button" disabled={busy} aria-pressed={tab==='lesson'} onClick={()=>switchTab('lesson')}>This lesson</button>}
  </nav><div className={design.importRow}><label className={design.search}><Search size={17}/><input type="search" aria-label="Search resources" placeholder="Find a resource…" disabled={busy||tab==='uploads'} value={search} onChange={e=>{setSearch(e.target.value);setDeck([]);setIndex(0);setLibraryPreview(false);setFeedback('')}}/></label><button type="button" className={design.primary} disabled={busy} onClick={()=>importRef.current?.click()}><Upload size={16}/> Import</button><input ref={importRef} type="file" aria-label="Import resource" accept={RESOURCE_IMPORT_ACCEPT} hidden disabled={busy} onChange={e=>{const source=e.target.files?.[0];e.target.value='';if(source)chooseImport(source)}}/></div></>}
  {compact&&!minimized&&!selected&&!libraryPreview&&tab!=='uploads'&&<div className={design.typeFilter}><span>Resource type</span><select aria-label="Filter resource type" value={kindFilter} onChange={e=>{setKindFilter(e.target.value as typeof kindFilter);setLibraryPreview(false);setDeck([])}}><option value="all">All types</option>{(tab==='recent'||tab==='presentations')&&<option value="deck">Presentations</option>}{(tab==='recent'||tab==='resources'||tab==='lesson')&&<option value="text">Text / notes</option>}</select></div>}
  <div hidden={minimized} className={styles.contentDrawerBody+(compact?' '+design.body:'')}>
   {feedbackMessage&&<small role="status">{feedbackMessage}</small>}
   {onEditCurrent&&<button type="button" onClick={onEditCurrent}>Edit current slide</button>}
  {(tab==='lesson'||tab==='resources'||tab==='recent'&&recentLibrary.length>0)&&!selected&&kindFilter!=='deck'&&<LiveResourcePicker key={compact?tab+':'+search:tab} initialQuery={compact?search:undefined} recentRefs={tab==='recent'?recentLibrary:undefined} onRemember={compact?ref=>onHistory?.('library',ref):undefined} onPreviewChange={compact?setLibraryPreview:undefined} classId={classId} lessonPlanId={lessonPlanId} schemeLessonId={schemeLessonId} linkedOnly={tab==='lesson'} compact={compact} onPresentSlide={compact?item=>run(async()=>{await onShow(item);if(alive.current)setFeedback('Shown to class.')}):undefined} dualActions canPrepare={canAdd} canPresent={canShow} onPrepare={slide=>onAdd(slide)} onPresent={onShowText} onClose={onClose}/>}
  {compact&&(tab==='presentations'||tab==='recent'&&recentIds.length>0)&&!selected&&!libraryPreview&&kindFilter!=='text'&&<><div className={design.listhead}><span>{listed.length} {listed.length===1?'resource':'resources'}</span><span>Presentations</span></div><div className={design.list} aria-label="Saved presentations">
   {decksLoading?<p role="status">Loading saved presentations…</p>:listed.length===0?<div className={design.empty}><Presentation size={25}/><strong>{search?'No matching presentations':tab==='recent'?'No recent presentations available':'No saved presentations'}</strong></div>:listed.map(item=><div key={item.id} className={design.item}><button type="button" className={design.row} disabled={busy} onClick={()=>open(item.id)}><span className={design.typeIcon}><Presentation size={24}/></span><span><strong>{item.title}</strong><small>{item.slideCount} slides · My presentation</small></span></button>{onInsert&&compatibleDecks.includes(item.id)&&<ClassroomIconButton type="button" label={'Insert '+item.title} disabled={busy} onClick={()=>open(item.id,true)}><Plus size={18}/></ClassroomIconButton>}<ClassroomIconButton type="button" label={'Open preview for '+item.title} disabled={busy} onClick={()=>open(item.id)}><Eye size={18}/></ClassroomIconButton></div>)}
  </div></>}
  {!compact&&<>  {tab==='presentations'&&<><label>Search presentations<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Presentation title"/></label><div className={styles.contentResults}>{decks.filter(item=>item.title.toLowerCase().includes(search.trim().toLowerCase())).map(item=><button type="button" key={item.id} disabled={busy} onClick={()=>open(item.id)}><strong>{item.title}</strong><small>{item.slideCount} slides</small></button>)}</div>{!decks.length&&<p>No saved presentations available.</p>}<button type="button" disabled={busy} onClick={onManagePresentations}>Manage presentations</button></>}
</>}
  {tab==='uploads'&&<>
    {compact?<><button type="button" onClick={()=>switchTab(previousTab.current)} className={design.back}><ChevronLeft size={17}/> Back to resources</button>{!selected&&!pendingPdf&&<p className={design.hint}>PDF, photos, VibeSchool JSON or PowerPoint. PowerPoint imports editable text and slide order only. Export to PDF to retain appearance.</p>}</>:<><label>Import resource<input type="file" accept={RESOURCE_IMPORT_ACCEPT} disabled={busy} onChange={e=>{const source=e.target.files?.[0];e.target.value='';if(source)chooseImport(source)}}/><small>PDF, photos, VibeSchool JSON or PowerPoint. PowerPoint imports editable text and slide order only, not original layout or media. Export to PDF first to retain appearance.</small></label></>}
    {!selected&&!pendingPdf&&<PrivateResourceFiles disabled={busy} onOpen={openSavedFile}/>}
    {pendingPdf&&<section aria-label="Choose PDF import mode" className={styles.contentSelection}>
      <strong>{pendingPdf.name}</strong><small>Keep the original appearance (up to 8 MB), or extract editable text (up to 12 MB, 30 pages). Editable import does not preserve layout or images.</small>
      <div className={styles.contentActions}><button type="button" onClick={()=>confirmPdf('original')}>Keep original PDF</button><button type="button" onClick={()=>confirmPdf('editable')}>Extract editable text</button><button type="button" onClick={()=>setPendingPdf(null)}>Cancel</button></div>
    </section>}
  </>}
  {selected&&<section className={styles.contentSelection+(compact?' '+design.preview:'')} aria-label="Private content preview">
    {compact&&<div className={design.previewHead}>{(tab==='presentations'||tab==='recent')&&<ClassroomIconButton type="button" label="Back to resources" onClick={()=>setDeck([])}><ChevronLeft size={18}/></ClassroomIconButton>}<div><strong>{selected.title||'Resource preview'}</strong><small><Lock size={12}/> Private preview</small></div></div>}
    <div className={compact?design.previewBody:undefined}>{studioFile(selected)?<StudioFilePreview reference={studioFile(selected)!} title={selected.title}/>:<SlideCanvas slide={selected} number={previewIndex+1} total={previewDeck.length} roomId={roomId} ownerPhotoPreview/>}</div>
    {previewDeck.length>1&&<div className={styles.contentActions}>
      <button type="button" disabled={busy||previewIndex===0} onClick={()=>setPreviewIndex(i=>i-1)}>Previous</button>
      <span>{previewIndex+1} / {previewDeck.length}</span>
      <button type="button" disabled={busy||previewIndex>=previewDeck.length-1} onClick={()=>setPreviewIndex(i=>i+1)}>Next</button>
    </div>}
    <div className={styles.contentActions}>
      {compact&&onInsert&&compatible(selected)&&<button type="button" disabled={busy} onClick={()=>void run(async()=>onInsert(selected))}>Insert</button>}
      <button type="button" disabled={busy||!canAdd} onClick={()=>onAdd(selected)}>Add to lesson</button>
      {previewDeck.length>1&&<button type="button" disabled={busy||!canAdd} onClick={()=>onAddDeck(previewDeck)}>Add all {previewDeck.length} slides</button>}
      <button type="button" className={styles.primary} disabled={busy||!canShow} onClick={()=>void run(async()=>{await onShow(selected);if(alive.current)setFeedback('Shown to class.')})}>Show to class</button>
    </div>
  </section>}
  {failure&&<p role="alert">{failure}</p>}{feedback&&<p role="status">{feedback}</p>}
  </div>
 </aside>
}
