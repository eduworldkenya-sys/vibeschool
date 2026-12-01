'use client'
import {useEffect,useState} from 'react'
import {type ParticipantSignal} from '@/lib/vibe-intelligence/adaptive'
import {liveFeedback,type ScoredActivity} from '@/lib/vibe-intelligence/liveFeedback'
import {liveResponseOutcome} from '@/lib/live/learnerActivity'
import type {Profile} from '@/lib/vibe-intelligence/engine'
/** Host-only, private lesson flow. No intelligence branding or automatic room actions. */
export default function AdaptiveTeachingCue({participants,activity,online,profile}:{participants:readonly ParticipantSignal[];activity:ScoredActivity|null;online:boolean;profile:Profile}){
 const [elapsed,setElapsed]=useState({id:'',ms:0})
 const id=activity?.id??''
 useEffect(()=>{if(!id||!online||!profile.enabled)return;const started=Date.now();setElapsed({id,ms:0});const timer=setInterval(()=>setElapsed({id,ms:Date.now()-started}),5000);return()=>clearInterval(timer)},[id,online,profile.enabled])
 if(!profile.enabled||!online)return null
 const cue=liveFeedback(participants,activity,online,elapsed.id===id?elapsed.ms:0,liveResponseOutcome)
 return cue?<p role="status">{cue.text}</p>:null
}
