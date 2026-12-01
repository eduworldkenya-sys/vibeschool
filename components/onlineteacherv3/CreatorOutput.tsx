'use client'
import {useEffect,useRef,useState,type CSSProperties} from 'react'
import {SlideCanvas} from '@/components/live-classroom/LiveSlideCanvas'
import {SharedObjectBoard} from '@/components/live-classroom/LiveObjectBoard'
import {StudioFilePreview} from '@/components/live-classroom/LiveStudioFiles'
import slideStyles from '@/components/live-classroom/LiveClassroom.module.css'
import {emptyCreatorFrame,normalizeCreatorFrame,type CreatorContent,type CreatorFrame} from '@/lib/onlineteacherv3/creator-output'

const protocol='vibe-creator-v1'
const tokenPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const full:CSSProperties={position:'fixed',inset:0,zIndex:2147483647,margin:0,overflow:'hidden',background:'#060d1e',color:'#fff',fontFamily:'system-ui,sans-serif',display:'grid',placeItems:'center',isolation:'isolate'}
function LocalMedia({content}:{content:Extract<CreatorContent,{kind:'local'}>}){
  const [url,setUrl]=useState('')
  useEffect(()=>{const value=URL.createObjectURL(content.blob);setUrl(value);return()=>URL.revokeObjectURL(value)},[content.blob])
  if(!url)return null
  const mime=content.blob.type.split(';')[0]
  if(mime.startsWith('image/'))return <img src={url} alt={content.title} style={{maxWidth:'100%',maxHeight:'100%',objectFit:'contain'}}/>
  if(mime==='application/pdf')return <iframe title="Selected document" src={url} sandbox="allow-same-origin" referrerPolicy="no-referrer" style={{width:'100%',height:'100%',border:0}}/>
  if(mime.startsWith('video/'))return <video src={url} controls playsInline style={{maxWidth:'100%',maxHeight:'100%'}}/>
  return <audio src={url} controls/>
}
function Content({content}:{content:CreatorContent|null}){
  if(!content)return null
  if(content.kind==='slide')return <SlideCanvas slide={content.slide} number={content.slide.number} total={content.slide.total} ownerPhotoPreview/>
  if(content.kind==='board')return <SharedObjectBoard value={content.body} ownerPreview/>
  if(content.kind==='asset')return <StudioFilePreview reference={content.reference} title={content.title}/>
  if(content.kind==='local')return <LocalMedia content={content}/>
  return <iframe title="YouTube video" src={'https://www.youtube-nocookie.com/embed/'+content.id} referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation" allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen style={{width:'100%',aspectRatio:'16 / 9',maxHeight:'100%',border:0}}/>
}
export default function CreatorOutput({ownerId,mode}:{ownerId:string|null;mode:'audience'|'companion'}){
  const [frame,setFrame]=useState<CreatorFrame>(()=>emptyCreatorFrame()),[connected,setConnected]=useState(false)
  const peer=useRef<{opener:Window;token:string;last:number;revision:number}|null>(null)
  const camera=useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    document.title=mode==='audience'?'VibeSchool · Audience output':'VibeSchool companion'
    const token=location.hash.slice(1),opener=window.opener as Window|null
    if(!ownerId||!opener||!tokenPattern.test(token))return
    const p={opener,token,last:0,revision:-1};peer.current=p
    // Capture Handle is exposed only by the paired, explicitly visible audience
    // tab, and only to capturers on this origin. Never identify the editor.
    const captureHandle=(enabled:boolean)=>{
      if(mode!=='audience')return
      const devices=navigator.mediaDevices as (MediaDevices & {setCaptureHandleConfig?:(config:{handle:string;exposeOrigin:boolean;permittedOrigins:string[]})=>void})|undefined
      try{devices?.setCaptureHandleConfig?.({handle:enabled?token:'',exposeOrigin:enabled,permittedOrigins:enabled?[location.origin]:[]})}catch{}
    }
    const clear=()=>{captureHandle(false);setConnected(false);p.revision=-1;setFrame(old=>emptyCreatorFrame(old.ratio));if(camera.current)camera.current.srcObject=null}
    const ready=()=>{try{if(!opener.closed)opener.postMessage({protocol,token,type:'ready',ownerId,mode},location.origin)}catch{}}
    const receive=(e:MessageEvent)=>{
      const d=e.data
      if(e.origin!==location.origin||e.source!==opener||!d||d.protocol!==protocol||d.token!==token)return
      if(d.type==='shutdown'){clear();window.close();return}
      if(d.type==='heartbeat'){p.last=Date.now();setConnected(true);return}
      if(mode!=='audience'||d.type!=='frame'||!Number.isSafeInteger(d.revision)||d.revision<p.revision)return
      const next=normalizeCreatorFrame(d.frame)
      if(!next){clear();return}
      p.last=Date.now();p.revision=d.revision;setConnected(true);setFrame(next);captureHandle(next.enabled)
      if(!next.enabled||!['Presenter','Picture in picture'].includes(next.scene)){if(camera.current)camera.current.srcObject=null}
    }
    window.addEventListener('message',receive);ready()
    const timer=window.setInterval(()=>{
      if(opener.closed){clear();window.close();return}
      if(!p.last||Date.now()-p.last>4500){clear();ready()}
    },1000)
    const hide=()=>{captureHandle(false);if(camera.current)camera.current.srcObject=null}
    window.addEventListener('pagehide',hide)
    return()=>{window.clearInterval(timer);window.removeEventListener('message',receive);window.removeEventListener('pagehide',hide);hide();peer.current=null}
  },[ownerId,mode])
  function command(value:'prev'|'next'|'play'){
    const p=peer.current
    if(!connected||!p||p.opener.closed)return
    p.opener.postMessage({protocol,token:p.token,type:'command',command:value},location.origin)
  }
  if(mode==='companion')return <main style={{...full,background:'#edf3fc',color:'#101c3c'}} aria-label="Creator companion"><section style={{width:'min(90%,380px)',padding:20}}><h2>Companion</h2><p role="status">{connected?'Connected to this studio':'Open Companion from your studio to connect.'}</p>{([['prev','Previous'],['next','Next'],['play','Play / pause']] as const).map(([value,label])=><button key={value} type="button" disabled={!connected} onClick={()=>command(value)} style={{display:'block',width:'100%',padding:16,margin:'12px 0',border:0,borderRadius:10,background:'#0755ef',color:'white',font:'inherit',opacity:connected?1:.5}}>{label}</button>)}</section></main>
  const portrait=frame.ratio==='9:16',presenter=frame.enabled&&frame.scene==='Presenter',pip=frame.enabled&&frame.scene==='Picture in picture'
  const showContent=frame.enabled&&!presenter&&frame.scene!=='Audio'
  return <main style={full} aria-label="Clean audience output">
    <style>{'.vibe-clean-content .'+slideStyles.presentationCanvas+'{max-width:100%;width:100%;height:auto;max-height:100%;box-shadow:none;border:0;border-radius:0;overflow:hidden}.vibe-clean-content .'+slideStyles.presentationKicker+'{display:none}.vibe-clean-content svg[role=img]{max-width:100%;max-height:100%}.vibe-clean-content section[aria-label="Private prepared file preview"]>small{display:none}.vibe-clean-content section[aria-label="Private prepared file preview"]{width:100%;height:100%;max-height:100%}.vibe-clean-content iframe{max-width:100%;max-height:100%}'}</style>
    <div data-output-ratio={frame.ratio} data-output-scene={frame.scene} style={{position:'relative',width:portrait?'min(100vw,56.25dvh)':'min(100vw,177.7778dvh)',height:portrait?'min(100dvh,177.7778vw)':'min(100dvh,56.25vw)',aspectRatio:portrait?'9 / 16':'16 / 9',background:'#0b1833',overflow:'hidden'}}>
      {showContent&&<div className="vibe-clean-content" style={{position:'absolute',inset:'4% 3% 8%',display:'grid',placeItems:'center',overflow:'hidden'}}><Content content={frame.content}/></div>}
      <video id="vibe-creator-camera" ref={camera} autoPlay muted playsInline aria-label="Presenter camera" style={{position:'absolute',display:presenter||pip?'block':'none',objectFit:'contain',background:'#152746',...(presenter?{inset:'4%',width:'92%',height:'78%'}:{right:'4%',bottom:'12%',width:'24%',maxHeight:'35%',border:'2px solid white',borderRadius:8})}}/>
      {frame.enabled&&frame.branding&&<div style={{position:'absolute',top:'1%',right:'2%',fontSize:12,color:'#bbd6ff'}}>VibeSchool</div>}
      {frame.enabled&&frame.headline&&<div style={{position:'absolute',bottom:'4%',left:'3%',maxWidth:'92%',background:'#0755ef',padding:'7px 12px',fontWeight:650,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{frame.headline}</div>}
      {frame.enabled&&frame.ticker&&<div style={{position:'absolute',bottom:0,left:0,width:'100%',background:'#fff',color:'#101c3c',whiteSpace:'nowrap',overflow:'hidden',fontSize:13,padding:'3px 8px',boxSizing:'border-box'}}>{frame.ticker}</div>}
    </div>
  </main>
}
