'use client'
import {useEffect,useState,useRef,useCallback,type ReactNode} from 'react'
import {ArrowLeft,ArrowRight,CloudUpload,Eye,Presentation,FolderOpen,WandSparkles,Workflow,NotebookPen,ChevronLeft,ChevronRight,Plus,MoreHorizontal,PanelLeftClose,PanelRightClose,Maximize,Minimize,Settings2,GraduationCap,Palette,LayoutTemplate,HelpCircle,SquarePen,Play,Radio,CheckCircle2,MousePointer2,Focus,Pen,Shapes,Ruler,X,Type,Minus,ZoomIn,Image as ImageIcon} from 'lucide-react'
import pro from './VibeStudioPro.module.css'
import {VibeCanvasSlide,canUseVibeCanvas} from './VibeCanvasSlide'
import {AssessmentEditor} from './LiveSlideAssessmentEditor'
import type {CanvasCategory} from './VibeCanvasDock'
import {SlideCanvas,validSlide,diagramLabel,SLIDE_DIAGRAMS,SLIDE_THEMES,type LiveSlide,type SlideDiagram,type SlideTheme} from './LiveSlideCanvas'
import styles from './LiveClassroom.module.css'
import {SlidePrintPreview} from './LiveSlidePrintPreview'
import {PrivateSlideFields} from './LivePreparedAssessment'
import {EditableSlideCanvas} from './EditableSlideCanvas'
import {LiveStudioRehearsal} from './LiveStudioRehearsal'
import {TeachingToolsLibrary} from '@/components/learn/tools/TeachingToolsLibrary'
import {LiveResourcePicker} from './LiveResourcePicker'
import {validateStudioResources} from './LiveStudioResourceValidation'
import {StudioFilePreview,uploadStudioFile,validateStudioBoardFiles,validateStudioFiles} from './LiveStudioFiles'
import {importPresentationFile} from './LivePresentationImport'
import {exportDeck,buildTextRevealSlides,isPhotoBody,studioMinutes,setStudioMinutes,studioResource,studioFile,setStudioFile,encodeSlide,visualSlidePayload,decodeAssessment,slideAssessment,setSlideActivity,type SlideDemo} from './LiveSlideProtocol'
import {appendResourceObjects,composeVisualSlide,decodeBoard,emptyBoard,encodeBoard} from './LiveBoardProtocol'
import {ObjectBoard,SharedObjectBoard} from './LiveObjectBoard'
type Summary={id:string;title:string;revision:number;slideCount:number;boardCount:number;updatedAt:string}
type Version=Omit<Summary,'id'>
type Material={id:string;title:string;revision:number;slides:LiveSlide[];boardPages:string[]}
type Command=(action:string,id?:string|null,version?:number|null,payload?:Record<string,unknown>)=>Promise<unknown>
const blank=()=>({title:'',body:''})
const studioTabs=[['Slides',Presentation],['Whiteboards',Shapes],['Resources',FolderOpen],['Tools',WandSparkles],['Flow',Workflow],['Notes',NotebookPen]] as const
const themeNames:Record<SlideTheme,string>={paper:'Paper',ocean:'Ocean blue',forest:'Forest',night:'Night'}
function StudioDialog({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const node=dialog.current;node?.showModal();return()=>{if(node?.open)node.close()}},[])
 return <dialog ref={dialog} className={pro.dialog} aria-label={title} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}}><div className={pro.dialogHead}><h2>{title}</h2><button type="button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div><div className={pro.dialogBody}>{children}</div><footer className={pro.dialogFoot}><button type="button" onClick={onClose}>Done</button></footer></dialog>
}
export function isMaterial(v:unknown):v is Material{
 if(!v||typeof v!=='object')return false
 const m=v as Material
 return typeof m.id==='string'&&typeof m.title==='string'&&Number.isInteger(m.revision)&&m.revision>0&&Array.isArray(m.slides)&&m.slides.length>0&&m.slides.length<=30&&m.slides.every(validSlide)&&Array.isArray(m.boardPages)&&m.boardPages.length<=30&&m.boardPages.every(page=>typeof page==='string'&&page.length<=3500&&(page===''||!!decodeBoard(page)))
}
export function TeachingLibrary({command,currentDeck,onUse,onClose,attachToPlan=false,vibeStudio=false}:{command:Command;currentDeck:LiveSlide[]|null;onUse:(m:Material)=>void|Promise<void>;onClose?:()=>void;attachToPlan?:boolean;vibeStudio?:boolean}){
 const [slideRailCollapsed,setSlideRailCollapsed]=useState(false)
 const [inspector,setInspector]=useState<'Slide'|'Teaching'>('Slide')
 const [inspectorCollapsed,setInspectorCollapsed]=useState(false)
 const [focusCanvas,setFocusCanvas]=useState(false)
 const [mobilePanel,setMobilePanel]=useState<'slides'|'settings'|null>(null)
 const [studioDialog,setStudioDialog]=useState<'Theme'|'Options'|'Canvas'|null>(null)
 const [slideMenu,setSlideMenu]=useState<number|null>(null)
 const [activityOpen,setActivityOpen]=useState(false)
 const [activityError,setActivityError]=useState('')
 const [spotlight,setSpotlight]=useState(false)
 const [toolRequest,setToolRequest]=useState<{category:CanvasCategory;serial:number}|undefined>(undefined)
 const [zoomRequest,setZoomRequest]=useState<{zoom:number;serial:number}|undefined>(undefined)
 const [studioZoom,setStudioZoom]=useState(1)
 const [items,setItems]=useState<Summary[]>([]),[edit,setEdit]=useState<Material|null>(null),[index,setIndex]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [boardIndex,setBoardIndex]=useState(0),[undoBoards,setUndoBoards]=useState<string[]>([]),[redoBoards,setRedoBoards]=useState<string[]>([])
 useEffect(()=>{setToolRequest(undefined);setZoomRequest(undefined);setStudioZoom(1);setSpotlight(false)},[index])
 const [generation,setGeneration]=useState(0),[savedGeneration,setSavedGeneration]=useState(0)
 const generationRef=useRef(0)
 const markDirty=()=>{generationRef.current++;setGeneration(generationRef.current)}
 const markClean=()=>setSavedGeneration(generationRef.current)
 const dirty=generation!==savedGeneration
 const [saving,setSaving]=useState(false)
 const saveLock=useRef(false)
 const acknowledged=useRef<{id:string;revision:number}|null>(null)
 const exclusiveBusy=busy||saving
 const alive=useRef(false),lock=useRef(false),fileInput=useRef<HTMLInputElement>(null)
 const [saveProblem,setSaveProblem]=useState('')
 const [autoSave,setAutoSave]=useState(true)
 const [studioTab,setStudioTab]=useState<'Slides'|'Whiteboards'|'Resources'|'Tools'|'Flow'|'Notes'>('Slides')
 const [tool,setTool]=useState<'Content'|'Theme'|null>(null)
 const [libraryTab,setLibraryTab]=useState<'Presentations'|'Resources'|'Tools'|'History'>('Presentations')
 const [search,setSearch]=useState('')
 const entryTab=useRef<'Slides'|'Resources'>('Slides')
 const dragSlide=useRef<number|null>(null)
 useEffect(()=>{setStudioTab(entryTab.current);entryTab.current='Slides';setTool('Content');setStudioDialog(null);setActivityOpen(false);setSlideMenu(null);setToolRequest(undefined);setZoomRequest(undefined);setStudioZoom(1);setSpotlight(false);setMobilePanel(null)},[edit?.id])
 const [rehearsing,setRehearsing]=useState(false)
 const [resourceOpen,setResourceOpen]=useState(false)
 const [history,setHistory]=useState<{id:string;versions:Version[]}|null>(null)
 const [printDeck,setPrintDeck]=useState<Material|null>(null)
 const onUseRef=useRef(onUse)
 useEffect(()=>{onUseRef.current=onUse},[onUse])
 async function refresh(){
  const result=await command('materials_list') as {materials?:Summary[]}
  if(!Array.isArray(result.materials))throw Error('Invalid library response')
  if(alive.current)setItems(result.materials)
 }
 useEffect(()=>{alive.current=true;void refresh().catch(e=>{if(alive.current)setError(e instanceof Error?e.message:'Could not load presentations')});return()=>{alive.current=false}},[command])
 async function run(job:()=>Promise<void>){
  if(lock.current||saveLock.current)return
  lock.current=true;setBusy(true);setError('')
  try{await job()}catch(e){if(alive.current)setError(e instanceof Error?e.message:'Could not save presentation. Retry.')}
  finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 function mayReplace(){return !lock.current&&!saveLock.current&&(!dirty||window.confirm('Discard changes that have not reached the server?'))}
 function create(fromCurrent=false,target:'Slides'|'Resources'='Slides'){
  if(!mayReplace())return
  entryTab.current=target
  const slides=fromCurrent&&currentDeck?currentDeck.map(s=>({...s})):[blank()]
  setEdit({id:crypto.randomUUID(),title:fromCurrent?(slides[0]?.title||'Untitled presentation'):'Untitled presentation',revision:0,slides,boardPages:[]});setIndex(0);setBoardIndex(0);setUndoBoards([]);setRedoBoards([]);markDirty();setSaveProblem('')
 }
 function open(item:Summary,use=false,copy=false,target:'Slides'|'Resources'='Slides'){
  if(!mayReplace())return
  void run(async()=>{const result=await command('materials_get',null,null,{id:item.id})
   if(!isMaterial(result))throw Error('Invalid presentation response')
   if(!alive.current)return
   if(use){await validateStudioResources(result.slides);await validateStudioFiles(result.slides);await validateStudioBoardFiles(result.boardPages);if(alive.current)await onUse(result);return}
   entryTab.current=target
   setEdit(copy?{...result,id:crypto.randomUUID(),title:result.title.slice(0,113)+' (copy)',revision:0}:result);setIndex(0);setBoardIndex(0);setUndoBoards([]);setRedoBoards([]);copy?markDirty():markClean();setSaveProblem('')
  })
 }
 function openHistory(item:Summary){
  void run(async()=>{const response=await command('materials_versions',null,null,{id:item.id}) as {versions?:Version[]}
   if(!Array.isArray(response.versions)||!response.versions.every(v=>Number.isInteger(v.revision)&&v.revision>0&&typeof v.title==='string'&&typeof v.updatedAt==='string'&&Number.isInteger(v.slideCount)&&Number.isInteger(v.boardCount)))throw Error('Invalid version history response.')
   if(alive.current)setHistory({id:item.id,versions:response.versions})
  })
 }
 function restoreVersion(revision:number){
  if(!history||!mayReplace())return
  void run(async()=>{const source=await command('materials_version_get',null,null,{id:history.id,revision})
   if(!isMaterial(source)||source.id!==history.id||source.revision!==revision)throw Error('Invalid saved version.')
   if(!alive.current)return
   setEdit({...source,id:crypto.randomUUID(),title:source.title.slice(0,108)+' (restored)',revision:0});setIndex(0);setBoardIndex(0);setUndoBoards([]);setRedoBoards([]);markDirty();setSaveProblem('');setHistory(null)
  })
 }
 function patch(p:Partial<LiveSlide>){
  if(lock.current)return
  setEdit(m=>m?{...m,slides:m.slides.map((s,i)=>i===index?{...s,...p}:s)}:m);markDirty()
 }
 function boardForPage(value:string,page:number,total:number):string{
  if(!value)return encodeBoard(emptyBoard(page,total))
  const doc=decodeBoard(value)
  return doc?encodeBoard({...doc,page,total}):''
 }
 function changeBoard(value:string){
  if(lock.current||!edit||boardIndex>=edit.boardPages.length)return
  const normalized=boardForPage(value,boardIndex+1,edit.boardPages.length)
  if(!normalized||normalized===edit.boardPages[boardIndex])return
  setUndoBoards(history=>[...history.slice(-29),edit.boardPages[boardIndex]])
  setRedoBoards([])
  setEdit(current=>current?{...current,boardPages:current.boardPages.map((page,i)=>i===boardIndex?normalized:page)}:current)
  markDirty()
 }
 function addBoard(after=boardIndex){
  if(!edit||lock.current||edit.boardPages.length>=30)return
  const next=[...edit.boardPages]
  const position=Math.max(0,Math.min(next.length,after+1))
  next.splice(position,0,encodeBoard(emptyBoard(position+1,next.length+1)))
  setEdit(current=>current?{...current,boardPages:next.map((page,i)=>boardForPage(page,i+1,next.length))}:current)
  setBoardIndex(position);setUndoBoards([]);setRedoBoards([]);markDirty()
 }
 function duplicateBoard(){
  if(!edit||edit.boardPages.length>=30||boardIndex>=edit.boardPages.length)return
  const next=[...edit.boardPages],copy=decodeBoard(next[boardIndex])
  if(!copy)return
  next.splice(boardIndex+1,0,encodeBoard({...copy,page:boardIndex+2,total:next.length+1}))
  setEdit(current=>current?{...current,boardPages:next.map((page,i)=>boardForPage(page,i+1,next.length))}:current)
  setBoardIndex(boardIndex+1);setUndoBoards([]);setRedoBoards([]);markDirty()
 }
 function removeBoard(){
  if(!edit||edit.boardPages.length<=1||boardIndex>=edit.boardPages.length||!window.confirm('Delete this whiteboard page from the lesson?'))return
  const next=edit.boardPages.filter((_,i)=>i!==boardIndex)
  setEdit(current=>current?{...current,boardPages:next.map((page,i)=>boardForPage(page,i+1,next.length))}:current)
  setBoardIndex(Math.max(0,boardIndex-1));setUndoBoards([]);setRedoBoards([]);markDirty()
 }
 function undoBoard(){
  const current=edit?.boardPages[boardIndex],previous=undoBoards.at(-1)
  if(!edit||!current||!previous)return
  setRedoBoards(items=>[...items.slice(-29),current]);setUndoBoards(items=>items.slice(0,-1))
  setEdit(value=>value?{...value,boardPages:value.boardPages.map((page,i)=>i===boardIndex?previous:page)}:value);markDirty()
 }
 function redoBoard(){
  const current=edit?.boardPages[boardIndex],next=redoBoards.at(-1)
  if(!edit||!current||!next)return
  setUndoBoards(items=>[...items.slice(-29),current]);setRedoBoards(items=>items.slice(0,-1))
  setEdit(value=>value?{...value,boardPages:value.boardPages.map((page,i)=>i===boardIndex?next:page)}:value);markDirty()
 }
 const save=useCallback(async(use=false)=>{
  if(!edit||!edit.title.trim()||lock.current||saveLock.current||generation!==generationRef.current)return
  if(acknowledged.current?.id===edit.id&&acknowledged.current.revision>edit.revision)return
  if(!dirty&&edit.revision>0&&!use)return
  const snapshot=edit, submittedGeneration=generation
  // Ordinary saves never disable the editor. Launch/attach is exclusive.
  saveLock.current=true;setSaving(true);setSaveProblem('')
  if(use){lock.current=true;setBusy(true)}
  try{
   if(use){await validateStudioResources(snapshot.slides);await validateStudioFiles(snapshot.slides);await validateStudioBoardFiles(snapshot.boardPages)}
   if(!dirty&&snapshot.revision>0){if(alive.current&&use)await onUseRef.current(snapshot);return}
   const result=await command('materials_save',null,null,{id:snapshot.id,revision:snapshot.revision,title:snapshot.title,slides:snapshot.slides,boardPages:snapshot.boardPages})
   if(!isMaterial(result)||result.id!==snapshot.id||result.revision!==snapshot.revision+1)throw Error('Invalid presentation save response.')
   if(!alive.current)return
   acknowledged.current={id:result.id,revision:result.revision}
   // Advance the revision without discarding changes typed during the request.
   setEdit(current=>current?.id===snapshot.id?{...current,revision:result.revision}:current)
   setSavedGeneration(submittedGeneration)
   setItems(items=>[{id:result.id,title:result.title,revision:result.revision,slideCount:result.slides.length,boardCount:result.boardPages.length,updatedAt:new Date().toISOString()},...items.filter(item=>item.id!==result.id)])
   if(use)await onUseRef.current(result)
  }catch(e){
   if(alive.current)setSaveProblem(e instanceof Error?e.message:'Could not save. Retry.')
  }finally{saveLock.current=false;if(use)lock.current=false;if(alive.current){setSaving(false);if(use)setBusy(false)}}
 },[edit,dirty,generation,command,onClose])
 useEffect(()=>{
  if(!autoSave||!dirty||busy||saving||saveProblem||!edit?.title.trim())return
  const timer=window.setTimeout(()=>void save(),1500)
  return()=>window.clearTimeout(timer)
 },[autoSave,dirty,busy,saving,saveProblem,edit,save])
 useEffect(()=>{
  if(!dirty)return
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''}
  window.addEventListener('beforeunload',warn)
  return()=>window.removeEventListener('beforeunload',warn)
 },[dirty])
 function preserveCopy(){
  if(!edit||lock.current||saveLock.current)return
  setEdit({...edit,id:crypto.randomUUID(),revision:0,title:edit.title.slice(0,109)+' (recovered)'})
  markDirty();setSaveProblem('')
 }

 function download(){
  if(!edit||busy)return
  setError('')
  try{const content=exportDeck(edit.title,edit.slides);const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));try{const link=document.createElement('a');link.href=url;link.download='vibeschool-presentation.json';document.body.appendChild(link);try{link.click()}finally{link.remove()}}finally{window.setTimeout(()=>URL.revokeObjectURL(url),1000)}}catch(e){setError(e instanceof Error?e.message:'Could not export presentation.')}
 }
 function downloadPowerPoint(){
  if(!edit||busy)return
  void run(async()=>{const {exportPowerPoint}=await import('./LiveSlidePowerPoint');const blob=exportPowerPoint(edit.slides);const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='vibeschool-slides.pptx';document.body.appendChild(link);try{link.click()}finally{link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}})
 }
 function loadFile(file:File){
  if(busy||lock.current||saveLock.current||!mayReplace())return
  void run(async()=>{if(/\.pptx$/i.test(file.name)&&!window.confirm('Import editable PowerPoint text? Original pictures, shapes, animations and layout will not be preserved.'))return;const deck=await importPresentationFile(file);if(!alive.current)return;setEdit({id:crypto.randomUUID(),title:deck.title,slides:deck.slides,boardPages:[],revision:0});setIndex(0);setBoardIndex(0);setUndoBoards([]);setRedoBoards([]);markDirty();setSaveProblem('')})
 }
 function attachFile(file:File){
  if(!edit||lock.current||saveLock.current||edit.slides.length>=30)return
  void run(async()=>{const ref=await uploadStudioFile(file);if(!alive.current)return
   const stage:LiveSlide={title:file.name.replace(/\.[^.]+$/,'').trim().slice(0,120)||'Prepared file',body:'Prepared teaching file'}
   const notes=setStudioFile(stage,ref);if(!notes)throw Error('Could not attach the file.')
   setEdit({...edit,slides:[...edit.slides,{...stage,notes}]});setIndex(edit.slides.length);markDirty();if(vibeStudio)setStudioTab('Slides')
  })
 }
 function changeDeck(slides:LiveSlide[],nextIndex:number){if(lock.current)return;setEdit(m=>m?{...m,slides}:m);setIndex(nextIndex);markDirty()}
 function prepareDemo(demo:SlideDemo){
  if(!edit||lock.current)return
  const current=edit.slides[index];if(!current)return
  if(studioFile(current)||studioResource(current)){setError('Choose a regular slide before inserting a teaching tool. The linked resource is unchanged.');return}
  const body=composeVisualSlide(current.body,demo,()=>crypto.randomUUID().replaceAll('-',''))
  if(!body||!encodeSlide({...current,body},index+1,edit.slides.length)){setError('This slide cannot fit another tool. Existing content is unchanged.');return}
  setError('')
  patch({body})
  setTool('Content')
  setStudioTab('Slides')
 }
 function move(delta:number){if(!edit)return;const target=index+delta;if(target<0||target>=edit.slides.length)return;const next=[...edit.slides];[next[index],next[target]]=[next[target],next[index]];changeDeck(next,target)}
 const slide=edit?.slides[index]
 if(history)return <section className={styles.slideFields} aria-label="Presentation versions"><div className={styles.controls}><strong>Version history</strong><button type="button" disabled={exclusiveBusy} onClick={()=>setHistory(null)}>Back to preparation</button></div>{error&&<p role="alert">{error}</p>}<small>Latest version and up to ten earlier saves. Restore creates a separate copy.</small>{history.versions.map(v=><div key={v.revision} className={styles.controls}><span>Version {v.revision} · {v.title} · {v.slideCount} slides · {v.boardCount} whiteboards</span><button type="button" disabled={exclusiveBusy} onClick={()=>restoreVersion(v.revision)}>Restore as copy</button></div>)}</section>
 if(resourceOpen&&edit)return <LiveResourcePicker classId={null} lessonPlanId={null} schemeLessonId={null} canPresent={!exclusiveBusy&&(studioTab==='Whiteboards'?(decodeBoard(edit.boardPages[boardIndex]??'')?.objects.length??40)<40:edit.slides.length<30)} onPresent={()=>{}} onPrepare={page=>{if(lock.current||saveLock.current)return;if(studioTab==='Whiteboards'){const current=edit.boardPages[boardIndex]??encodeBoard(emptyBoard(boardIndex+1,Math.max(1,edit.boardPages.length)));const doc=decodeBoard(current);const next=doc&&appendResourceObjects(doc,page,()=>crypto.randomUUID().replaceAll('-',''));if(!next){setError('This resource does not fit on the whiteboard. Its existing content is unchanged.');return}changeBoard(next)}else{if(edit.slides.length>=30)return;changeDeck([...edit.slides,page],edit.slides.length);if(vibeStudio)setStudioTab('Slides')}setResourceOpen(false)}} onClose={()=>setResourceOpen(false)}/>
 if(rehearsing&&edit)return <LiveStudioRehearsal
  vibeStudio={vibeStudio}
  title={edit.title}
  slides={edit.slides}
  boardPages={edit.boardPages}
  initialIndex={index}
  onClose={selected=>{setIndex(selected);setStudioTab('Slides');setRehearsing(false)}}
  onSave={()=>void save()}
  onPrepare={()=>void save(true)}
  saveDisabled={busy||saving||!edit.title.trim()}
  prepareLabel={attachToPlan?'Save & attach':'Prepare for Live'}
  status={saving?'Saving…':dirty?'Unsaved changes':'All changes saved'}
  error={saveProblem}
 />

 if(onClose&&vibeStudio&&edit&&slide){
  const hasContent=edit.slides.some(s=>s.title.trim()||s.body.trim()||!!slideAssessment(s)||!!studioFile(s)||!!studioResource(s))||edit.boardPages.some(page=>(decodeBoard(page)?.objects.length??0)>0)
  const board=edit.boardPages[boardIndex]??''
  const boardDoc=decodeBoard(board)
  const file=studioFile(slide),linked=studioResource(slide)
  const regular=!file&&!linked
  const canvasAvailable=regular&&canUseVibeCanvas(slide)
  const activity=slideAssessment(slide)
  const closeTab=()=>setStudioTab('Slides')
  const closeEditor=()=>{if(mayReplace()){setEdit(null);markClean();setSaveProblem('');setLibraryTab('Presentations');setStudioTab('Slides');setStudioDialog(null)}}
  const chooseSlide=(i:number)=>{setIndex(i);setSlideMenu(null);setMobilePanel(null);setToolRequest(undefined);setZoomRequest(undefined);setStudioZoom(1);setSpotlight(false)}
  const addAfter=()=>{if(busy||edit.slides.length>=30)return;changeDeck([...edit.slides.slice(0,index+1),blank(),...edit.slides.slice(index+1)],index+1);setSlideMenu(null);setMobilePanel(null);setToolRequest(undefined)}
  const askTool=(category:CanvasCategory)=>{if(!canvasAvailable)return;setSpotlight(false);setStudioDialog(null);setToolRequest(previous=>({category,serial:(previous?.serial??0)+1}))}
  const openQuiz=()=>{setActivityError('');setActivityOpen(true)}
  const nav=(delta:number)=>chooseSlide(Math.max(0,Math.min(edit.slides.length-1,index+delta)))
  const remove=(i:number)=>{if(busy||edit.slides.length<=1||!window.confirm('Delete this slide from the draft?'))return;changeDeck(edit.slides.filter((_,j)=>j!==i),Math.max(0,Math.min(index-(i<index?1:0),edit.slides.length-2)));setSlideMenu(null)}
  const copy=(i:number)=>{if(busy||edit.slides.length>=30)return;changeDeck([...edit.slides.slice(0,i+1),{...edit.slides[i]},...edit.slides.slice(i+1)],i+1);setSlideMenu(null)}
  const reorder=(i:number,delta:number)=>{if(busy)return;const j=i+delta;if(j<0||j>=edit.slides.length)return;const next=[...edit.slides];[next[i],next[j]]=[next[j],next[i]];changeDeck(next,j);setSlideMenu(null)}
  const applyQuiz=(body:string)=>{if(decodeAssessment(slide.body)){patch({body});setActivityOpen(false);return}const next=setSlideActivity(slide,body);if(next===null){setActivityError('Shorten the private notes before adding this activity.');return}patch({notes:next});setActivityOpen(false)}
  const stageMinutes=studioMinutes(slide)
  const status=saving?'Saving…':saveProblem?'Save failed':dirty?'Unsaved changes':edit.revision>0?'All changes saved':'New presentation'
  return <div className={pro.shell} data-vibestudio-pro="true">
   <header className={pro.header}>
    <button type="button" aria-label="My presentations" title="My presentations" disabled={exclusiveBusy} onClick={closeEditor}><ArrowLeft size={19}/></button>
    <div className={pro.brand}><span className={pro.logo} aria-hidden="true"/>VibeStudio</div>
    <label className={pro.title}><span className={pro.sr}>Presentation name</span><input aria-label="Presentation name" value={edit.title} maxLength={120} disabled={busy} onChange={e=>{if(lock.current)return;const title=e.target.value;setEdit(m=>m?{...m,title}:m);markDirty()}}/><SquarePen size={16}/></label>
    <span className={pro.status} data-saved={!dirty&&!saving&&!saveProblem} role="status">{!dirty&&!saving&&!saveProblem&&<CheckCircle2 size={15}/>}<span>{status}</span></span>
    <button type="button" className={pro.headerAction} aria-label="Save presentation" disabled={exclusiveBusy||!edit.title.trim()} onClick={()=>void save()}><CloudUpload size={18}/><span>Save</span></button>
    <button type="button" className={pro.headerAction} aria-label="Preview" disabled={busy||!hasContent} onClick={()=>setRehearsing(true)}><Eye size={18}/><span>Preview</span></button>
    <button type="button" aria-label="Presentation options" title="Presentation options" onClick={()=>setStudioDialog('Options')}><MoreHorizontal size={22}/></button>
   </header>
   <nav className={pro.tabs} aria-label="Private studio tools">{studioTabs.map(([tab,Icon])=><button type="button" key={tab} aria-pressed={studioTab===tab} onClick={()=>{setStudioTab(tab);setMobilePanel(null);setSlideMenu(null)}}><Icon size={19}/><span>{tab}</span></button>)}</nav>
   <section className={pro.work} aria-label="VibeStudio workspace" data-rail-closed={slideRailCollapsed} data-inspector-closed={inspectorCollapsed} data-focus={focusCanvas} data-mobile-panel={mobilePanel??''}>
    <aside className={pro.rail} aria-label={studioTab==='Whiteboards'?'Whiteboards':'Slides'}>
     <div className={pro.panelHead}><strong>{studioTab==='Whiteboards'?`Whiteboards (${edit.boardPages.length})`:`Slides (${edit.slides.length})`}</strong><button type="button" aria-label="Toggle slides" title="Toggle slides" aria-expanded={!slideRailCollapsed} onClick={()=>{setSlideRailCollapsed(v=>!v);setMobilePanel(null)}}><PanelLeftClose size={18}/></button></div>
     {studioTab==='Whiteboards'?<>
      <button className={pro.add} type="button" disabled={busy||edit.boardPages.length>=30} onClick={()=>addBoard()}><Plus size={18}/>Add whiteboard</button>
      <nav className={pro.thumbs} aria-label="Whiteboard pages">{edit.boardPages.map((page,i)=><div className={pro.thumbRow} key={i}><span>{i+1}</span><button type="button" className={pro.thumb} aria-label={'Whiteboard page '+(i+1)} aria-pressed={i===boardIndex} disabled={busy} onClick={()=>{setBoardIndex(i);setUndoBoards([]);setRedoBoards([])}}>{page&&<SharedObjectBoard value={page} thumbnail/>}</button></div>)}</nav>
     </>:<>
      <button className={pro.add} type="button" disabled={busy||edit.slides.length>=30} onClick={addAfter}><Plus size={18}/>Add slide</button>
      <nav className={pro.thumbs} aria-label="Presentation thumbnails">{edit.slides.map((item,i)=><div className={pro.thumbRow} key={i} draggable={!busy} onDragStart={e=>{dragSlide.current=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i))}} onDragEnd={()=>{dragSlide.current=null}} onDragOver={e=>{if(dragSlide.current!==null&&!busy)e.preventDefault()}} onDrop={e=>{e.preventDefault();const from=dragSlide.current;dragSlide.current=null;if(from===null||from===i||busy||from<0||from>=edit.slides.length)return;const next=[...edit.slides];const [moved]=next.splice(from,1);next.splice(i,0,moved);changeDeck(next,i);setSlideMenu(null)}}>
       <span>{i+1}</span><div className={pro.thumbWrap}><button type="button" className={pro.thumb} aria-label={'Slide '+(i+1)+': '+(item.title||'Untitled')} aria-pressed={i===index} disabled={busy} onClick={()=>chooseSlide(i)}><SlideCanvas slide={item} number={i+1} total={edit.slides.length} mini ownerPhotoPreview/></button><button type="button" className={pro.dots} aria-label={'Actions for slide '+(i+1)} title="Slide actions" aria-expanded={slideMenu===i} disabled={busy} onClick={()=>setSlideMenu(i)}><MoreHorizontal size={17}/></button></div>
      </div>)}</nav>
     </>}
    </aside>
    <section className={pro.center} aria-label={studioTab==='Whiteboards'?'Whiteboard workspace':'Slide workspace'}>
     {studioTab==='Whiteboards'?<div className={pro.toolstrip} role="group" aria-label="Whiteboard page actions">
      <button type="button" disabled={busy||!undoBoards.length} onClick={undoBoard}><ArrowLeft size={18}/>Undo</button>
      <button type="button" disabled={busy||!redoBoards.length} onClick={redoBoard}><ArrowRight size={18}/>Redo</button>
      <button type="button" disabled={busy||edit.boardPages.length>=30} onClick={()=>addBoard()}><Plus size={18}/>Add page</button>
      <button type="button" disabled={busy||!boardDoc||edit.boardPages.length>=30} onClick={duplicateBoard}><MoreHorizontal size={18}/>Duplicate</button>
      <button type="button" disabled={exclusiveBusy||!boardDoc||boardDoc.objects.length>=40} onClick={()=>setResourceOpen(true)}><FolderOpen size={18}/>Add resource</button>
      <button type="button" disabled={busy||edit.boardPages.length<=1} onClick={removeBoard}><X size={18}/>Delete</button>
     </div>:<div className={pro.toolstrip} role="group" aria-label="Studio tools">
      <button type="button" aria-pressed={!spotlight&&toolRequest?.category!=='draw'} disabled={busy||!canvasAvailable} onClick={()=>askTool('select')}><MousePointer2 size={18}/>Pointer</button>
      <button type="button" aria-pressed={spotlight} onClick={()=>setSpotlight(v=>!v)}><Focus size={18}/>Spotlight</button>
      <button type="button" aria-pressed={!spotlight&&toolRequest?.category==='draw'} disabled={busy||!canvasAvailable} onClick={()=>askTool('draw')}><Pen size={18}/>Draw</button>
      <button type="button" disabled={busy||!canvasAvailable} onClick={()=>setStudioDialog('Canvas')}><Shapes size={18}/>Canvas</button>
      <button type="button" disabled={busy||!regular} onClick={openQuiz}><HelpCircle size={18}/>Quiz</button>
      <button type="button" onClick={()=>setStudioTab('Notes')}><NotebookPen size={18}/>Note</button>
     </div>}
     <div className={pro.stage}>
      <div className={pro.viewport}>
       <div className={pro.canvasFrame} data-layout={studioTab==='Whiteboards'?'wide':slide.layout??'wide'} data-theme={studioTab==='Whiteboards'?'paper':slide.theme??'paper'} data-font={slide.font??'normal'}>
        {studioTab==='Whiteboards'?(boardDoc?<ObjectBoard key={edit.id+':board:'+boardIndex} value={board} page={boardIndex+1} total={edit.boardPages.length} onChange={changeBoard} disabled={busy} onUndo={undoBoard} onRedo={redoBoard} canUndo={!!undoBoards.length} canRedo={!!redoBoards.length} labTools floatingTools allowInstruments allowRoomPhotos={false}/>:<div role="status" className={pro.ready}><span>Add a whiteboard page to begin. It remains private until you present it in VibeClass.</span></div>):regular?<VibeCanvasSlide key={edit.id+':'+index} slide={slide} number={index+1} total={edit.slides.length} disabled={busy} onChange={patch} studioMode studioToolRequest={toolRequest} studioZoomRequest={zoomRequest} onStudioZoomChange={setStudioZoom}/>:<EditableSlideCanvas key={edit.id+':'+index} slide={slide} number={index+1} total={edit.slides.length} titleLabel="Slide title" disabled={busy} floatingTools={false} allowActivities={false} onChange={patch} preview={file?<StudioFilePreview reference={file} title={slide.title}/>:undefined}/>}
        {studioTab==='Slides'&&spotlight&&<div className={pro.spotlight} role="group" aria-label="Private spotlight" tabIndex={0} onPointerMove={e=>{const bounds=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--x',(e.clientX-bounds.left)+'px');e.currentTarget.style.setProperty('--y',(e.clientY-bounds.top)+'px')}} onKeyDown={e=>{if(e.key==='Escape'){setSpotlight(false);return}const delta:Record<string,[number,number]>={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]};const d=delta[e.key];if(!d)return;e.preventDefault();const node=e.currentTarget,r=node.getBoundingClientRect();const x=parseFloat(node.style.getPropertyValue('--x'))||r.width/2,y=parseFloat(node.style.getPropertyValue('--y'))||r.height/2;node.style.setProperty('--x',Math.min(r.width,Math.max(0,x+d[0]))+'px');node.style.setProperty('--y',Math.min(r.height,Math.max(0,y+d[1]))+'px')}}/>}
       </div>
      </div>
      <div className={pro.stageFoot}>{studioTab==='Whiteboards'?<><div className={pro.pill}><button type="button" aria-label="Open whiteboard list" className={pro.mobileOnly} onClick={()=>setMobilePanel(v=>v==='slides'?null:'slides')}><Presentation size={17}/></button><button type="button" aria-label="Previous whiteboard" disabled={busy||boardIndex===0} onClick={()=>setBoardIndex(i=>Math.max(0,i-1))}><ChevronLeft size={17}/></button><span>Whiteboard {edit.boardPages.length?boardIndex+1:0} of {edit.boardPages.length}</span><button type="button" aria-label="Next whiteboard" disabled={busy||boardIndex>=edit.boardPages.length-1} onClick={()=>setBoardIndex(i=>Math.min(edit.boardPages.length-1,i+1))}><ChevronRight size={17}/></button></div><div className={pro.pill}><span>Private until presented</span><button type="button" aria-label={focusCanvas?'Exit focus canvas':'Focus canvas'} title="Focus canvas" aria-pressed={focusCanvas} onClick={()=>{setFocusCanvas(v=>!v);setMobilePanel(null)}}>{focusCanvas?<Minimize size={18}/>:<Maximize size={18}/>}</button></div></>:<><div className={pro.pill}><button type="button" className={pro.mobileOnly} aria-label="Open slide list" onClick={()=>setMobilePanel(v=>v==='slides'?null:'slides')}><Presentation size={17}/></button><button type="button" aria-label="Previous slide" disabled={busy||index===0} onClick={()=>nav(-1)}><ChevronLeft size={17}/></button><span>Slide {index+1} of {edit.slides.length}</span><button type="button" aria-label="Next slide" disabled={busy||index===edit.slides.length-1} onClick={()=>nav(1)}><ChevronRight size={17}/></button></div><div className={pro.pill}>{canvasAvailable&&<><button type="button" aria-label="Zoom out" title="Zoom out" disabled={studioZoom<=1} onClick={()=>setZoomRequest(v=>({zoom:Math.max(1,studioZoom-.25),serial:(v?.serial??0)+1}))}><Minus size={16}/></button><button type="button" aria-label="Fit slide" title="Fit slide" onClick={()=>setZoomRequest(v=>({zoom:1,serial:(v?.serial??0)+1}))}>{Math.round(studioZoom*100)}%</button><button type="button" aria-label="Zoom in" title="Zoom in" disabled={studioZoom>=4} onClick={()=>setZoomRequest(v=>({zoom:Math.min(4,studioZoom+.25),serial:(v?.serial??0)+1}))}><ZoomIn size={16}/></button></>}<button type="button" aria-label={focusCanvas?'Exit focus canvas':'Focus canvas'} title="Focus canvas" aria-pressed={focusCanvas} onClick={()=>{setFocusCanvas(v=>!v);setMobilePanel(null)}}>{focusCanvas?<Minimize size={18}/>:<Maximize size={18}/>}</button><button type="button" className={pro.mobileOnly} aria-label="Open slide settings" onClick={()=>setMobilePanel(v=>v==='settings'?null:'settings')}><Settings2 size={18}/></button></div></>}</div>
     </div>
    </section>
    <aside className={pro.inspector} aria-label="Slide settings">
     <div className={pro.panelHead}><div className={pro.switcher}><button type="button" aria-pressed={inspector==='Slide'} onClick={()=>setInspector('Slide')}><Settings2 size={16}/>Slide</button><button type="button" aria-pressed={inspector==='Teaching'} onClick={()=>setInspector('Teaching')}><GraduationCap size={17}/>Teaching</button></div><button type="button" aria-label="Toggle settings" title="Toggle settings" aria-expanded={!inspectorCollapsed} onClick={()=>{setInspectorCollapsed(v=>!v);setMobilePanel(null)}}><PanelRightClose size={18}/></button></div>
     <div className={pro.inspectorBody}>{inspector==='Slide'?<>
      <div className={pro.field}><strong><Palette size={16}/>Theme</strong><button type="button" className={pro.themeButton} aria-label="Theme" disabled={busy} onClick={()=>setStudioDialog('Theme')}><span className={pro.themeSwatch} data-theme={slide.theme??'paper'}/><span>{themeNames[slide.theme??'paper']}</span><ChevronRight size={16}/></button></div>
      <div className={pro.field}><strong><LayoutTemplate size={16}/>Layout</strong><div className={pro.layouts}>{(['wide','portrait'] as const).map(layout=><button type="button" key={layout} aria-label={layout==='wide'?'Wide layout':'Portrait layout'} aria-pressed={(slide.layout??'wide')===layout} disabled={busy} onClick={()=>patch({layout})}><span data-orientation={layout}/>{layout==='wide'?'Wide':'Portrait'}</button>)}</div></div>
      <div className={pro.two}><label className={pro.field}><strong>Text size</strong><select aria-label="Text size" disabled={busy} value={slide.font??'normal'} onChange={e=>patch({font:e.target.value==='large'?'large':'normal'})}><option value="normal">Normal</option><option value="large">Large</option></select></label><label className={pro.field}><strong>Diagram</strong><select aria-label="Diagram" disabled={busy||!regular||visualSlidePayload(slide.body)!==null} value={slide.diagram??'none'} onChange={e=>patch({diagram:e.target.value as SlideDiagram})}>{SLIDE_DIAGRAMS.map(d=><option value={d} key={d}>{diagramLabel(d)}</option>)}</select></label></div>
      <button type="button" className={pro.tile} disabled={busy||!regular} onClick={openQuiz}><HelpCircle size={20}/><span><strong>{activity?'Edit quiz / poll':'Quiz / Poll'}</strong><small>{activity?'Activity attached':'Add an activity'}</small></span><ChevronRight size={16}/></button>
      <button type="button" className={pro.tile} disabled={busy||!canvasAvailable} onClick={()=>setStudioDialog('Canvas')}><Shapes size={20}/><span><strong>Interactive Canvas</strong><small>Text, drawing and instruments</small></span><ChevronRight size={16}/></button>
      <button type="button" className={pro.tile} disabled={busy||!regular} onClick={()=>setStudioTab('Tools')}><Play size={20}/><span><strong>Demonstration</strong><small>Choose a teaching model</small></span><ChevronRight size={16}/></button>
      <div className={pro.ready}><CheckCircle2 size={19}/><span><strong>{hasContent?'Ready to preview':'Add slide content'}</strong><small>{hasContent?'Rehearse privately before preparing live.':'Add text, resources or an activity.'}</small></span></div>
     </>:<>
      <PrivateSlideFields key={edit.id+':inspector:'+index} slide={slide} disabled={busy} onChange={notes=>patch({notes})}/>
      <label className={pro.field}><strong>Stage duration (minutes)</strong><input aria-label="Stage duration" type="number" min={0} max={120} value={stageMinutes} disabled={busy} onChange={e=>{const next=setStudioMinutes(slide,Math.max(0,Math.min(120,Math.trunc(Number(e.target.value)||0))));if(next===null)setError('Shorten the private notes before adding duration.');else patch({notes:next})}}/></label>
      <button type="button" className={pro.tile} onClick={()=>setStudioTab('Flow')}><Workflow size={19}/><span>Session flow</span><ChevronRight size={16}/></button>
     </>}</div>
    </aside>
   </section>
   <footer className={pro.footer}><button type="button" className={pro.secondary} disabled={exclusiveBusy||!hasContent} onClick={()=>setRehearsing(true)}><Play size={19}/>Rehearse</button><button type="button" className={pro.primary} disabled={exclusiveBusy||!edit.title.trim()} onClick={()=>void save(true)}><Radio size={21}/>{attachToPlan?'Save & attach':'Prepare for Live'}</button></footer>
   {(error||saveProblem)&&<div className={pro.alert} role="alert"><span>{saveProblem?.includes('live_material_conflict')?'A newer version exists. Your draft is intact. Recover as a new copy or reopen the latest saved version.':saveProblem||error}</span>{saveProblem&&<button type="button" disabled={exclusiveBusy} onClick={()=>void save()}>Retry save</button>}{saveProblem.includes('live_material_conflict')&&<button type="button" disabled={exclusiveBusy} onClick={preserveCopy}>Recover as new copy</button>}{error&&!saveProblem&&<button type="button" onClick={()=>setError('')}>Dismiss</button>}</div>}
   {slideMenu!==null&&edit.slides[slideMenu]&&<StudioDialog title={'Slide '+(slideMenu+1)+' actions'} onClose={()=>setSlideMenu(null)}><div className={pro.menu}><button type="button" disabled={busy||edit.slides.length>=30} onClick={()=>copy(slideMenu)}>Duplicate slide</button><button type="button" disabled={busy||slideMenu===0} onClick={()=>reorder(slideMenu,-1)}>Move earlier</button><button type="button" disabled={busy||slideMenu===edit.slides.length-1} onClick={()=>reorder(slideMenu,1)}>Move later</button><button type="button" disabled={busy||edit.slides.length<=1} onClick={()=>remove(slideMenu)}>Delete slide</button><button type="button" disabled={busy||buildTextRevealSlides(edit.slides[slideMenu],31-edit.slides.length).length===0} onClick={()=>{const steps=buildTextRevealSlides(edit.slides[slideMenu],31-edit.slides.length);if(steps.length&&window.confirm('Replace this slide with '+steps.length+' progressive teaching steps?')){changeDeck([...edit.slides.slice(0,slideMenu),...steps,...edit.slides.slice(slideMenu+1)],slideMenu);setSlideMenu(null)}}}>Build reveal steps</button>{slideMenu===index&&<label>Quick template<select value="" disabled={busy} onChange={e=>{const value=e.target.value;if(!value)return;if((slide.title||slide.body)&&!window.confirm('Replace slide text with this template?'))return;const templates:Record<string,Partial<LiveSlide>>={goal:{title:'Learning goal',body:'By the end of this lesson, you will be able to…'},example:{title:'Worked example',body:'Problem:\nStep 1:\nStep 2:\nAnswer:'},question:{title:'Try it',body:'Question:\nThink about your answer.'},summary:{title:'Remember',body:'Key idea:\nExample:'}};patch(templates[value]??{})}}><option value="">Choose a template</option><option value="goal">Learning goal</option><option value="example">Worked example</option><option value="question">Question</option><option value="summary">Summary</option></select></label>}</div></StudioDialog>}
   {studioTab==='Resources'&&<StudioDialog title="Resources" onClose={closeTab}><div className={pro.panelFields}><><button type="button" disabled={exclusiveBusy||edit.slides.length>=30} onClick={()=>setResourceOpen(true)}>Add approved resource page</button><label>Add private photo or PDF<input aria-label="Add private photo or PDF" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={exclusiveBusy||edit.slides.length>=30} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)attachFile(file)}}/><small>8 MB maximum · private until presented</small></label></></div></StudioDialog>}
   {studioTab==='Tools'&&<StudioDialog title="Teaching tools" onClose={closeTab}><TeachingToolsLibrary onPrepare={prepareDemo} disabled={busy}/>{error&&<p role="alert">{error}</p>}</StudioDialog>}
   {studioTab==='Flow'&&<StudioDialog title="Session flow" onClose={closeTab}><div className={pro.panelFields}><section aria-label="Lesson flow"><strong>Lesson flow · {edit.slides.reduce((sum,s)=>sum+studioMinutes(s),0)} min planned</strong><ol>{edit.slides.map((step,i)=><li key={i}><button type="button" disabled={busy} aria-current={i===index?'step':undefined} onClick={()=>setIndex(i)}>{step.title||'Untitled stage'} · {studioMinutes(step)||'—'} min</button></li>)}</ol><div className={styles.controls}><button type="button" disabled={exclusiveBusy||index===0} onClick={()=>move(-1)}>Move earlier</button><button type="button" disabled={exclusiveBusy||index===edit.slides.length-1} onClick={()=>move(1)}>Move later</button></div><label>Stage duration (minutes)<select value={studioMinutes(slide)} disabled={busy} onChange={e=>{const notes=setStudioMinutes(slide,Number(e.target.value));if(notes===null)setError('Shorten the private notes before adding a duration.');else patch({notes})}}><option value={0}>Not set</option>{Array.from({length:120},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label>{studioResource(slide)&&<small>Linked certified resource · checked before use.</small>}</section></div></StudioDialog>}
   {studioTab==='Notes'&&<StudioDialog title="Private presenter notes" onClose={closeTab}><div className={pro.panelFields}>
   <PrivateSlideFields key={edit.id+':private:'+index} slide={slide} disabled={busy} onChange={notes=>patch({notes})}/>
   </div></StudioDialog>}
   {studioDialog==='Theme'&&<StudioDialog title="Slide theme" onClose={()=>setStudioDialog(null)}><div className={pro.themeGrid}>{SLIDE_THEMES.map(theme=><button type="button" key={theme} aria-pressed={(slide.theme??'paper')===theme} disabled={busy} onClick={()=>{patch({theme});setStudioDialog(null)}}><span className={pro.themeSwatch} data-theme={theme}/>{themeNames[theme]}</button>)}</div></StudioDialog>}
   {studioDialog==='Canvas'&&<StudioDialog title="Canvas tools" onClose={()=>setStudioDialog(null)}><div className={pro.themeGrid}>{([['text','Text',Type],['draw','Drawing',Pen],['shapes','Shapes',Shapes],['instruments','Instruments',Ruler]] as const).map(([key,label,Icon])=><button type="button" key={key} onClick={()=>askTool(key)}><Icon size={23}/>{label}</button>)}<button type="button" onClick={()=>{setStudioDialog(null);setStudioTab('Resources')}}><ImageIcon size={23}/>Photo / PDF</button><button type="button" onClick={()=>{setStudioDialog(null);setStudioTab('Tools')}}><Play size={23}/>Demonstration</button></div></StudioDialog>}
   {studioDialog==='Options'&&<StudioDialog title="Presentation options" onClose={()=>setStudioDialog(null)}><div className={pro.menu}><label><input type="checkbox" checked={autoSave} disabled={exclusiveBusy} onChange={e=>setAutoSave(e.target.checked)}/> Auto-save</label><button type="button" disabled={exclusiveBusy||!edit.title.trim()} onClick={download}>Export slides (without private notes)</button><button type="button" disabled={exclusiveBusy||!edit.title.trim()||edit.slides.some(s=>isPhotoBody(s.body))} onClick={()=>{setStudioDialog(null);setPrintDeck(edit)}}>Print / Save PDF</button><button type="button" disabled={exclusiveBusy||!edit.title.trim()} onClick={downloadPowerPoint}>Export PowerPoint text</button><button type="button" disabled={exclusiveBusy} onClick={closeEditor}>My presentations</button></div></StudioDialog>}
   {activityOpen&&<AssessmentEditor initial={activity??{kind:'quiz',question:'',options:['','']}} disabled={busy} error={activityError} onApply={applyQuiz} onCancel={()=>setActivityOpen(false)}/>}
   {printDeck&&<SlidePrintPreview title={printDeck.title} slides={printDeck.slides} onClose={()=>setPrintDeck(null)}/>}
  </div>
 }

 return <div className={styles.teachingLibrary}>
  {onClose&&<header className={styles.studioHeader}><button type="button" aria-label="Back to Go Live" disabled={exclusiveBusy} onClick={()=>{if(mayReplace())onClose()}}>←</button><div><h1>{vibeStudio?'VibeStudio':'Live Studio'}</h1><small>{edit?.title||(vibeStudio?'Private teaching preparation':'Prepare a lesson')}</small></div></header>}
 {printDeck&&<SlidePrintPreview title={printDeck.title} slides={printDeck.slides} onClose={()=>setPrintDeck(null)}/>}
  {onClose&&!edit&&<nav className={styles.studioHomeNav} aria-label="Live Studio navigation">{(['Presentations','Resources','Tools','History'] as const).map(tab=><button type="button" key={tab} aria-pressed={libraryTab===tab} disabled={busy} onClick={()=>{setLibraryTab(tab);setError('')}}>{tab==='Tools'?'Teaching tools':tab}</button>)}</nav>}
  {onClose&&edit&&<button type="button" className={styles.studioBack} disabled={exclusiveBusy} onClick={()=>{if(mayReplace()){setEdit(null);markClean();setSaveProblem('');setLibraryTab('Presentations')}}}>← My presentations</button>}
  {onClose&&!edit&&libraryTab==='Presentations'&&<section className={styles.studioHome} aria-label="Presentations">
    <div className={styles.studioHomeHeading}><div><h2>My presentations</h2><small>Create or continue preparing a lesson.</small></div><button type="button" className={styles.primary} disabled={exclusiveBusy} onClick={()=>create()}>+ New presentation</button><button type="button" disabled={exclusiveBusy} onClick={()=>fileInput.current?.click()}>Import</button></div>
    <label className={styles.studioSearch}>Search presentations<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by title"/></label>
    <input ref={fileInput} type="file" accept=".json,application/json,.pdf,application/pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)loadFile(file)}}/>
    <div className={styles.studioCardGrid}>{items.filter(item=>item.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map(item=><article key={item.id} className={styles.studioMaterialCard}><button type="button" className={styles.studioMaterialOpen} disabled={exclusiveBusy} onClick={()=>open(item)}><span className={styles.studioMaterialArt} aria-hidden="true"><span>▤</span></span><strong>{item.title}</strong><small>{item.slideCount} {item.slideCount===1?'slide':'slides'} · {item.boardCount} {item.boardCount===1?'whiteboard':'whiteboards'}</small></button><details className={styles.studioCardMenu}><summary aria-label={'Actions for '+item.title}>⋯</summary><div><button type="button" disabled={exclusiveBusy} onClick={()=>open(item,true)}>{attachToPlan?'Attach to Lesson Plan':'Prepare for live'}</button><button type="button" disabled={exclusiveBusy} onClick={()=>open(item,false,true)}>Duplicate</button><button type="button" disabled={exclusiveBusy} onClick={()=>openHistory(item)}>Versions</button><button type="button" disabled={exclusiveBusy} onClick={()=>{if(!window.confirm('Delete this saved presentation? Shared lesson history remains.'))return;void run(async()=>{await command('materials_delete',null,null,{id:item.id,revision:item.revision});await refresh()})}}>Delete</button></div></details></article>)}</div>
    {!items.length?<p>No saved presentations yet.</p>:!items.some(item=>item.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))?<p>No matching presentations.</p>:null}
    <button type="button" className={styles.studioBack} disabled={exclusiveBusy} onClick={()=>void run(refresh)}>Refresh library</button>
  </section>}
  {onClose&&!edit&&libraryTab==='Resources'&&<section className={styles.studioHome}><h2>Teaching resources</h2><p>Choose a presentation to attach textbook pages, photos or PDFs.</p><button className={styles.primary} disabled={exclusiveBusy} onClick={()=>create(false,'Resources')}>+ New presentation</button>{items.map(item=><button key={item.id} disabled={exclusiveBusy} onClick={()=>open(item,false,false,'Resources')}>{item.title}</button>)}</section>}
  {onClose&&!edit&&libraryTab==='Tools'&&<section className={styles.studioHome}><h2>Teaching tools</h2><TeachingToolsLibrary/></section>}
  {onClose&&!edit&&libraryTab==='History'&&<section className={styles.studioHome}><h2>Presentation versions</h2>{items.length?items.map(item=><button key={item.id} disabled={exclusiveBusy} onClick={()=>openHistory(item)}>{item.title} · Version {item.revision}</button>):<p>No saved presentations yet.</p>}</section>}
  {!onClose&&<details className={styles.studioLibraryMenu} open={!edit||undefined}><summary>{edit?"My presentations":"Create or open a presentation"}</summary><div className={styles.controls}><button type="button" disabled={exclusiveBusy} onClick={()=>create()}>New presentation</button>{currentDeck&&<button type="button" disabled={exclusiveBusy} onClick={()=>create(true)}>Save current deck</button>}<button type="button" disabled={exclusiveBusy} onClick={()=>fileInput.current?.click()}>Import presentation</button><input ref={fileInput} type="file" accept=".json,application/json,.pdf,application/pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" hidden onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)loadFile(file)}}/><button type="button" disabled={exclusiveBusy} onClick={()=>void run(refresh)}>Refresh</button></div>
  <div className={styles.materialList}>{items.length===0?<p>No saved presentations</p>:items.map(item=><div key={item.id}><div><strong>{item.title}</strong><small>{item.slideCount} slides</small></div><button disabled={exclusiveBusy} onClick={()=>open(item)}>Edit</button>{onClose&&<button type="button" disabled={exclusiveBusy} onClick={()=>open(item,false,true)}>Duplicate</button>}{onClose&&<button type="button" disabled={exclusiveBusy} onClick={()=>openHistory(item)}>Versions</button>}<button disabled={exclusiveBusy} onClick={()=>open(item,true)}>Use</button><button disabled={exclusiveBusy} onClick={()=>{if(!window.confirm('Delete this saved presentation? Shared lesson history remains.'))return;void run(async()=>{await command('materials_delete',null,null,{id:item.id,revision:item.revision});if(alive.current&&edit?.id===item.id){setEdit(null);markClean()}await refresh()})}}>Delete</button></div>)}</div></details>}
  {error&&<p role="alert">{error}</p>}
  {edit&&slide&&<section className={styles.slideFields} aria-label="Prepare presentation">
   <div className={styles.studioStatus}><small role="status">{saving?"Saving…":dirty?"Draft · Unsaved changes":edit.revision>0?"Draft · All changes saved":"New presentation"}</small><button disabled={exclusiveBusy||!edit.title.trim()} onClick={()=>void save()}>Save presentation</button>{onClose&&<button type="button" disabled={busy||!edit.slides.some(s=>s.title.trim()||s.body.trim())} onClick={()=>setRehearsing(true)}>Preview</button>}</div>
   {saveProblem&&<div role="alert"><p>{saveProblem.includes('live_material_conflict')?'A newer version exists. Your draft is intact. Save a separate recovered copy or reopen the latest saved version.':saveProblem}</p><button type="button" disabled={exclusiveBusy} onClick={()=>void save()}>Retry save</button>{saveProblem.includes('live_material_conflict')&&<button type="button" disabled={exclusiveBusy} onClick={preserveCopy}>Recover as new copy</button>}</div>}
   <label>Presentation name<input value={edit.title} maxLength={120} disabled={busy} onChange={e=>{if(lock.current)return;const title=e.target.value;setEdit(m=>m?{...m,title}:m);markDirty()}}/></label>
   {onClose&&<nav className={styles.studioTabs} aria-label={vibeStudio?"Private studio tools":"Preparation sections"}>{(["Slides","Resources","Tools","Flow","Notes"] as const).map(tab=><button type="button" key={tab} aria-pressed={studioTab===tab} onClick={()=>setStudioTab(tab)}>{tab}</button>)}</nav>}
   {onClose&&<div className={styles.studioSection} hidden={studioTab!=="Resources"}><><button type="button" disabled={exclusiveBusy||edit.slides.length>=30} onClick={()=>setResourceOpen(true)}>Add approved resource page</button><label>Add private photo or PDF<input aria-label="Add private photo or PDF" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={exclusiveBusy||edit.slides.length>=30} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)attachFile(file)}}/><small>8 MB maximum · private until presented</small></label></></div>}
   {onClose&&studioTab==="Tools"&&<section className={styles.studioSection} aria-label="Prepare interactive tools"><small>Adjust a model and insert it into the selected slide. Other activities are available for private practice.</small><TeachingToolsLibrary onPrepare={prepareDemo} disabled={busy}/></section>}
   {onClose&&<div className={styles.studioSection} hidden={studioTab!=="Flow"}><section aria-label="Lesson flow"><strong>Lesson flow · {edit.slides.reduce((sum,s)=>sum+studioMinutes(s),0)} min planned</strong><ol>{edit.slides.map((step,i)=><li key={i}><button type="button" disabled={busy} aria-current={i===index?'step':undefined} onClick={()=>setIndex(i)}>{step.title||'Untitled stage'} · {studioMinutes(step)||'—'} min</button></li>)}</ol><div className={styles.controls}><button type="button" disabled={exclusiveBusy||index===0} onClick={()=>move(-1)}>Move earlier</button><button type="button" disabled={exclusiveBusy||index===edit.slides.length-1} onClick={()=>move(1)}>Move later</button></div><label>Stage duration (minutes)<select value={studioMinutes(slide)} disabled={busy} onChange={e=>{const notes=setStudioMinutes(slide,Number(e.target.value));if(notes===null)setError('Shorten the private notes before adding a duration.');else patch({notes})}}><option value={0}>Not set</option>{Array.from({length:120},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label>{studioResource(slide)&&<small>Linked certified resource · checked before use.</small>}</section></div>}
   <div className={styles.studioSection} data-studio-editor={!!onClose} data-slide-rail-collapsed={slideRailCollapsed} hidden={!!onClose&&studioTab!=="Slides"}>
   <div className={styles.slideToolbar} data-slide-navigation><button type="button" aria-expanded={!slideRailCollapsed} onClick={()=>setSlideRailCollapsed(value=>!value)}>{slideRailCollapsed?'Show slides':'Hide slides'}</button><button type="button" aria-label="Previous slide" disabled={busy||index===0} onClick={()=>setIndex(i=>i-1)}>‹</button><span>Slide {index+1} of {edit.slides.length}</span><button type="button" aria-label="Next slide" disabled={busy||index===edit.slides.length-1} onClick={()=>setIndex(i=>i+1)}>›</button><button disabled={busy||edit.slides.length>=30} onClick={()=>{setEdit(m=>m?{...m,slides:[...m.slides,blank()]}:m);setIndex(edit.slides.length);markDirty()}}>+ Slide</button><button disabled={busy||edit.slides.length<=1} onClick={()=>{setEdit(m=>m?{...m,slides:m.slides.filter((_,i)=>i!==index)}:m);setIndex(i=>Math.max(0,i-1));markDirty()}}>Delete slide</button></div>
   <div className={styles.studioCanvasArea}><EditableSlideCanvas key={edit.id+':'+index} slide={slide} number={index+1} total={edit.slides.length} titleLabel="Slide title" disabled={busy} floatingTools={vibeStudio} onChange={patch} preview={studioFile(slide)?<StudioFilePreview reference={studioFile(slide)!} title={slide.title}/>:undefined}/></div>
   <nav aria-label="Presentation thumbnails" hidden={slideRailCollapsed} className={styles.studioThumbRail}>{edit.slides.map((item,i)=><button type="button" key={i} disabled={busy} aria-pressed={i===index} aria-label={'Slide '+(i+1)+': '+item.title} style={{flex:'0 0 110px',border:i===index?'2px solid #087e72':'1px solid #92b5a8',padding:3,background:'#fff'}} draggable={!busy} onDragStart={e=>{dragSlide.current=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i))}} onDragEnd={()=>{dragSlide.current=null}} onDragOver={e=>{if(dragSlide.current!==null&&!busy){e.preventDefault();e.dataTransfer.dropEffect='move'}}} onDrop={e=>{e.preventDefault();const from=dragSlide.current;dragSlide.current=null;if(from===null||from===i||busy||from<0||from>=edit.slides.length)return;const reordered=[...edit.slides];const [moved]=reordered.splice(from,1);reordered.splice(i,0,moved);changeDeck(reordered,i)}} onClick={()=>setIndex(i)}><SlideCanvas slide={item} number={i+1} total={edit.slides.length} mini ownerPhotoPreview/></button>)}</nav>
   <div className={styles.studioTools}><button type="button" aria-pressed={tool==="Content"} onClick={()=>setTool(tool==="Content"?null:"Content")}>Text / objects / quiz</button>{onClose&&<button type="button" onClick={()=>setStudioTab("Resources")}>Photo / PDF</button>}<button type="button" aria-pressed={tool==="Theme"} onClick={()=>setTool(tool==="Theme"?null:"Theme")}>Theme</button></div>
   <details className={styles.studioLibraryMenu}><summary>Slide actions</summary><div className={styles.slideToolbar}><button type="button" disabled={busy||index===0} onClick={()=>move(-1)}>Move left</button><button type="button" disabled={busy||index===edit.slides.length-1} onClick={()=>move(1)}>Move right</button><button type="button" disabled={busy||edit.slides.length>=30} onClick={()=>changeDeck([...edit.slides.slice(0,index+1),{...slide},...edit.slides.slice(index+1)],index+1)}>Duplicate slide</button><button type="button" disabled={busy||buildTextRevealSlides(slide,31-edit.slides.length).length===0} onClick={()=>{const steps=buildTextRevealSlides(slide,31-edit.slides.length);if(steps.length&&window.confirm('Replace this slide with '+steps.length+' progressive teaching steps?'))changeDeck([...edit.slides.slice(0,index),...steps,...edit.slides.slice(index+1)],index)}}>Build reveal steps</button></div></details>
   <div className={styles.studioSection} hidden={!!onClose&&tool!=="Content"}>
   <label>Quick template<select value="" disabled={busy} onChange={e=>{const value=e.target.value;if(!value)return;if((slide.title||slide.body)&&!window.confirm('Replace slide text with this template?'))return;const templates:Record<string,Partial<LiveSlide>>={goal:{title:'Learning goal',body:'By the end of this lesson, you will be able to…'},example:{title:'Worked example',body:'Problem:\nStep 1:\nStep 2:\nAnswer:'},question:{title:'Try it',body:'Question:\nThink about your answer.'},summary:{title:'Remember',body:'Key idea:\nExample:'}};patch(templates[value]??{})}}><option value="">Choose a template</option><option value="goal">Learning goal</option><option value="example">Worked example</option><option value="question">Question</option><option value="summary">Summary</option></select></label>
   </div>
   <div className={styles.studioSection} hidden={!!onClose&&tool!=="Theme"}>
   <div className={styles.slideOptions}>
    <label>Diagram<select aria-label="Diagram" disabled={busy} value={slide.diagram??'none'} onChange={e=>patch({diagram:e.target.value as SlideDiagram})}>{SLIDE_DIAGRAMS.map(d=><option key={d} value={d}>{diagramLabel(d)}</option>)}</select></label>
    <label>Theme<select aria-label="Theme" disabled={busy} value={slide.theme??'paper'} onChange={e=>patch({theme:e.target.value as SlideTheme})}>{SLIDE_THEMES.map(t=><option key={t}>{t}</option>)}</select></label>
    <label>Layout<select aria-label="Layout" disabled={busy} value={slide.layout??'wide'} onChange={e=>patch({layout:e.target.value==='portrait'?'portrait':'wide'})}><option value="wide">Wide</option><option value="portrait">Portrait</option></select></label>
    <label>Text size<select aria-label="Text size" disabled={busy} value={slide.font??'normal'} onChange={e=>patch({font:e.target.value==='large'?'large':'normal'})}><option value="normal">Normal</option><option value="large">Large</option></select></label>
   </div>
   </div>
   </div>
   <div className={styles.studioSection} hidden={!!onClose&&studioTab!=="Notes"}>
   <PrivateSlideFields key={edit.id+':private:'+index} slide={slide} disabled={busy} onChange={notes=>patch({notes})}/>
   </div>
   <div className={styles.studioFooter}>{onClose&&<button type="button" disabled={exclusiveBusy||!edit.slides.some(s=>s.title.trim()||s.body.trim())} onClick={()=>setRehearsing(true)}>Rehearse</button>}<button className={styles.primary} disabled={exclusiveBusy||!edit.title.trim()} onClick={()=>void save(true)}>{attachToPlan?"Save & attach":onClose?"Prepare for Live":"Save & use"}</button></div>
   <details className={styles.studioLibraryMenu}><summary>Presentation options</summary><label className={styles.autoSaveLabel}><input type="checkbox" checked={autoSave} disabled={exclusiveBusy} onChange={e=>setAutoSave(e.target.checked)}/> Auto-save</label><div className={styles.controls}><button disabled={exclusiveBusy} onClick={()=>{if(mayReplace()){setEdit(null);markClean();setSaveProblem('')}}}>Close editor</button><button type="button" disabled={exclusiveBusy||!edit.title.trim()} onClick={download} >Export slides (without private notes)</button><button type="button" disabled={exclusiveBusy||!edit.title.trim()||edit.slides.some(s=>isPhotoBody(s.body))} onClick={()=>setPrintDeck(edit)}>Print / Save PDF</button><button type="button" disabled={exclusiveBusy||!edit.title.trim()} onClick={downloadPowerPoint}>Export PowerPoint text</button><small>{saving?'Saving…':dirty?'Changes not yet saved':edit.revision>0?'Saved privately · recover from My Presentations':'New presentation'}</small></div></details>
  </section>}
 </div>
}
