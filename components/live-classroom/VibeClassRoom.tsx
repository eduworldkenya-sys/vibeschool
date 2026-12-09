'use client'
import {useEffect,useRef,useState,type ReactNode,type Ref,type KeyboardEventHandler} from 'react'
import {Link2,Maximize,Minimize,Users,Hand,MessageSquare,MoreHorizontal,X,Wifi,WifiOff,PanelTop,Pencil,ChevronDown,ChevronUp,BarChart3,Minus,FolderOpen,NotebookPen,ListOrdered,Eye,GripVertical} from 'lucide-react'
import {StudioSessionWorkspace,type StudioSessionControls} from './CanonicalClassroom'
import ClassroomManager,{type ClassroomViber} from './ClassroomManager'
import type {LiveActivityPrompt,ViberEvidence} from '@/lib/live/learnerActivity'
import {ExecutiveDialog} from './ExecutiveDialog'
import styles from './VibeClassRoom.module.css'
import studioLayout from './CanonicalClassroom.module.css'
import nativeStyles from './NativeV3Workspace.module.css'
import pro from './VibeStudioPro.module.css'
import ClassroomIconButton from './ClassroomIconButton'
import {attachCanvasOverlay} from './CanvasOverlayController'
import panel from './VibersPanel.module.css'
import type {ViberVoicePanel} from './ViberVoicePanel'

type Waiting={studentId:string;name:string}
type Props={onBrowse?:()=>void;referenceHost?:{roomId:string;accountId?:string;username?:string|null;metrics?:NativeSessionMetrics|null;navigation:ReactNode;tools:ReactNode;questions:ReactNode};modelPanel?:(onClose:()=>void)=>ReactNode;slideSettings?:ReactNode;activityEditor?:ReactNode;editingLive:boolean;sessionTitle:string;workspace:'slides'|'board';presentationView:'draft'|'preview'|'program';programTitle:string;hasReturn:boolean;onReturnToSlide:()=>void;onProgram:()=>void;onPreparedActivity?:()=>void;preparedActivityLabel?:'quiz'|'poll';stageRef:Ref<HTMLElement>;status:'active'|'paused';online:boolean;busy:boolean;error:string;focusMode:boolean;participants:ClassroomViber[];activityActive:boolean;currentPrompt:LiveActivityPrompt|null;history:readonly LiveActivityPrompt[];loadEvidence:(studentId:string)=>Promise<ViberEvidence>;pendingQuestions:number;privateChat:(recipient:ClassroomViber,onClose:()=>void)=>ReactNode;waiting:Waiting[];waitingError:string;onAdmission:(id:string,admit:boolean)=>void;onAcknowledge:(id:string)=>void;onFullscreen:()=>void;onRetry:()=>void;onEnd:()=>Promise<boolean>;onResume:()=>void;getInviteLink:()=>string;audio:(onVoicePanel:(value:ViberVoicePanel|null)=>void)=>ReactNode;content:ReactNode;chat:(onClose:()=>void)=>ReactNode;hasSharedContent:boolean;resourcesOpen:boolean;onResources:()=>void;resourceOverlay?:ReactNode;notesPanel?:ReactNode;flowPanel?:ReactNode;previewPanel?:ReactNode;preferredWorkspace?:'slides'|'board';onOpenWorkspace:(workspace:'slides'|'board')=>void}

// Shared, session-neutral V3 classroom chrome. The session authority and
// content engines remain in LiveClassroom; this frame never grants abilities.
export type NativeSessionMetrics={teachingStartedAt:string|null;endedAt:string|null;sampledAt:string;elapsedSeconds:number|null;registeredParticipantCount:number}
export function NativeSessionMetricsDisplay({metrics,ended=false,online=true,part='both'}:{metrics?:NativeSessionMetrics|null;ended?:boolean;online?:boolean;part?:'both'|'clock'|'count'}){
  const [tick,setTick]=useState(0)
  const anchor=useRef<{sample:string;elapsed:number;received:number}|null>(null)
  const sample=metrics?.sampledAt,seconds=metrics?.elapsedSeconds
  useEffect(()=>{
    anchor.current=sample&&typeof seconds==='number'?{sample,elapsed:seconds,received:performance.now()}:null
    setTick(0)
    if(part==='count'||!anchor.current||ended||!online)return
    const id=window.setInterval(()=>{const a=anchor.current;if(a)setTick(Math.max(0,Math.floor((performance.now()-a.received)/1000)))},250)
    return()=>window.clearInterval(id)
  },[sample,seconds,ended,online,part])
  const elapsed=typeof seconds==='number'?seconds+(!ended&&online&&anchor.current?.sample===sample&&anchor.current?.elapsed===seconds?tick:0):null
  const time=elapsed===null?'—':String(Math.floor(elapsed/3600)).padStart(2,'0')+':'+String(Math.floor(elapsed/60)%60).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0')
  return <div className={nativeStyles.metrics} aria-label={part==='clock'?"Classroom clock":"Session metrics"} data-metrics-available={!!metrics}>{part!=='count'&&<span aria-label="Elapsed teaching time" title={elapsed===null?'Teaching start unavailable':online?'Elapsed since authoritative teaching start':'Last server sample'}>{time}</span>}{part!=='clock'&&<span aria-label="Registered Vibers" title="Registered participants, not connected devices"><Users size={14} aria-hidden="true"/>{metrics?.registeredParticipantCount??'—'} <span>registered</span></span>}</div>
}
type WorkspaceProps={stageRef:Ref<HTMLElement>;sessionTitle:string;status:'active'|'paused';online:boolean;error:string;onKeyDown:KeyboardEventHandler<HTMLElement>;toolbar?:ReactNode;navigation?:ReactNode;content:ReactNode;controls:ReactNode;headerActions?:ReactNode;participant?:boolean;className?:string;audio?:ReactNode;nativeRoomId?:string;nativeAccountId?:string;sessionMetrics?:NativeSessionMetrics|null;onBrowse?:()=>void;referenceHeader?:ReactNode;referenceTools?:ReactNode;referenceCommunication?:ReactNode;onDismissCommunication?:()=>void;accountName?:string|null;referenceHost?:boolean;studioControls?:StudioSessionControls;privateSettings?:{expanded:boolean;content:ReactNode};stageOverlays?:ReactNode}
export function VibeClassWorkspace({stageRef,sessionTitle,status,online,error,onKeyDown,toolbar,navigation,content,controls,headerActions,participant=false,className='',audio,nativeRoomId,nativeAccountId,sessionMetrics,onBrowse,referenceHeader,referenceTools,referenceCommunication,onDismissCommunication,accountName,referenceHost=false,studioControls,privateSettings,stageOverlays}:WorkspaceProps){
  const [mobileToolsExpanded,setMobileToolsExpanded]=useState(false)
  const [mobileToolGroup,setMobileToolGroup]=useState<'canvas'|'studio'|'presentation'|'annotation'>('canvas')
  const [opened]=useState(()=>Date.now())
  const [elapsed,setElapsed]=useState(0)
  useEffect(()=>{const update=()=>setElapsed(Math.max(0,Math.floor((Date.now()-opened)/1000)));update();const id=window.setInterval(update,1000);return()=>window.clearInterval(id)},[opened])
  const time=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0')
  // Native V3 gets the approved product/learner chrome, not the older
  // VibeStudio frame. The registered engine still supplies every control,
  // public presentation, private notes, chat, and the single LiveVoice mount.
  if(nativeRoomId&&((nativeAccountId&&participant)||referenceHost)){
    if(!studioControls)throw Error('Native Studio session controls are missing.')
    return <StudioSessionWorkspace
    kind="session" title={sessionTitle} statusLabel={status==='paused'?'PAUSED':'LIVE'}
    roomId={nativeRoomId} accountId={nativeAccountId} role={participant?'viber':'teacher'}
    stageRef={stageRef} onKeyDown={onKeyDown} className={nativeStyles.native+' p-classroom '+className}
    referenceLayout={!!referenceHeader} mobileToolsExpanded={mobileToolsExpanded} mobileToolGroup={mobileToolGroup} onDismissTools={()=>setMobileToolsExpanded(false)}
    connection={<span className={nativeStyles.connection} role="status" data-online={online&&!error}>{online&&!error?<Wifi size={15}/>:<WifiOff size={15}/>}<span>{!online?'Offline':error?'Reconnecting':'Connected'}</span></span>}
    metrics={<NativeSessionMetricsDisplay metrics={sessionMetrics} online={online&&!error} part={referenceHeader?'count':'both'}/>}
    clock={referenceHeader&&<NativeSessionMetricsDisplay metrics={sessionMetrics} online={online&&!error} part="clock"/>}
    modes={referenceHeader} avatar={referenceHeader&&<span className={nativeStyles.referenceAvatar} aria-label={accountName?`Signed in as ${accountName}`:participant?"Signed-in Viber":"Class host"} title={accountName??(participant?"Signed-in Viber":"Class host")}>{accountName?.replace(/^@/,'').slice(0,1).toUpperCase()||(participant?"V":"T")}</span>}
    browse={onBrowse&&<button type="button" className={nativeStyles.browse} onClick={onBrowse}>Browse VibeSchool</button>}
    headerActions={headerActions} navigation={navigation}
    toolControls={<>{referenceHeader&&<div className={nativeStyles.mobileToolsBar}><button type="button" className={nativeStyles.mobileToolsToggle} aria-expanded={mobileToolsExpanded} onClick={()=>{setMobileToolsExpanded(v=>!v);setMobileToolGroup('canvas')}}>{mobileToolsExpanded?'Collapse teaching tools':'Expand teaching tools'}</button>{mobileToolsExpanded&&referenceHost&&<select aria-label="Teaching tool group" value={mobileToolGroup} onChange={e=>setMobileToolGroup(e.target.value as typeof mobileToolGroup)}><option value="canvas">Canvas</option><option value="studio">Studio</option><option value="presentation">Presentation</option><option value="annotation">Annotation</option></select>}</div>}</>}
    tools={<>{toolbar}{referenceTools}</>}
    presentation={content} communication={referenceCommunication} onDismissCommunication={onDismissCommunication} communicationClassName={nativeStyles.referenceCommunication}
    audio={audio&&<div className={nativeStyles.audio}>{audio}</div>} controls={studioControls} privateSettings={privateSettings} stageOverlays={stageOverlays}/>
  }
  return <main ref={stageRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Live classroom" className={styles.room+' '+pro.connectedRoom+' '+className} data-vibestudio-connected="true" data-vibeclass-workspace="shared" data-v3-classroom-workspace={nativeRoomId?"true":undefined} data-v3-room-id={nativeRoomId} data-v3-session-role={nativeRoomId&&participant?"viber":undefined} data-online-viber={participant?true:undefined} onKeyDown={onKeyDown}>
    <header className={styles.header}><span className={pro.brand}><span className={pro.logo} aria-hidden="true"/>VibeStudio</span><span className={styles.brandDivider}/><span className={pro.liveSessionTitle} title={sessionTitle}>{sessionTitle}</span><span className={pro.liveMode}>VibeClass</span><span className={styles.spacer}/><span className={styles.live} data-paused={status==='paused'}>{status==='paused'?'PAUSED':'LIVE'}</span><span title="Time in this classroom view" aria-label="Time in this classroom view" className={styles.timer}>{time}</span><span className={styles.connection} role="status" data-online={online&&!error}>{online&&!error?<Wifi size={16}/>:<WifiOff size={16}/>}<span>{!online?'Offline':error?'Reconnecting':'Connected'}</span></span>{headerActions}</header>
    {toolbar}
    <section className={styles.canvas} aria-label="Teaching canvas" data-show-content={true} data-v3-canvas={nativeRoomId?"true":undefined}>
      {content}
    </section>
    {participant?<div className={styles.dockWrap} data-docked={true}><div className={styles.audio}>{audio}</div>{controls}</div>:controls}
  </main>
}

export default function VibeClassRoom({onBrowse,referenceHost,modelPanel,slideSettings,activityEditor,editingLive,sessionTitle,workspace,presentationView,programTitle,hasReturn,onReturnToSlide,onProgram,onPreparedActivity,preparedActivityLabel,stageRef,status,online,busy,error,focusMode,participants,activityActive,currentPrompt,history,loadEvidence,pendingQuestions,privateChat,waiting,waitingError,onAdmission,onAcknowledge,onFullscreen,onRetry,onEnd,onResume,getInviteLink,audio,content,chat,hasSharedContent,resourcesOpen,onResources,resourceOverlay,notesPanel,flowPanel,previewPanel,preferredWorkspace='slides',onOpenWorkspace}:Props){
  const [dialog,setDialog]=useState<'learners'|'invite'|'end'|'hands'|'chat'|'questions'|'more'|'notes'|'flow'|'preview'|'models'|null>(null)
  const [voicePanel,setVoicePanel]=useState<ViberVoicePanel|null>(null)
  const [viberView,setViberView]=useState<'roster'|'waiting'|'heatmap'>('roster')
  const [privateId,setPrivateId]=useState<string|null>(null)
  const privateViber=participants.find(p=>p.studentId===privateId)
  const [hideDock,setHideDock]=useState(false)
  const [inspectorOpen,setInspectorOpen]=useState(true)
  const dockRef=useRef<HTMLDivElement>(null)
  const popupRef=useRef<HTMLDivElement>(null)
  // Consume the Go Live mic intent once, scoped to the verified host and room.
  // Focus the incumbent muted control; never click or request media automatically.
  useEffect(()=>{
    if(!referenceHost?.accountId)return
    const key='vibe-v3:'+referenceHost.accountId+':host-audio:'+referenceHost.roomId
    try{
      const preference=sessionStorage.getItem(key)
      if(preference===null)return
      sessionStorage.removeItem(key)
      if(preference==='open')dockRef.current?.querySelector<HTMLButtonElement>('[aria-label="Classroom audio"] button[aria-label="Unmute microphone"]:not(:disabled)')?.focus({preventScroll:true})
    }catch{/* Storage is optional; microphone remains muted. */}
  },[referenceHost?.accountId,referenceHost?.roomId])
  const activeTrigger=useRef<HTMLButtonElement|null>(null)
  const [popupLeft,setPopupLeft]=useState(0)
  const closePopup=()=>{setPrivateId(null);setDialog(null);activeTrigger.current?.focus()}
  function toggle(next:'learners'|'invite'|'hands'|'chat'|'questions'|'more'|'notes'|'flow'|'preview'|'models',trigger?:HTMLButtonElement){
    if(trigger)activeTrigger.current=trigger
    if(dialog===next){closePopup();return}
    if(next==='invite'){setLink(getInviteLink());setFeedback('')}
    setPrivateId(null);setDialog(next)
  }
  useEffect(()=>{
    if(!dialog||dialog==='end'||dialog==='chat'||dialog==='questions'||dialog==='notes'||dialog==='flow'||dialog==='preview')return
    const desktop=window.matchMedia(referenceHost?'(min-width: 901px) and (min-height: 541px) and (pointer: fine)':'(min-width: 601px) and (pointer: fine)')
    const position=()=>{
      const dock=dockRef.current,popup=popupRef.current,trigger=activeTrigger.current
      if(!dock||!popup||desktop.matches)return
      const d=dock.getBoundingClientRect(),t=trigger?.getBoundingClientRect(),w=popup.offsetWidth
      const center=t?t.left+t.width/2:d.left+d.width/2
      setPopupLeft(Math.max(8,Math.min(window.innerWidth-w-8,center-w/2))-d.left)
    }
    position()
    window.addEventListener('resize',position)
    const observer=new ResizeObserver(position)
    if(dockRef.current)observer.observe(dockRef.current)
    if(popupRef.current)observer.observe(popupRef.current)
    desktop.addEventListener('change',position)
    return()=>{window.removeEventListener('resize',position);desktop.removeEventListener('change',position);observer.disconnect()}
  },[dialog,!!referenceHost])
  // All compact compatibility popups share one measured overlay boundary.
  // The popup remains independently scrollable; no canvas geometry changes.
  useEffect(()=>{
    if(!referenceHost||!dialog||dialog==='end')return
    const popup=popupRef.current,dock=dockRef.current,room=popup?.closest('main')
    if(!popup||!dock||!room)return
    const compact=window.matchMedia('(max-width: 900px), (max-height: 540px)')
    const size=()=>{
      if(!compact.matches){popup.style.removeProperty('--studio-popup-available');return}
      const top=Math.max(0,room.getBoundingClientRect().top)
      const bottom=Math.min(dock.getBoundingClientRect().top,window.visualViewport?.height??window.innerHeight)
      popup.style.setProperty('--studio-popup-available',Math.max(0,Math.floor(bottom-top-14))+'px')
    }
    const observer=new ResizeObserver(size);observer.observe(dock);observer.observe(room)
    size();window.addEventListener('resize',size);window.visualViewport?.addEventListener('resize',size);compact.addEventListener('change',size)
    return()=>{observer.disconnect();window.removeEventListener('resize',size);window.visualViewport?.removeEventListener('resize',size);compact.removeEventListener('change',size);popup.style.removeProperty('--studio-popup-available')}
  },[dialog,!!referenceHost])
  useEffect(()=>{
    if(!dialog||dialog==='end'||dialog==='chat'||dialog==='questions'||dialog==='notes'||dialog==='flow'||dialog==='preview')return
    const outside=(event:PointerEvent)=>{
      if(event.target instanceof Node&&!dockRef.current?.contains(event.target)){setPrivateId(null);setDialog(null)}
    }
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[dialog])
  useEffect(()=>{
    if(!dialog||dialog==='end')return
    const popup=popupRef.current,room=popup?.closest('main')
    const handle=popup?.querySelector<HTMLElement>('[data-chat-drag-handle], [data-studio-drag-handle]')
    if(!popup||!room||!handle)return
    const media=window.matchMedia(referenceHost?'(min-width: 901px) and (min-height: 541px) and (pointer: fine)':'(min-width: 601px) and (pointer: fine)')
    let controller:ReturnType<typeof attachCanvasOverlay>|null=null
    const configure=()=>{
      controller?.dispose();controller=null
      if(media.matches){
        const rect=popup.getBoundingClientRect(),trigger=activeTrigger.current?.getBoundingClientRect()
        const anchored=dialog!=='chat'&&dialog!=='notes'&&dialog!=='flow'&&dialog!=='preview'
        const left=anchored&&trigger?Math.max(8,Math.min(window.innerWidth-rect.width-8,trigger.left+trigger.width/2-rect.width/2)):rect.left
        popup.style.left=left+'px';popup.style.top=rect.top+'px';popup.style.right='auto';popup.style.bottom='auto'
        controller=attachCanvasOverlay(room,popup,handle)
      }else{popup.style.top='';popup.style.right='';popup.style.bottom='';if(dialog==='chat'||dialog==='notes'||dialog==='flow'||dialog==='preview')popup.style.left=''}
    }
    configure();media.addEventListener('change',configure)
    return()=>{controller?.dispose();media.removeEventListener('change',configure)}
  },[dialog,!!referenceHost])
  const [link,setLink]=useState('')
  const [feedback,setFeedback]=useState('')
  async function invite(){
    const url=getInviteLink();setLink(url);setFeedback('')
    try{await navigator.clipboard.writeText(url);setFeedback('Invite link copied.')}
    catch{setFeedback('Copy the link from the field above.');setDialog('invite')}
  }
  const referenceCommunication=referenceHost&&['chat','questions','notes'].includes(dialog??'')?<><div className={nativeStyles.hostTabs} role="tablist" aria-label="Classroom communication tabs">
      <button type="button" role="tab" aria-selected={dialog==='chat'} onClick={()=>setDialog('chat')}>Chat</button>
      <button type="button" role="tab" aria-selected={dialog==='questions'} onClick={()=>setDialog('questions')}>Questions</button>
      {notesPanel&&<button type="button" role="tab" aria-selected={dialog==='notes'} onClick={()=>setDialog('notes')}>Notes</button>}
      <button type="button" aria-label="Collapse communication panel" onClick={closePopup}><X size={17}/></button>
    </div><div className={nativeStyles.hostCommunicationBody}>{dialog==='chat'?chat(closePopup):dialog==='questions'?referenceHost.questions:notesPanel}</div></>:undefined
  const deliverySettings=<><div className={pro.panelHead}><strong>Teaching</strong><button type="button" aria-label={inspectorOpen?'Collapse delivery settings':'Expand delivery settings'} onClick={()=>setInspectorOpen(v=>!v)}><ChevronDown size={17}/></button></div>{inspectorOpen&&<><div className={pro.liveNow}><small>Now showing</small><strong>{programTitle}</strong><span>{editingLive?'Changes to the current slide are shared after sync.':'Edits here are private until shared.'}</span></div>{hasSharedContent&&<button type="button" onClick={onProgram}><Eye size={17}/>View shared program</button>}{hasReturn&&<button type="button" onClick={onReturnToSlide}><PanelTop size={17}/>Resume last shared slide</button>}{previewPanel&&<button type="button" onClick={e=>toggle('preview',e.currentTarget)}><Eye size={17}/>Viber view</button>}{notesPanel&&<button type="button" onClick={e=>toggle('notes',e.currentTarget)}><NotebookPen size={17}/>Presenter notes</button>}{flowPanel&&<button type="button" onClick={e=>toggle('flow',e.currentTarget)}><ListOrdered size={17}/>Session flow</button>}{onPreparedActivity&&<button type="button" disabled={busy||!online||status!=='active'} onClick={onPreparedActivity}>Start {preparedActivityLabel}</button>}{slideSettings}</>}</>
  const teachingControls=<div role="group" aria-label="Teaching tools" className={referenceHost?studioLayout.studioToolGroup:styles.teachingTools}>{/* Existing teaching callbacks; no new authority. */}
          <ClassroomIconButton type="button" label="Open slides workspace" onClick={()=>{onOpenWorkspace('slides');setPrivateId(null);setDialog(null)}}><PanelTop size={20} aria-hidden="true"/></ClassroomIconButton>
          <ClassroomIconButton type="button" label="Open whiteboard workspace" onClick={()=>{onOpenWorkspace('board');setPrivateId(null);setDialog(null)}}><Pencil size={20} aria-hidden="true"/></ClassroomIconButton>
          <ClassroomIconButton type="button" label="Resources" aria-expanded={resourcesOpen} onClick={()=>{if(dialog&&dialog!=='end')closePopup();onResources()}}><FolderOpen size={20} aria-hidden="true"/></ClassroomIconButton>
          {notesPanel&&<ClassroomIconButton type="button" label="Private notes" aria-expanded={dialog==='notes'} onClick={e=>toggle('notes',e.currentTarget)}><NotebookPen size={20} aria-hidden="true"/></ClassroomIconButton>}
          {flowPanel&&<ClassroomIconButton type="button" label="Lesson flow" aria-expanded={dialog==='flow'} onClick={e=>{toggle('flow',e.currentTarget)}}><ListOrdered size={20} aria-hidden="true"/></ClassroomIconButton>}
</div>
  const communicationControls=<div role="group" aria-label="Classroom communication" className={referenceHost?studioLayout.studioToolGroup:styles.sessionTools}>
        <div className={styles.audio}>{audio(setVoicePanel)}</div>
        <ClassroomIconButton type="button" label={`Vibers (${participants.length})`} aria-expanded={dialog==='learners'} onClick={e=>toggle('learners',e.currentTarget)}><Users size={20} aria-hidden="true"/><span aria-hidden="true">{participants.length}</span>{waiting.length>0&&<span className={styles.notice} aria-label="Waiting Vibers"/>}</ClassroomIconButton>
        <ClassroomIconButton type="button" className={styles.invite} label={'Invite'} aria-expanded={dialog==='invite'} onClick={e=>toggle('invite',e.currentTarget)}><Link2 size={20} aria-hidden="true"/></ClassroomIconButton>
        <ClassroomIconButton type="button" label={'Chat'} aria-expanded={dialog==='chat'} onClick={e=>toggle('chat',e.currentTarget)}><MessageSquare size={20} aria-hidden="true"/></ClassroomIconButton>{referenceHost&&<ClassroomIconButton type="button" label="Questions" aria-expanded={dialog==='questions'} onClick={e=>toggle('questions',e.currentTarget)}><MessageSquare size={20}/></ClassroomIconButton>}
        <ClassroomIconButton type="button" label={participants.some(p=>p.needsHelp)?`Hands (${participants.filter(p=>p.needsHelp).length})`:'Hands'} aria-expanded={dialog==='hands'} onClick={e=>toggle('hands',e.currentTarget)}><Hand size={20} aria-hidden="true"/>{participants.some(p=>p.needsHelp)&&<span aria-hidden="true">{participants.filter(p=>p.needsHelp).length}</span>}</ClassroomIconButton>
        <ClassroomIconButton type="button" label={'More'} aria-expanded={dialog==='more'} onClick={e=>toggle('more',e.currentTarget)}><MoreHorizontal size={20} aria-hidden="true"/></ClassroomIconButton>
</div>
  const deliveryControls=<div role="group" aria-label="Session controls" className={referenceHost?studioLayout.studioToolGroup:styles.deliveryTools}>
        {status==='paused'&&<button type="button" disabled={busy||!online} onClick={onResume}>Resume</button>}
        <ClassroomIconButton type="button" label={focusMode?'Exit full screen':'Full screen'} aria-pressed={focusMode} onClick={onFullscreen}>{focusMode?<Minimize size={20} aria-hidden="true"/>:<Maximize size={20} aria-hidden="true"/>}</ClassroomIconButton>
        <ClassroomIconButton type="button" label="Hide controls" disabled={status==='paused'} onClick={()=>{setDialog(null);setHideDock(true)}}><ChevronDown size={20} aria-hidden="true"/></ClassroomIconButton>
        <button type="button" className={styles.end} disabled={busy} onClick={()=>setDialog('end')}>End class</button>
</div>
  const revealControls=<>{hideDock&&<button className={styles.retrieve} type="button" onClick={()=>setHideDock(false)}><ChevronUp size={18}/> Show controls</button>}</>
  const classroomPopups=<>{dialog&&dialog!=='end'&&!(referenceHost&&['chat','questions','notes'].includes(dialog))&&<div key={dialog} ref={popupRef} className={styles.popup+(dialog==='learners'?' '+panel.popup:'')} data-panel={dialog} style={dialog==='notes'||dialog==='flow'||dialog==='preview'?undefined:{left:popupLeft}} role="region" aria-label={dialog==='chat'?'Class chat':dialog==='models'?'Interactive models':dialog}>
        {dialog==='chat'?chat(closePopup):<><div className={styles.popupHead}><ClassroomIconButton type="button" className={styles.dragHandle} label="Move panel with pointer or arrow keys" data-studio-drag-handle><GripVertical size={18}/></ClassroomIconButton><strong className={dialog==='learners'?panel.heading:undefined}>{dialog==='learners'?<><span className={panel.headingIcon}><Users size={19}/></span><span className={panel.headingText}>Vibers<small>{online&&!error?participants.filter(p=>p.connection==='recent').length+' recently synced':'Connection unknown'}{waiting.length?' · '+waiting.length+' waiting':''}</small></span></>:dialog==='hands'?'Raised hands':dialog==='invite'?'Invite Vibers':dialog==='notes'?'Private notes':dialog==='flow'?'Lesson flow':dialog==='preview'?'Viber preview':dialog==='models'?'Interactive models':'More tools'}</strong>{dialog==='learners'&&<div className={panel.headerActions}><ClassroomIconButton type="button" label="Open heatmap" onClick={()=>{setPrivateId(null);setViberView('heatmap')}}><BarChart3 size={18}/></ClassroomIconButton><ClassroomIconButton type="button" label="Minimize Vibers" onClick={closePopup}><Minus size={18}/></ClassroomIconButton></div>}<button type="button" aria-label="Close popup" onClick={closePopup}><X size={18}/></button></div>
        {dialog==='learners'&&<>{privateViber?privateChat(privateViber,()=>setPrivateId(null)):<>
          <ClassroomManager compact={{view:viberView,onView:setViberView,waiting,waitingError,onAdmission,onInvite:()=>toggle('invite'),voice:voicePanel}} participants={participants} activityActive={activityActive} currentPrompt={currentPrompt} history={history} loadEvidence={loadEvidence} waitingCount={waiting.length} pendingQuestions={pendingQuestions} busy={busy} stale={!online||!!error} onMessage={p=>setPrivateId(p.studentId)} onAcknowledge={onAcknowledge}/>

        </>}</>}
        {dialog==='hands'&&<>{!online&&<p role="status">Last available roster. Reconnect for updates.</p>}{participants.some(p=>p.needsHelp)?<ul className={styles.roster}>{participants.filter(p=>p.needsHelp).map(p=><li key={p.studentId}><span>{p.name}</span><button type="button" disabled={busy||!online} onClick={()=>onAcknowledge(p.studentId)}><Hand size={16}/> Acknowledge hand</button></li>)}</ul>:<p>No raised hands.</p>}</>}
        {dialog==='invite'&&<><p>Share with eligible Vibers. Existing access permissions apply.</p><label>Lesson link<input readOnly value={link} onFocus={e=>e.target.select()}/></label><button type="button" onClick={()=>void invite()}>Copy link</button><a href={'https://wa.me/?text='+encodeURIComponent(link)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a><small role="status">{feedback}</small></>}
        {dialog==='notes'&&notesPanel}
        {dialog==='flow'&&flowPanel}
        {dialog==='preview'&&previewPanel}
        {dialog==='models'&&modelPanel?.(closePopup)}
        {dialog==='more'&&<>{modelPanel&&<button type="button" onClick={()=>toggle('models')}><BarChart3 size={18}/> Interactive models</button>}{previewPanel&&<button type="button" onClick={()=>toggle('preview')}><Eye size={18}/> Viber preview</button>}{presentationView==='draft'&&slideSettings&&<div className={pro.mobileSlideSettings}>{slideSettings}</div>}{onPreparedActivity&&<button type="button" disabled={busy||!online||status!=='active'} onClick={()=>{closePopup();onPreparedActivity()}}>Start {preparedActivityLabel}</button>}{preferredWorkspace==='board'?<><button type="button" onClick={()=>{onOpenWorkspace('board');closePopup()}}><Pencil size={18}/> Whiteboard</button><button type="button" onClick={()=>{onOpenWorkspace('slides');closePopup()}}><PanelTop size={18}/> Slides</button></>:<><button type="button" onClick={()=>{onOpenWorkspace('slides');closePopup()}}><PanelTop size={18}/> Slides</button><button type="button" onClick={()=>{onOpenWorkspace('board');closePopup()}}><Pencil size={18}/> Whiteboard</button></>}</>}
        </>}
      </div>}</>
  const endConfirmation=<>{dialog==='end'&&<ExecutiveDialog title="End class?" onClose={()=>{if(!busy)setDialog(null)}}><p>This ends the current live session for all participants.</p>{!online&&<p role="status">Reconnect before ending class.</p>}{error&&<p role="alert">{error}</p>}<div className={styles.confirm}><button type="button" disabled={busy} onClick={()=>setDialog(null)}>Keep teaching</button><button type="button" className={styles.end} disabled={busy||!online} onClick={()=>void onEnd().then(ended=>{if(ended)setDialog(null)})}>End class</button></div></ExecutiveDialog>}</>
  return <VibeClassWorkspace privateSettings={referenceHost&&presentationView==='draft'&&!focusMode?{expanded:inspectorOpen,content:deliverySettings}:undefined} stageOverlays={referenceHost?<>{resourceOverlay}{activityEditor}</>:undefined} studioControls={referenceHost?{teaching:teachingControls,communication:communicationControls,delivery:deliveryControls,hidden:hideDock,reveal:revealControls,overlays:<>{classroomPopups}{endConfirmation}</>,anchorRef:dockRef}:undefined} stageRef={stageRef} sessionTitle={sessionTitle} status={status} online={online} error={error}
    onBrowse={onBrowse} referenceHost={!!referenceHost} nativeRoomId={referenceHost?.roomId} nativeAccountId={referenceHost?.accountId} accountName={referenceHost?.username} sessionMetrics={referenceHost?.metrics}
    className={referenceHost?styles.room+' '+pro.connectedRoom:''}
    referenceHeader={referenceHost?<div className={nativeStyles.hostMode} role="group" aria-label="Host presentation mode"><button type="button" aria-pressed={presentationView==='program'} onClick={onProgram}>Live program</button><button type="button" aria-pressed={presentationView==='draft'} onClick={()=>onOpenWorkspace(workspace)}>Prepare privately</button>{previewPanel&&<button type="button" onClick={()=>toggle('preview')}>Viber preview</button>}</div>:undefined}
    referenceTools={referenceHost?.tools} navigation={referenceHost?.navigation} referenceCommunication={referenceCommunication} onDismissCommunication={closePopup} onKeyDown={e=>{
    if((e.target as HTMLElement).closest('dialog'))return
    if(e.key==='Escape'){if(dialog&&dialog!=='end'){e.stopPropagation();closePopup();return}if(hideDock){setHideDock(false);return}if(focusMode)onFullscreen()}
    if(e.key==='Tab'){const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),select:not(:disabled),[tabindex="0"]')).filter(el=>el.offsetParent!==null);const first=controls[0],last=controls.at(-1);if(first&&last){if(e.shiftKey&&(document.activeElement===first||document.activeElement===e.currentTarget)){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}
  }} toolbar={<>
    {error&&<div className={styles.alert} role="alert">{error} <button type="button" onClick={onRetry}>Retry</button></div>}
    {!focusMode&&<div className={referenceHost?pro.tabs:pro.connectedTabs} role="group" aria-label="Studio workspace tabs"><button type="button" aria-label="Studio slides" aria-pressed={presentationView==='draft'&&workspace==='slides'} onClick={()=>{onOpenWorkspace('slides');closePopup()}}><PanelTop size={17}/>Slides</button><button type="button" aria-label="Studio whiteboard" aria-pressed={presentationView==='draft'&&workspace==='board'} onClick={()=>{onOpenWorkspace('board');closePopup()}}><Pencil size={17}/>Whiteboard</button><button type="button" aria-label="Studio resources" onClick={()=>{closePopup();onResources()}}><FolderOpen size={17}/>Resources</button>{flowPanel&&<button type="button" aria-label="Studio flow" onClick={e=>toggle('flow',e.currentTarget)}><ListOrdered size={17}/>Flow</button>}{notesPanel&&<button type="button" aria-label="Studio notes" onClick={e=>toggle('notes',e.currentTarget)}><NotebookPen size={17}/>Notes</button>}</div>}
</>} content={<>
      {referenceHost?content:<><div className={styles.contentLayer+' '+pro.connectedContent} data-inspector={inspectorOpen&&presentationView==='draft'&&!focusMode}>{content}{presentationView==='draft'&&!focusMode&&<aside className={pro.liveInspector} aria-label="Studio delivery settings">{deliverySettings}</aside>}</div>{resourceOverlay}{activityEditor}</>}

</>} controls={<>
    {!referenceHost&&<><div ref={dockRef} className={styles.dockWrap} data-docked={true}>
      <footer className={styles.footer} aria-label="Live classroom controls" hidden={hideDock}>
       {teachingControls}{communicationControls}{deliveryControls}
      </footer>{revealControls}{classroomPopups}
    </div>{endConfirmation}</>}

</>}/>
}
