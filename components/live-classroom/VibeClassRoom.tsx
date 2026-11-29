'use client'
import {useEffect,useState,type ReactNode,type Ref} from 'react'
import {Link2,Maximize,Minimize,Users,Hand} from 'lucide-react'
import {ExecutiveDialog} from './ExecutiveDialog'
import styles from './VibeClassRoom.module.css'

type Learner={studentId:string;name:string;needsHelp:boolean}
type Waiting={studentId:string;name:string}
type Props={stageRef:Ref<HTMLElement>;status:'active'|'paused';online:boolean;busy:boolean;error:string;focusMode:boolean;participants:Learner[];waiting:Waiting[];waitingError:string;onAdmission:(id:string,admit:boolean)=>void;onAcknowledge:(id:string)=>void;onFullscreen:()=>void;onRetry:()=>void;onEnd:()=>Promise<boolean>;onResume:()=>void;getInviteLink:()=>string;audio:ReactNode;content:ReactNode}

export default function VibeClassRoom({stageRef,status,online,busy,error,focusMode,participants,waiting,waitingError,onAdmission,onAcknowledge,onFullscreen,onRetry,onEnd,onResume,getInviteLink,audio,content}:Props){
  const [dialog,setDialog]=useState<'learners'|'invite'|'end'|null>(null)
  const [link,setLink]=useState('')
  const [feedback,setFeedback]=useState('')
  const [opened]=useState(()=>Date.now())
  const [elapsed,setElapsed]=useState(0)
  useEffect(()=>{const update=()=>setElapsed(Math.max(0,Math.floor((Date.now()-opened)/1000)));update();const id=window.setInterval(update,1000);return()=>window.clearInterval(id)},[opened])
  const time=String(Math.floor(elapsed/60)).padStart(2,'0')+':'+String(elapsed%60).padStart(2,'0')
  async function invite(){
    const url=getInviteLink();setLink(url);setFeedback('')
    try{await navigator.clipboard.writeText(url);setFeedback('Invite link copied.')}
    catch{setDialog('invite')}
  }
  return <main ref={stageRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Live classroom" className={styles.room} onKeyDown={e=>{
    if((e.target as HTMLElement).closest('dialog'))return
    if(e.key==='Escape'&&focusMode)onFullscreen()
    if(e.key==='Tab'){const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled)')).filter(el=>el.offsetParent!==null);const first=controls[0],last=controls.at(-1);if(first&&last){if(e.shiftKey&&(document.activeElement===first||document.activeElement===e.currentTarget)){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}
  }}>
    <header className={styles.header}><strong>VibeClass</strong><span className={styles.live} data-paused={status==='paused'}>{status==='paused'?'PAUSED':'LIVE'}</span><span className={styles.connection} role="status">{!online?'Offline':error?'Reconnecting':'Connected'}</span><span className={styles.spacer}/><span title="Time in this classroom view" aria-label="Time in this classroom view" className={styles.timer}>{time}</span><button type="button" aria-label={focusMode?'Exit full screen':'Full screen'} title={focusMode?'Exit full screen':'Full screen'} aria-pressed={focusMode} onClick={onFullscreen}>{focusMode?<Minimize size={20}/>:<Maximize size={20}/>}</button></header>
    {error&&<div className={styles.alert} role="alert">{error} <button type="button" onClick={onRetry}>Retry</button></div>}
    <section className={styles.canvas} aria-label="Teaching canvas">{content??<span className={styles.empty}>Your classroom is ready</span>}</section>
    <footer className={styles.footer}>
      <div className={styles.audio}>{audio}</div>
      <button type="button" aria-haspopup="dialog" onClick={()=>setDialog('learners')}><Users size={21}/><span>Learners · {participants.length}</span>{(waiting.length>0||participants.some(p=>p.needsHelp))&&<span className={styles.notice} aria-label="Learners need attention"/>}</button>
      <button type="button" onClick={()=>void invite()}><Link2 size={21}/><span>Invite</span></button>
      {status==='paused'&&<button type="button" disabled={busy||!online} onClick={onResume}>Resume</button>}
      <span className={styles.spacer}/>
      <button type="button" className={styles.end} disabled={busy} onClick={()=>setDialog('end')}>End class</button>
    </footer>
    {feedback&&<div className={styles.toast} role="status">{feedback}<button type="button" onClick={()=>{setFeedback('');setDialog('invite')}}>View link</button><button type="button" aria-label="Dismiss invite confirmation" onClick={()=>setFeedback('')}>×</button></div>}
    {dialog==='learners'&&<ExecutiveDialog title="Learners" onClose={()=>setDialog(null)}>
      {!online&&<p role="status">Last available roster. Reconnect for updates.</p>}
      {participants.length===0?<p>No learners have joined yet.</p>:<ul className={styles.roster}>{participants.map(p=><li key={p.studentId}><span>{p.name}</span>{p.needsHelp&&<button type="button" disabled={busy||!online} onClick={()=>onAcknowledge(p.studentId)}><Hand size={16}/> Acknowledge hand</button>}</li>)}</ul>}
      {waitingError&&<p role="alert">{waitingError}</p>}
      {waiting.length>0&&<><h3>Waiting room</h3><ul className={styles.roster}>{waiting.map(p=><li key={p.studentId}><span>{p.name}</span><button type="button" disabled={busy||!online} onClick={()=>onAdmission(p.studentId,true)}>Admit</button><button type="button" disabled={busy||!online} onClick={()=>onAdmission(p.studentId,false)}>Decline</button></li>)}</ul></>}
      <small>Joined learners are not a guarantee of current connectivity.</small>
    </ExecutiveDialog>}
    {dialog==='invite'&&<ExecutiveDialog title="Invite learners" onClose={()=>setDialog(null)}><p>Share with eligible learners. Existing access permissions apply.</p><label>Lesson link<input readOnly value={link} onFocus={e=>e.target.select()}/></label><a href={'https://wa.me/?text='+encodeURIComponent(link)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></ExecutiveDialog>}
    {dialog==='end'&&<ExecutiveDialog title="End class?" onClose={()=>{if(!busy)setDialog(null)}}><p>This ends the current live session for all participants.</p>{!online&&<p role="status">Reconnect before ending class.</p>}{error&&<p role="alert">{error}</p>}<div className={styles.confirm}><button type="button" disabled={busy} onClick={()=>setDialog(null)}>Keep teaching</button><button type="button" className={styles.end} disabled={busy||!online} onClick={()=>void onEnd().then(ended=>{if(ended)setDialog(null)})}>End class</button></div></ExecutiveDialog>}
  </main>
}
