'use client'

import {useEffect,useState,type ReactNode} from 'react'
import {Hand, MessageSquare, Shuffle, Users, CheckCircle2, UserRound, XCircle} from 'lucide-react'
import {liveResponseOutcome,liveResponseLabel,type LiveActivityPrompt,type ViberEvidence} from '@/lib/live/learnerActivity'
import styles from './LiveClassroom.module.css'
import panel from './VibersPanel.module.css'
import ClassroomIconButton from './ClassroomIconButton'
import {Search,Filter,Mic,MicOff,Clock,ClipboardList,Calendar,Info,RotateCcw,Check,X,Link2} from 'lucide-react'
import type {ViberVoicePanel} from './ViberVoicePanel'

export type ClassroomViber={studentId:string;name:string;needsHelp:boolean;answer:string|null;unreadDm?:number;joinedAt?:string;lastSeenAt?:string|null;observedAttendanceSeconds?:number|null;connection?:'recent'|'interrupted'|'unknown'|'ended'}
type Compact={view:'roster'|'waiting'|'heatmap';onView:(view:'roster'|'waiting'|'heatmap')=>void;waiting:{studentId:string;name:string}[];waitingError:string;onAdmission:(id:string,admit:boolean)=>void;onInvite:()=>void;voice:ViberVoicePanel|null}
type Props={compact?:Compact;participants:ClassroomViber[];waitingCount:number;pendingQuestions:number;busy:boolean;stale:boolean;activityActive:boolean;currentPrompt:LiveActivityPrompt|null;history:readonly LiveActivityPrompt[];loadEvidence:(studentId:string)=>Promise<ViberEvidence>;readOnly?:boolean;onMessage:(learner:ClassroomViber)=>void;onAcknowledge:(id:string)=>void}
const workbookLabels={submitted:'Written work submitted',returned:'Correction requested',accepted:'Reviewed by teacher'}

export default function ClassroomManager({participants,waitingCount,pendingQuestions,busy,stale,activityActive,currentPrompt,history,loadEvidence,readOnly=false,onMessage,onAcknowledge,compact}:Props){
 const [legacyView,setLegacyView]=useState<'roster'|'heatmap'>('roster')
 const view=compact?.view??legacyView
 const setView=(v:'roster'|'heatmap')=>compact?compact.onView(v):setLegacyView(v)
 const [query,setQuery]=useState('')
 const [showFilters,setShowFilters]=useState(false)
 const [mode,setMode]=useState<'connection'|'response'|'assessment'>('connection')
 const [filter,setFilter]=useState<'all'|'help'|'answered'>('all')
 const [selectedId,setSelectedId]=useState<string|null>(null)
 useEffect(()=>{if(compact)setSelectedId(null)},[view])
 const [picked,setPicked]=useState<string[]>([])
 const [record,setRecord]=useState<ViberEvidence|null>(null)
 const [recordStatus,setRecordStatus]=useState<'idle'|'loading'|'error'|'ready'>('idle')
 const [revision,setRevision]=useState(0)
 const selected=participants.find(p=>p.studentId===selectedId)
 const selectedViberId=selected?.studentId
 const selectedAnswer=selected?.answer
 const promptId=currentPrompt?.id
 const revealed=currentPrompt?.revealed
 useEffect(()=>{
   if(!selectedViberId||stale){setRecord(null);setRecordStatus('idle');return}
   let active=true
   setRecord(null);setRecordStatus('loading')
   void loadEvidence(selectedViberId).then(value=>{if(active){setRecord(value);setRecordStatus('ready')}}).catch(()=>{if(active){setRecord(null);setRecordStatus('error')}})
   return()=>{active=false}
 },[selectedViberId,selectedAnswer,promptId,revealed,stale,loadEvidence,revision])
 useEffect(()=>{if(selectedId&&!selectedViberId)setSelectedId(null)},[selectedId,selectedViberId])
 const raised=participants.filter(p=>p.needsHelp).length
 const answered=activityActive?participants.filter(p=>p.answer!==null).length:null
 const outcomes=participants.map(p=>liveResponseOutcome(currentPrompt,p.answer))
 const correct=outcomes.filter(x=>x==='correct').length
 const incorrect=outcomes.filter(x=>x==='incorrect').length
 const effectiveFilter=!activityActive&&filter==='answered'?'all':filter
 const visible=participants.filter(p=>(effectiveFilter==='all'||(effectiveFilter==='help'?p.needsHelp:p.answer!==null))&&(!compact||p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())))
 function pick(){
   const remaining=participants.filter(p=>!picked.includes(p.studentId))
   if(!remaining.length)return
   const viber=remaining[Math.floor(Math.random()*remaining.length)]
   setFilter('all');setQuery('');setSelectedId(viber.studentId);setPicked(old=>[...old,viber.studentId])
 }
 function response(p:ClassroomViber){return !activityActive?'No current activity':p.answer!==null?'Submitted':'No recorded response'}
 function connection(p:ClassroomViber){return stale?'Connection unknown — stale':p.connection==='ended'?'Class ended':p.connection==='recent'?'Recently synced':p.connection==='interrupted'?'Sync interrupted':'Connection unknown'}
 function status(p:ClassroomViber){return mode==='response'?response(p):mode==='assessment'?liveResponseLabel[liveResponseOutcome(currentPrompt,p.answer)]:connection(p)}
 function tileState(p:ClassroomViber){
   if(view!=='heatmap')return 'joined'
   if(mode==='connection')return !stale&&p.connection==='recent'?'recent':!stale&&p.connection==='interrupted'?'interrupted':'joined'
   const state=liveResponseOutcome(currentPrompt,p.answer)
   if(mode==='assessment'&&(state==='correct'||state==='incorrect'))return state
   return activityActive&&p.answer!==null?'answered':'joined'
 }
 const historyRecord=selectedViberId&&!stale&&record?.studentId===selectedViberId?record:null
 const seconds=selected?.observedAttendanceSeconds
 const observedSeconds=!stale&&typeof seconds==='number'&&Number.isSafeInteger(seconds)&&seconds>=0?seconds:null
 return <section className={compact?panel.manager:styles.manager} aria-label="Vibers" data-vibers-compact={!!compact}>
   {stale&&<p role="status">Last available roster. Updates may be delayed.</p>}
   {selected?<div className={styles.managerDetail+(compact?' '+panel.scroll:'')} aria-label="Selected Viber">
     <div className={styles.managerHead}><strong>{selected.name}</strong><button type="button" onClick={()=>setSelectedId(null)}>Back to Vibers</button></div>
     <dl><dt>Participation</dt><dd>Joined session roster</dd><dt>First joined</dt><dd>{selected.joinedAt&&Number.isFinite(Date.parse(selected.joinedAt))?<time dateTime={selected.joinedAt}>{new Date(selected.joinedAt).toLocaleString()}</time>:'Unavailable'}</dd><dt>Connection</dt><dd>{connection(selected)}</dd><dt>Last observed</dt><dd>{!stale&&selected.lastSeenAt&&Number.isFinite(Date.parse(selected.lastSeenAt))?new Date(selected.lastSeenAt).toLocaleString():'Unavailable'}</dd><dt>Observed attendance</dt><dd data-observed-seconds={observedSeconds??undefined}>{observedSeconds===null?'Insufficient observations':Math.floor(observedSeconds/60)+' min '+observedSeconds%60+' sec'}</dd><dt>Hand request</dt><dd>{selected.needsHelp?'Raised':'No current request'}</dd><dt>Current activity</dt><dd>{response(selected)}</dd><dt>Current assessment</dt><dd>{liveResponseLabel[liveResponseOutcome(currentPrompt,selected.answer)]}</dd></dl>
     {activityActive&&selected.answer!==null&&<p>{selected.answer}</p>}
     {!readOnly&&<><button type="button" disabled={busy||stale} onClick={()=>onMessage(selected)}><MessageSquare size={16}/> Message privately</button>
     {selected.needsHelp&&<button type="button" disabled={busy||stale} onClick={()=>onAcknowledge(selected.studentId)}><Hand size={16}/> Acknowledge hand</button>}</>}
     {historyRecord?.presenceIntervals&&historyRecord.presenceIntervals.length>0&&<section aria-label="Attendance observations"><h3>Observed attendance intervals</h3><small>Recorded interval snapshot (refresh to update). Duration above updates with the classroom. Gaps are excluded; sync is not proof of attention.</small><ul className={styles.viberActivityHistory}>{historyRecord.presenceIntervals.map(i=><li key={i.from}><time dateTime={i.from}>{new Date(i.from).toLocaleTimeString()} – {new Date(i.to).toLocaleTimeString()}</time></li>)}</ul></section>}
     <div className={styles.managerHead}><h3>Activity history</h3><button type="button" disabled={stale||recordStatus==='loading'} onClick={()=>setRevision(v=>v+1)}>Refresh</button></div>
     {stale?<p>Reconnect to view private activity history.</p>:recordStatus==='loading'?<p role="status">Loading recorded activities…</p>:recordStatus==='error'?<p role="status">Activity history unavailable. Retry when connected.</p>:historyRecord?<>{historyRecord.activities.length===0?<p>No recorded activities for this Viber.</p>:<ul className={styles.viberActivityHistory}>{historyRecord.activities.map(entry=>{
       const item=history.find(q=>q.id===entry.promptId)
       const state=item?liveResponseOutcome(item,entry.answer):'submitted'
       return <li key={entry.promptId}><strong>{item?.body.split('\n')[0].slice(0,120)||'Recorded activity'}</strong>{entry.answer!==null&&<small data-outcome={state}>{liveResponseLabel[state]}</small>}{entry.workbookStatus&&<small>{workbookLabels[entry.workbookStatus]}</small>}{entry.submittedAt&&<time dateTime={entry.submittedAt}>{new Date(entry.submittedAt).toLocaleString()}</time>}</li>
     })}</ul>}</>:null}
   </div>:compact?<><div className={panel.tabs} role="group" aria-label="Viber views">
     {(['roster','waiting','heatmap'] as const).map(v=><button key={v} type="button" aria-pressed={view===v} onClick={()=>{compact.onView(v);setQuery('');setFilter('all')}}>{v==='roster'?'Vibers':v==='waiting'?<>Waiting{waitingCount>0&&<span className={panel.count}>{waitingCount}</span>}</>:'Heatmap'}</button>)}
   </div>
   {view==='waiting'?<div className={panel.scroll} aria-label="Waiting room">
     {compact.waitingError&&<p role="alert">{compact.waitingError}</p>}
     {!compact.waiting.length?<div className={panel.empty}><Clock size={28}/><strong>No pending requests.</strong></div>:compact.waiting.map(p=><div className={panel.waitRow} key={p.studentId}><span className={panel.avatar}>{initials(p.name)}</span><div className={panel.person}><strong>{p.name}</strong><small>Wants to join the class</small></div><div className={panel.admission}><button type="button" disabled={busy||stale} onClick={()=>compact.onAdmission(p.studentId,true)}><Check size={15}/> Admit</button><button type="button" disabled={busy||stale} onClick={()=>compact.onAdmission(p.studentId,false)}><X size={15}/> Decline</button></div></div>)}
   </div>:view==='heatmap'?<div className={panel.scroll}>
     <div className={panel.heatHeader}><strong>Class heatmap</strong><ClassroomIconButton type="button" label="Participation evidence information" onClick={()=>setShowFilters(v=>!v)}><Info size={16}/></ClassroomIconButton></div>
     {showFilters&&<small>Joined is not official attendance. Observed syncs are not proof of attention. No response is not incorrect.</small>}
     <EvidenceRow icon={<Calendar size={18}/>} label="Observed attendance" value={stale||!participants.some(p=>typeof p.observedAttendanceSeconds==='number')?null:participants.filter(p=>typeof p.observedAttendanceSeconds==='number'&&p.observedAttendanceSeconds>0).length} total={participants.length} tone="green"/>
     <EvidenceRow icon={<Hand size={18}/>} label="Current hand requests" value={stale?null:raised} total={participants.length} tone="blue"/>
     <EvidenceRow icon={<CheckCircle2 size={18}/>} label="Activity response" value={stale?null:answered} total={participants.length} tone="purple"/>
     <EvidenceRow icon={<ClipboardList size={18}/>} label="Submitted work" value={null} total={participants.length} tone="amber"/>
     <small>Written work evidence is available in individual Viber history.</small>
     <div className={panel.tabs} role="group" aria-label="Heatmap view">{(['connection','response','assessment'] as const).map(v=><button type="button" key={v} aria-pressed={mode===v} onClick={()=>setMode(v)}>{v==='connection'?'Connection':v==='response'?'Responses':'Assessment'}</button>)}</div>
     <small>{mode==='connection'?'Recent classroom sync / interrupted / unknown.':mode==='response'?'Submitted / no recorded response.':correct+incorrect===0?'No mechanically scorable responses.':correct+' correct / '+(correct+incorrect)+' scorable responses.'}</small>
     <div className={styles.managerGrid}>{participants.map(p=><button key={p.studentId} type="button" className={styles.managerTile} data-state={tileState(p)} onClick={()=>setSelectedId(p.studentId)}><strong>{p.name}</strong><small>{status(p)}</small>{p.needsHelp&&<small><Hand size={14}/> Hand up</small>}</button>)}</div>
   </div>:<>
     <div className={panel.search}><label><Search size={16}/><input aria-label="Find a Viber" placeholder="Find a Viber" value={query} onChange={e=>setQuery(e.target.value)}/></label><ClassroomIconButton type="button" label="Filter Vibers" aria-expanded={showFilters} onClick={()=>setShowFilters(v=>!v)}><Filter size={18}/></ClassroomIconButton></div>
     {showFilters&&<div className={panel.tabs} role="group" aria-label="Filter Vibers">{(['all','help','answered'] as const).map(f=><button key={f} type="button" disabled={f==='answered'&&!activityActive} aria-pressed={effectiveFilter===f} onClick={()=>setFilter(f)}>{f==='all'?'All':f==='help'?'Hands up':'Answered'}</button>)}</div>}
     <div className={panel.metrics}>
       <Metric icon={<Users size={18}/>} value={participants.length} label="Joined"/>
       <Metric icon={<Hand size={18}/>} value={raised} label="Hands"/>
       <Metric icon={<Mic size={18}/>} value={compact.voice&&!stale?Number(!!compact.voice.permittedId):null} label="Speech turn"/>
       <Metric icon={<Clock size={18}/>} value={waitingCount} label="Awaiting"/>
     </div>
     <div className={panel.scroll}>
       {!visible.length?<div className={panel.empty}><Users size={30}/><strong>{participants.length?'No Vibers match this filter.':'No Vibers have joined yet.'}</strong>{!participants.length&&<small>Invite someone to join your class.</small>}</div>:visible.map(p=>{
         const voice=stale?null:compact.voice
         const connected=!!voice?.connectedIds.includes(p.studentId)
         const permitted=connected&&voice?.permittedId===p.studentId
         const canGrant=connected&&p.needsHelp&&!permitted
         return <div className={panel.row} key={p.studentId}>
           <span className={panel.avatar}>{initials(p.name)}</span>
           <button type="button" className={panel.person} onClick={()=>setSelectedId(p.studentId)}><strong>{p.name}</strong><small data-tone={permitted?'blue':p.needsHelp?'amber':connected?'green':'neutral'}>{permitted?'Speech permitted':p.needsHelp?'Hand raised':connected?'Audio connected':connection(p)}</small></button>
           <div className={panel.actions}>
             {voice&&connected?<ClassroomIconButton type="button" label={permitted?'End speaking turn for '+p.name:'Allow '+p.name+' to speak'} disabled={busy||voice.busy||(!permitted&&!canGrant)} onClick={()=>permitted?voice.revoke(p.studentId):voice.grant(p.studentId)}>{permitted?<Mic size={17}/>:<MicOff size={17}/>}</ClassroomIconButton>:p.needsHelp?<ClassroomIconButton type="button" label={'Acknowledge hand for '+p.name} disabled={busy||stale} onClick={()=>onAcknowledge(p.studentId)}><Hand size={17}/></ClassroomIconButton>:null}
             <ClassroomIconButton type="button" label={'Message privately: '+p.name} disabled={busy||stale} onClick={()=>onMessage(p)}><MessageSquare size={17}/>{!!p.unreadDm&&<span>{p.unreadDm}</span>}</ClassroomIconButton>
             <ClassroomIconButton type="button" label={'View evidence: '+p.name} onClick={()=>setSelectedId(p.studentId)}><ClipboardList size={17}/></ClassroomIconButton>
           </div>
         </div>})}
     </div>
     {!!participants.length&&<div className={panel.utilities}><small>{pendingQuestions} private questions</small><ClassroomIconButton type="button" label="Pick Viber" disabled={busy||stale||!participants.some(p=>!picked.includes(p.studentId))} onClick={pick}><Shuffle size={17}/></ClassroomIconButton>{!!picked.length&&<ClassroomIconButton type="button" label="Reset round" onClick={()=>setPicked([])}><RotateCcw size={17}/></ClassroomIconButton>}</div>}
   </>}
   <button type="button" className={panel.invite} onClick={compact.onInvite}><Link2 size={18}/> Invite Vibers</button>
   </>:<>
   <div className={styles.managerFilters} role="group" aria-label="Viber views">
     <button type="button" aria-pressed={view==='roster'} onClick={()=>setView('roster')}>Vibers</button>
     <button type="button" aria-pressed={view==='heatmap'} onClick={()=>setView('heatmap')}>Heatmap</button>
   </div>
   <div className={styles.managerStats}>
     <div><small>Joined</small><strong>{participants.length}</strong></div>
     <div><small>Hands raised</small><strong>{raised}</strong></div>
     <div><small>Submitted</small><strong>{answered??'N/A'}</strong></div>
   </div>
   {!readOnly&&<div className={styles.managerMeta}><span>{waitingCount} waiting</span><span>{pendingQuestions} private questions</span></div>}
   {view==='heatmap'&&<><div className={styles.managerHead}><h3>Class heatmap</h3></div>
   <div className={styles.managerFilters} role="group" aria-label="Heatmap view">
     <button type="button" aria-pressed={mode==='connection'} onClick={()=>setMode('connection')}>Connection</button>
     <button type="button" aria-pressed={mode==='response'} onClick={()=>setMode('response')}>Responses</button>
     <button type="button" aria-pressed={mode==='assessment'} onClick={()=>setMode('assessment')}>Assessment</button>
   </div>
   <small>{mode==='connection'?'Recent classroom sync / sync interrupted / unknown. Not microphone status or proof of attention.':mode==='response'?(activityActive?'Submitted / No recorded response.':'No current activity.'):!activityActive?'No current activity.':correct+incorrect===0?'No mechanically scorable responses. Polls and free text are not scored.':correct+' correct / '+(correct+incorrect)+' scorable responses. Other responses remain unscored.'}</small></>}
   <div className={styles.managerFilters} role="group" aria-label="Filter Vibers">
     {(['all','help','answered'] as const).map(f=><button key={f} type="button" disabled={f==='answered'&&!activityActive} aria-pressed={effectiveFilter===f} onClick={()=>setFilter(f)}>{f==='all'?'All':f==='help'?'Hands up':'Answered'}</button>)}
   </div>
   <div className={view==='heatmap'?styles.managerGrid:styles.managerRoster}>
     {visible.map(p=>{const state=tileState(p);return <button key={p.studentId} type="button" className={styles.managerTile} data-state={state} onClick={()=>setSelectedId(p.studentId)}>
       {state==='correct'||state==='answered'?<CheckCircle2 size={21}/>:state==='incorrect'?<XCircle size={21}/>:<UserRound size={21}/>}
       <strong>{p.name}</strong><small>{view==='heatmap'?status(p):'Joined · '+connection(p)}</small>
       {p.needsHelp&&<small><Hand size={14}/> Hand up</small>}
       {!!p.unreadDm&&<small>{p.unreadDm} new messages</small>}
     </button>})}
   </div>
   {!visible.length&&<p>{participants.length?'No Vibers match this filter.':'No Vibers have joined yet.'}</p>}
   <small>Joined does not establish current connectivity or official attendance. Attendance is based on observed classroom syncs. No response is not an incorrect answer.</small>
   {!readOnly&&<div className={styles.managerFilters}>
     <button type="button" disabled={busy||stale||!participants.some(p=>!picked.includes(p.studentId))} onClick={pick}><Shuffle size={17}/> Pick Viber</button>
     <button type="button" disabled={!picked.length} onClick={()=>setPicked([])}><Users size={17}/> Reset round</button>
   </div>}
   </>}
 </section>
}

function initials(name:string){return name.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()??'').join('')||'V'}
function Metric({icon,value,label}:{icon:ReactNode;value:number|null;label:string}){return <div>{icon}<span><strong>{value??'—'}</strong><small>{label}</small></span></div>}
function EvidenceRow({icon,label,value,total,tone}:{icon:ReactNode;label:string;value:number|null;total:number;tone:string}){
 const known=value!==null&&total>0
 const count=value!==null&&total>0?Math.round(value/total*10):0
 return <div className={panel.evidence}><span>{icon}{label}</span><small>{value===null?'Unavailable':total?value+' / '+total+' ('+Math.round(value/total*100)+'%)':'0'}</small><div className={panel.blocks} data-tone={tone} aria-hidden="true">{Array.from({length:10},(_,i)=><i key={i} data-filled={known&&i<count}/>)}</div></div>
}
