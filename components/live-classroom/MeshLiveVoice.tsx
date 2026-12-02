'use client'
import ClassroomIconButton from './ClassroomIconButton'
import type {ViberVoicePanel} from './ViberVoicePanel'

import { useEffect, useRef, useState } from 'react'
import { Hand, Headphones, Mic, MicOff } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { MicController } from '@/lib/live/mesh-mic.mjs'
import { audioSdp, gatherIce, validateMeshState, meshRequestSignal, meshFailureMessage, type MeshPeer, type MeshState } from '@/lib/live/mesh-protocol'
import styles from './LiveVoice.module.css'

type Props = {
  roomId: string
  classId: string | null
  teacher: boolean
  enabled: boolean
  status: 'active' | 'paused' | 'ended'
  learners: Array<{ studentId: string; name: string; needsHelp: boolean }>
  compact?: boolean
  simple?: boolean
  onVoicePanel?: (value:ViberVoicePanel|null)=>void
}

type MicState = 'muted' | 'requesting' | 'on' | 'error'
type Action = 'join' | 'poll' | 'offer' | 'answer' | 'allow' | 'revoke' | 'leave' | 'restart'
type Control = 'allow' | 'revoke'
type Peer = {
  studentId: string
  epoch: number
  call: RTCPeerConnection
  controller: AbortController
  deadline: ReturnType<typeof setTimeout>
  stream?: MediaStream
  negotiating: boolean
  restarting: boolean
  output?: MediaStreamTrack | null
  meter?: AnalyserNode
  meterContext?: AudioContext
}

const POLL_MS = 2000
const SIGNAL_TIMEOUT_MS = 10000
class MeshRequestError extends Error {
  constructor(message:string, readonly code?:string) { super(message) }
}

// The host broadcasts one mix to all listeners and a host-only track back to
// the current speaker. No learner connects to or receives ICE data from peers.
class HostMixer {
  readonly context = new AudioContext()
  private readonly hostOnly = this.context.createMediaStreamDestination()
  private readonly broadcast = this.context.createMediaStreamDestination()
  private mic?: MediaStreamAudioSourceNode
  private speaker?: MediaStreamAudioSourceNode
  private speakerStream?: MediaStream

  setMic(stream?: MediaStream) {
    this.mic?.disconnect()
    this.mic = stream && this.context.createMediaStreamSource(stream)
    this.mic?.connect(this.hostOnly)
    this.mic?.connect(this.broadcast)
  }

  setSpeaker(stream?: MediaStream) {
    if (stream === this.speakerStream) return
    this.speaker?.disconnect()
    this.speakerStream = stream
    this.speaker = stream && this.context.createMediaStreamSource(stream)
    this.speaker?.connect(this.broadcast)
  }

  track(forSpeaker: boolean) {
    return (forSpeaker ? this.hostOnly : this.broadcast).stream.getAudioTracks()[0]
  }

  close() {
    this.setSpeaker()
    this.setMic()
    for (const destination of [this.hostOnly, this.broadcast]) {
      destination.stream.getTracks().forEach(track => track.stop())
    }
    return this.context.close()
  }
}

export function MeshLiveVoice({ roomId, classId, teacher, enabled, status, learners, onVoicePanel, compact=false, simple=false }: Props) {
  const [audioDetails,setAudioDetails]=useState(false)
  const [phase, setPhase] = useState('Connecting…')
  const [micState, setMicState] = useState<MicState>('muted')
  const [allowed, setAllowed] = useState(false)
  const [connectedIds, setConnectedIds] = useState<string[]>([])
  const [speaker, setSpeaker] = useState<string | null>(null)
  const [speakingId,setSpeakingId]=useState<string|null>(null)
  const [soundBlocked, setSoundBlocked] = useState(false)
  const [admitted, setAdmitted] = useState(false)
  const [failure, setFailure] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [listenVolume,setListenVolume]=useState(100)
  const [audioInputs,setAudioInputs]=useState<Array<{deviceId:string;label:string}>>([])
  const [selectedAudioInput,setSelectedAudioInput]=useState('')
  const [relayAvailable,setRelayAvailable]=useState(true)
  const playerRef = useRef<HTMLAudioElement>(null)
  const micRef = useRef<MicController|null>(null)
  const selectedAudioInputRef = useRef('')
  const leaseRetryCount = useRef(0)
  const leaseRetryRoom = useRef(roomId)
  const chooseAudioInput = async (deviceId:string) => {
    const previous=selectedAudioInputRef.current
    selectedAudioInputRef.current=deviceId
    setSelectedAudioInput(deviceId)
    if(micState!=='on')return
    const changed=await micRef.current?.changeInput()
    if(!changed){
      selectedAudioInputRef.current=previous
      setSelectedAudioInput(previous)
    }
  }
  useEffect(()=>{if(playerRef.current)playerRef.current.volume=listenVolume/100},[listenVolume])
  const micClick = useRef<(() => Promise<void>) | null>(null)
  const controls = useRef<((action: Control, studentId?: string) => Promise<void>) | null>(null)
  useEffect(()=>{
    if(!onVoicePanel||!teacher||!enabled||status!=='active'||!admitted||failure){onVoicePanel?.(null);return}
    onVoicePanel({connectedIds,permittedId:speaker,speakingId,busy,grant:id=>{if(!busy&&connectedIds.includes(id)&&learners.some(p=>p.studentId===id&&p.needsHelp))void controls.current?.('allow',id)},revoke:id=>{if(!busy&&speaker===id)void controls.current?.('revoke',id)}})
  },[onVoicePanel,teacher,enabled,status,admitted,failure,connectedIds,speaker,speakingId,busy,learners])
  useEffect(()=>()=>onVoicePanel?.(null),[onVoicePanel])

  useEffect(() => {
    if(leaseRetryRoom.current!==roomId){leaseRetryRoom.current=roomId;leaseRetryCount.current=0}
    setAllowed(false)
    setAdmitted(false)
    setBusy(false)
    setConnectedIds([])
    setFailure('')
    setMicState('muted')
    setSoundBlocked(false)
    setSpeaker(null)
    setRelayAvailable(true)
    if (!enabled || status !== 'active') {
      setPhase('Audio off')
      return
    }
    if (!window.isSecureContext || !window.crypto?.randomUUID) {
      setPhase('Audio requires a secure browser')
      return
    }

    setPhase('Connecting…')
    const client = crypto.randomUUID()
    const lifetime = new AbortController()
    const player = playerRef.current
    const peers = new Map<string, Peer>()
    const failedEdges = new Map<string, number>()
    let group: MeshState | undefined
    let mixer: HostMixer | undefined
    let speakerStream: MediaStream | undefined
    let admitted = false
    let userId: string | null = null
    let suppressedSpeaker: string | null = null
    let moderationVersion = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let networkInterrupted = !navigator.onLine
    let lease: ReturnType<typeof setTimeout> | undefined
    let learnerSender: RTCRtpSender | undefined
    let iceConfigured=false
    let iceServers:RTCIceServer[]=[{urls:'stun:stun.cloudflare.com:3478'}]

    const request = async (action: Action, edge?: Peer, sdp?: string, detached = false) => {
      const bounded=meshRequestSignal(detached?[]:[lifetime.signal,...(edge?[edge.controller.signal]:[])],SIGNAL_TIMEOUT_MS)
      try {
      const { data, error } = await supabase.rpc('vibe_live_mesh', {
        p_room: roomId, p_class: classId, p_action: action, p_client: client,
        p_epoch: edge?.epoch ?? null, p_sdp: sdp ?? null, p_target: teacher ? edge?.studentId ?? null : null,
      }).abortSignal(bounded.signal)
      if (error) {
        // During a rolling deploy the app can reach PostgREST before the
        // migration is visible in its schema cache.
        if (action === 'join' && ['P0002', 'PGRST202'].includes(error.code)) return null
        throw new MeshRequestError(meshFailureMessage(error),error.code)
      }
      return validateMeshState(data, teacher)
      } finally {bounded.dispose()}
    }

    const closePeer = (edge: Peer) => {
      peers.delete(edge.studentId)
      edge.controller.abort()
      clearTimeout(edge.deadline)
      edge.call.onconnectionstatechange = null
      edge.call.ontrack = null
      edge.call.close()
      edge.stream?.getTracks().forEach(track => track.stop())
      edge.meterContext?.close().catch(()=>{})
    }

    const stop = (message: string, failed = false, release = true) => {
      if (lifetime.signal.aborted) return
      lifetime.abort()
      clearTimeout(timer)
      clearTimeout(lease)
      clearInterval(meterTimer)
      mic.close()
      for (const edge of peers.values()) closePeer(edge)
      if (mixer) void mixer.close().catch(() => { /* AudioContext already closed */ })
      if (player) {
        player.pause()
        player.srcObject = null
        player.muted = true
      }
      setConnectedIds([])
      setAllowed(false)
      setAdmitted(false)
      setMicState('muted')
      setSoundBlocked(false)
      setSpeaker(null)
      setSpeakingId(null)
      setPhase(failed ? 'Disconnected' : message)
      setFailure(failed ? message : '')
      if (release && admitted) void request('leave', undefined, undefined, true).catch(() => {
        // The database expires clients unable to release their lease.
      })
    }

    const loadIceServers = async () => {
      const {data:{session}}=await supabase.auth.getSession()
      if(!session?.access_token)throw new Error('Audio session is not authenticated')
      const response=await fetch('/api/live/mesh-ice',{
        method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'content-type':'application/json',authorization:`Bearer ${session.access_token}`},
        body:JSON.stringify({roomId,classId,clientId:client}),signal:lifetime.signal,
      })
      if(!response.ok)throw new Error('Could not load relay configuration')
      const value=await response.json() as {iceServers?:unknown;turnAvailable?:unknown}
      if(!Array.isArray(value.iceServers)||!value.iceServers.length||value.iceServers.length>4||
         !value.iceServers.every(server=>server&&typeof server==='object'&&
           (typeof (server as RTCIceServer).urls==='string'||Array.isArray((server as RTCIceServer).urls))))
        throw new Error('Invalid relay configuration')
      iceServers=value.iceServers as RTCIceServer[]
      iceConfigured=true
      setRelayAvailable(value.turnAvailable===true)
    }
    const unavailable = () => {
      stop('VibeMesh audio is unavailable for this classroom.',true)
    }

    const play = () => {
      if (!player || player.muted || !player.srcObject) return
      void player.play().then(
        () => { if (!lifetime.signal.aborted) setSoundBlocked(false) },
        () => { if (!lifetime.signal.aborted) setSoundBlocked(true) },
      )
    }

    const sync = () => {
      if (lifetime.signal.aborted) return
      const ready = Array.from(peers.values()).filter(edge => edge.call.connectionState === 'connected')
      const turn = group?.peers.find(edge => edge.speaking && edge.studentId !== suppressedSpeaker)
      const speakerEdge = turn && ready.find(edge => edge.studentId === turn.studentId)
      const audibleStream = teacher ? speakerEdge?.stream : ready[0]?.stream
      if (speakerStream !== audibleStream) {
        speakerStream = audibleStream
        if (teacher) mixer?.setSpeaker(audibleStream)
        if (player) {
          player.srcObject = audibleStream ?? null
          player.muted = !audibleStream
          if (audibleStream) play()
          else setSoundBlocked(false)
        }
      }

      const speakingId = speakerEdge?.studentId ?? null
      if (teacher && mixer) {
        for (const edge of peers.values()) {
          const sender = edge.call.getTransceivers()[0]?.sender
          const track = mixer.track(edge.studentId === speakingId)
          if (!sender || edge.output === track) continue
          edge.output = track
          void sender.replaceTrack(track).catch(() => {
            if (!edge.controller.signal.aborted) failPeer(edge)
          })
        }
      }

      const canSpeak = teacher ? admitted : Boolean(speakerEdge)
      mic.setAllowed(canSpeak)
      setAllowed(canSpeak)
      setSpeaker(speakingId)
      setConnectedIds(ready.map(edge => edge.studentId))
      const waiting = teacher ? 'Waiting for learners' : 'Waiting for teacher'
      setPhase(ready.length ? 'Connected' : peers.size ? 'Connecting…' : waiting)
      setFailure(failedEdges.size ? 'Direct audio could not connect to every device.' : '')
    }

    const failPeer = (edge: Peer) => {
      if (edge.controller.signal.aborted||edge.restarting||lifetime.signal.aborted) return
      edge.restarting=true
      void request('restart',edge).then(state=>{
        if(lifetime.signal.aborted)return
        if(state?.fallback)return unavailable()
        if(state){apply(state);return}
        failedEdges.set(edge.studentId,edge.epoch)
        closePeer(edge)
        setFailure('Audio connection lost. Retry audio to reconnect.')
        sync()
      }).catch(()=>{
        if(lifetime.signal.aborted)return
        failedEdges.set(edge.studentId,edge.epoch)
        closePeer(edge)
        setFailure('Audio connection lost. Retry audio to reconnect.')
        sync()
      })
    }

    const meterTimer=setInterval(()=>{
      if(lifetime.signal.aborted||!teacher)return
      let detected:string|null=null
      for(const edge of peers.values()){
        if(!edge.meter||edge.call.connectionState!=='connected'||!group?.peers.some(peer=>peer.studentId===edge.studentId&&peer.speaking))continue
        const samples=new Uint8Array(edge.meter.fftSize)
        edge.meter.getByteTimeDomainData(samples)
        let energy=0
        for(const sample of samples){const value=(sample-128)/128;energy+=value*value}
        if(Math.sqrt(energy/samples.length)>.025){detected=edge.studentId;break}
      }
      setSpeakingId(current=>current===detected?current:detected)
    },180)

    const refreshAudioInputs = async () => {
      if (!navigator.mediaDevices?.enumerateDevices) return
      try {
        const inputs=(await navigator.mediaDevices.enumerateDevices())
          .filter(device=>device.kind==='audioinput')
          .map((device,index)=>({deviceId:device.deviceId,label:device.label||`Microphone ${index+1}`}))
        if(lifetime.signal.aborted)return
        setAudioInputs(inputs)
        if(!inputs.some(device=>device.deviceId===selectedAudioInputRef.current)){
          const next=inputs[0]?.deviceId??''
          selectedAudioInputRef.current=next
          setSelectedAudioInput(next)
        }
      } catch { /* Device enumeration is optional on older mobile browsers. */ }
    }
    const mic = new MicController({
      capture: () => navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true, noiseSuppression: true, autoGainControl: true,
          ...(selectedAudioInputRef.current?{deviceId:{exact:selectedAudioInputRef.current}}:{}),
        },
        video: false,
      }),
      attach: async stream => {
        if (teacher) {
          if (!mixer) throw Error('Audio mixer unavailable')
          mixer.setMic(stream)
          sync()
          return
        }
        const [edge] = peers.values()
        const sender = edge?.call.getTransceivers()[0]?.sender
        if (!sender || edge.call.connectionState !== 'connected') throw Error('Audio disconnected')
        learnerSender = sender
        await sender.replaceTrack(stream.getAudioTracks()[0])
      },
      detach: () => {
        mixer?.setMic()
        const sender = learnerSender
        learnerSender = undefined
        if (sender) void sender.replaceTrack(null).catch(() => { /* Capture has already stopped. */ })
      },
      onState: state => {
        if (lifetime.signal.aborted) return
        setMicState(state)
        if(state==='on')void refreshAudioInputs()
      },
    })
    micRef.current=mic

    const unlockMixer = async () => {
      if (!teacher) return
      mixer ??= new HostMixer()
      await mixer.context.resume()
      await Promise.all(Array.from(peers.values(),edge=>edge.meterContext?.resume().catch(()=>{})))
      mixer.setSpeaker(speakerStream)
      sync()
    }

    micClick.current = async () => {
      try {
        await unlockMixer()
        if (!lifetime.signal.aborted) await mic.toggle()
      } catch {
        if (!lifetime.signal.aborted) setMicState('error')
      }
    }

    const openPeer = (state: MeshPeer) => {
      const call = new RTCPeerConnection({ iceServers })
      const edge: Peer = {
        studentId: state.studentId, epoch: state.epoch, call,
        controller: new AbortController(), negotiating: false, restarting:false,
        deadline: setTimeout(() => failPeer(edge), 24000),
      }
      peers.set(state.studentId, edge)
      call.ontrack = event => {
        if (edge.controller.signal.aborted || event.track.kind !== 'audio') {
          event.track.stop()
          return
        }
        edge.stream = new MediaStream([event.track])
        try {
          edge.meterContext=new AudioContext()
          const source=edge.meterContext.createMediaStreamSource(edge.stream)
          edge.meter=edge.meterContext.createAnalyser()
          edge.meter.fftSize=512
          source.connect(edge.meter)
        } catch { edge.meter=undefined;edge.meterContext?.close().catch(()=>{});edge.meterContext=undefined }
        sync()
      }
      call.onconnectionstatechange = () => {
        if (edge.controller.signal.aborted) return
        switch (call.connectionState) {
          case 'connected':
            clearTimeout(edge.deadline)
            break
          case 'disconnected':
            clearTimeout(edge.deadline)
            edge.deadline = setTimeout(() => failPeer(edge), 8000)
            break
          case 'failed':
          case 'closed':
            failPeer(edge)
            return
        }
        sync()
      }
      return edge
    }

    const negotiate = async (edge: Peer, state: MeshPeer) => {
      const { call, controller } = edge
      if (edge.negotiating) return
      edge.negotiating = true
      try {
        if (teacher && state.answer && !call.remoteDescription) {
          await call.setRemoteDescription({ type: 'answer', sdp: state.answer })
          if (call.getTransceivers().length !== 1) throw Error('Invalid audio media')
          return
        }
        if (call.localDescription || (!teacher && !state.offer)) return
        if (teacher) {
          call.addTransceiver('audio', { direction: 'sendrecv' })
          sync()
          await call.setLocalDescription(await call.createOffer())
        } else if (state.offer) {
          await call.setRemoteDescription({ type: 'offer', sdp: state.offer })
          const [audio] = call.getTransceivers()
          if (!audio || call.getTransceivers().length !== 1) throw Error('Invalid audio media')
          audio.direction = 'sendrecv'
          await call.setLocalDescription(await call.createAnswer())
        }
        await gatherIce(call, controller.signal)
        if (controller.signal.aborted) return
        const sdp = (call.pendingLocalDescription ?? call.currentLocalDescription)?.sdp
        if (!audioSdp(sdp)) throw Error('Invalid audio description')
        if ((await request(teacher ? 'offer' : 'answer', edge, sdp))?.fallback) unavailable()
      } catch {
        failPeer(edge)
      } finally {
        edge.negotiating = false
      }
    }

    const apply = (state: MeshState) => {
      if (lifetime.signal.aborted) return
      if (state.fallback) return unavailable()
      clearTimeout(lease)
      lease = setTimeout(() => stop('Voice connection expired.', true),
        Math.min(SIGNAL_TIMEOUT_MS, Date.parse(state.expiresAt) - Date.now()))
      group = state
      const wanted = new Map(state.peers.map(edge => [edge.studentId, edge.epoch]))
      for (const edge of peers.values()) {
        if (wanted.get(edge.studentId) !== edge.epoch) closePeer(edge)
      }
      for (const [id, epoch] of failedEdges) {
        if (wanted.get(id) !== epoch) failedEdges.delete(id)
      }
      for (const edge of state.peers) {
        if (failedEdges.has(edge.studentId)) continue
        void negotiate(peers.get(edge.studentId) ?? openPeer(edge), edge)
      }
      sync()
    }

    const tick = async () => {
      if (lifetime.signal.aborted) return
      const version = moderationVersion
      try {
        const state = await request(admitted ? 'poll' : 'join')
        if (lifetime.signal.aborted) return
        if (!state) return unavailable()
        if(state.fallback)return unavailable()
        if(!iceConfigured){
          try{await loadIceServers()}catch{if(lifetime.signal.aborted)return;iceConfigured=true;setRelayAvailable(false)}
        }
        if(lifetime.signal.aborted)return
        leaseRetryCount.current=0
        admitted = true
        setAdmitted(true)
        if (version === moderationVersion) apply(state)
      } catch (error) {
        if(error instanceof MeshRequestError&&error.code==='P0001'&&error.message==='Audio is active on another device or tab. Close it, then retry audio.'){
          if(leaseRetryCount.current>=1){stop('Audio is active on another device or tab.',true,false);return}
          leaseRetryCount.current++
          stop('Reconnecting…',false,false)
          setFailure('Reconnecting after the previous audio lease expires…')
          reconnectTimer=setTimeout(()=>{if(navigator.onLine)setRetry(value=>value+1)},17000)
          return
        }
        stop(error instanceof MeshRequestError ? error.message : 'Direct audio connection failed. Check your internet connection and retry.', true)
      }
      if (!lifetime.signal.aborted) timer = setTimeout(() => void tick(), POLL_MS)
    }

    controls.current = async (action, studentId) => {
      const edge = studentId ? peers.get(studentId) : undefined
      if (!teacher || lifetime.signal.aborted || !edge) return
      setBusy(true)
      moderationVersion++
      suppressedSpeaker = group?.peers.find(peer => peer.speaking)?.studentId ?? null
      sync()
      try {
        if (action === 'allow') await unlockMixer()
        const state = await request(action, edge, undefined, lifetime.signal.aborted)
        moderationVersion++
        suppressedSpeaker = null
        if (state?.fallback) unavailable()
        else if (state) apply(state)
      } catch {
        moderationVersion++
        if (action === 'revoke') {
          stop('Could not confirm speaking was ended. Audio disconnected.', true)
          return
        }
        suppressedSpeaker = null
        setFailure('Could not change classroom audio.')
      } finally {
        setBusy(false)
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (userId && session?.user.id !== userId)) stop('Signed out', false, false)
    })
    const onOffline=()=>{
      networkInterrupted=true
      clearTimeout(reconnectTimer)
      // Stop capture immediately. Rejoining must create a fresh client and
      // fresh speaking grant; never resume the previously captured track.
      stop('Network lost. Audio muted. Reconnecting when online.',true)
    }
    const onOnline=()=>{
      if(!networkInterrupted)return
      clearTimeout(reconnectTimer)
      setPhase('Reconnecting…')
      // A failed offline leave may retain the old server lease for 16s.
      // Wait beyond that window instead of competing with the prior client.
      reconnectTimer=setTimeout(()=>{if(navigator.onLine)setRetry(value=>value+1)},17000)
    }
    window.addEventListener('offline',onOffline)
    window.addEventListener('online',onOnline)
    const onDeviceChange=()=>void refreshAudioInputs()
    navigator.mediaDevices?.addEventListener?.('devicechange',onDeviceChange)
    if(networkInterrupted)onOffline()
    void supabase.auth.getSession().then(({ data }) => {
      if (lifetime.signal.aborted) return
      if (!data.session) return stop('Sign in to join voice', false, false)
      if (!window.RTCPeerConnection || (teacher && !window.AudioContext)) return stop('Direct audio unsupported.', true)
      userId = data.session.user.id
      void tick()
    }).catch(() => stop('Direct audio unavailable.', true))

    const pageHide = () => stop('Voice disconnected.', true)
    window.addEventListener('pagehide', pageHide)
    return () => {
      controls.current = null
      micClick.current = null
      if(micRef.current===mic)micRef.current=null
      subscription.unsubscribe()
      window.removeEventListener('pagehide', pageHide)
      window.removeEventListener('offline',onOffline)
      window.removeEventListener('online',onOnline)
      navigator.mediaDevices?.removeEventListener?.('devicechange',onDeviceChange)
      clearTimeout(reconnectTimer)
      stop('Audio off')
    }
  }, [roomId, classId, teacher, enabled, status, retry])

  return <section className={styles.voice} data-compact={compact} aria-label="Classroom audio">
    <div className={styles.summary}>
      <Headphones size={17} aria-hidden="true" />
      <strong>Voice</strong>
      <span className={styles.phase} role="status">{phase}</span>
      {compact?<ClassroomIconButton type="button" label={micState === 'on' ? 'Mute microphone' : micState === 'requesting' ? 'Cancel microphone request' : micState === 'error' ? 'Retry microphone' : !allowed ? 'Microphone unavailable' : 'Unmute microphone'} aria-pressed={micState === 'on'} disabled={!allowed} onClick={() => void micClick.current?.()}>{micState === 'on' ? <Mic size={17} aria-hidden="true"/> : <MicOff size={17} aria-hidden="true"/>}</ClassroomIconButton>:<button type="button" aria-pressed={micState === 'on'} disabled={!allowed}
        onClick={() => void micClick.current?.()}>
        {micState === 'on' ? <Mic size={17} /> : <MicOff size={17} />}
        {micState === 'on' ? 'Mute' : micState === 'requesting' ? 'Cancel' : micState === 'error' ? 'Retry mic' : 'Unmute'}
      </button>}
      {status === 'active' && failure &&
        <button type="button" disabled={busy||phase==='Reconnecting…'||!navigator.onLine} onClick={() => setRetry(value => value + 1)}>Retry audio</button>}
      {!relayAvailable&&status==='active'&&<span className={styles.detail} role="status">Direct audio only · relay is not configured</span>}
      {compact&&(!simple||!!failure||!!speaker||micState==='error'||learners.some(l=>l.needsHelp))&&<button type="button" aria-expanded={audioDetails} title={failure||"Audio settings and speaking requests"} onClick={()=>setAudioDetails(v=>!v)}>{failure?"Audio issue":learners.some(l=>l.needsHelp)?"Audio · requests":"Audio settings"}</button>}
    </div>
    <audio ref={playerRef} autoPlay hidden />
    {soundBlocked && compact && <button type="button" onClick={()=>void playerRef.current?.play().then(()=>setSoundBlocked(false),()=>setSoundBlocked(true))}>Enable sound</button>}
    <div className={styles.audioDetails} hidden={compact&&!audioDetails}>
    {teacher&&enabled&&status==='active'&&<label className={styles.listenVolume}>Listening volume <input type="range" min={0} max={100} step={5} value={listenVolume} onChange={e=>setListenVolume(Number(e.target.value))} aria-label="Local listening volume"/><output>{listenVolume}%</output></label>}
    {allowed&&audioInputs.length>1&&<label className={styles.audioInput}>Microphone<select aria-label="Microphone device" value={selectedAudioInput} onChange={event=>void chooseAudioInput(event.target.value)}>{audioInputs.map((device,index)=><option key={device.deviceId||index} value={device.deviceId}>{device.label}</option>)}</select></label>}
    {soundBlocked && !compact && <button type="button" onClick={() => void playerRef.current?.play().then(
      () => setSoundBlocked(false), () => setSoundBlocked(true),
    )}>Enable sound</button>}
    {teacher && admitted && <div className={styles.requests}>
      <span>Learners on audio: {connectedIds.length}</span>
      {learners.filter(learner => learner.needsHelp && connectedIds.includes(learner.studentId)).map(learner =>
        <button key={learner.studentId} type="button" disabled={busy} onClick={() => void controls.current?.('allow', learner.studentId)}>
          <Hand size={15} aria-hidden="true" /> Allow {learner.name} to speak
        </button>)}
      {speaker && <button type="button" disabled={busy} onClick={() => void controls.current?.('revoke', speaker)}>
        End speaking turn
      </button>}
    </div>}
    {!teacher && connectedIds.length > 0 && !allowed && <div className={styles.detail}>Listening · Raise your hand to speak</div>}
    {failure && <span role="alert">{failure}</span>}
    {micState === 'error' && <span role="alert">Microphone unavailable. Check browser permission.</span>}
    </div>
  </section>
}
