'use client'

import type {ViberVoicePanel} from './ViberVoicePanel'
import {MeshLiveVoice} from './MeshLiveVoice'

type Learner={studentId:string;name:string;needsHelp:boolean}
type Props={
  roomId:string
  classId:string|null
  teacher:boolean
  enabled:boolean
  status:'active'|'paused'|'ended'
  learners:Learner[]
  onVoicePanel?:(value:ViberVoicePanel|null)=>void
  compact?:boolean
  simple?:boolean
  onAcknowledge:(studentId:string)=>Promise<void>
}

// Every mounted classroom audio control uses the canonical VibeMesh engine.
// No alternate transport or local simulated participant state is offered.
export function LiveVoice(props:Props){
  const meshEnabled=props.enabled&&process.env.NEXT_PUBLIC_VIBE_LIVE_MESH_PILOT_ENABLED!=='false'
  return <MeshLiveVoice roomId={props.roomId} classId={props.classId} teacher={props.teacher}
    enabled={meshEnabled} status={props.status} learners={props.learners}
    onVoicePanel={props.onVoicePanel} compact={props.compact} simple={props.simple}/>
}
