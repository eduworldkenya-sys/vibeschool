'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { defaults, matchedTopics, type Profile, type Signal } from './engine'
import type { Action } from './validation'
import {parseProfile} from './profile'
import {shouldLoadProfile} from './loadPolicy'
const endpoint='/api/onlineteacherv1/intelligence'
export function useIntelligence(enabled=true) {
 const [profile,setProfile]=useState<Profile>(defaults)
 const [available,setAvailable]=useState(false)
 const [accountId,setAccountId]=useState<string|null>(null)
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const generation=useRef(0), pending=useRef(false), loading=useRef(false), identity=useRef<string|null>(null)
 useEffect(()=>{
  if(!enabled){identity.current=null;loading.current=false;generation.current++;setProfile(defaults);setAvailable(false);setAccountId(null);setBusy(false);setError('');return}
  let active=true
  async function load(id:string|null,refresh=false){
   if(!active||!shouldLoadProfile(identity.current,id,refresh,pending.current,loading.current))return
   identity.current=id;const g=++generation.current;pending.current=false;setBusy(false);setProfile(defaults);setAvailable(false);setAccountId(null);setError('')
   loading.current=!!id
   if(!id)return
   try{const res=await fetch(endpoint,{cache:'no-store',headers:{'X-Vibe-Account':id}});if(!res.ok)return;const body=await res.json();if(active&&g===generation.current&&body.accountId===id){
   // Refresh from canonical assessments only when opted in. No raw answers
   // or client-provided scores travel through this request.
   let result=body
   if(body.profile?.enabled&&active&&g===generation.current){try{const sync=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Vibe-Account':id},body:JSON.stringify({action:'sync'})});if(sync.ok){const next=await sync.json();if(next.accountId===id)result=next}}catch{/* keep current profile */}}
   const parsed=parseProfile(result.profile)
   if(active&&g===generation.current&&result.accountId===id&&parsed){setProfile(parsed);setAccountId(id);setAvailable(true)}
  }}catch{/* Discovery still works. */}finally{if(g===generation.current)loading.current=false}
  }
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{void load(session?.user.id??null)})
  const refresh=()=>{if(document.visibilityState==='visible'&&identity.current)void load(identity.current,true)}
  document.addEventListener('visibilitychange',refresh)
  window.addEventListener('focus',refresh)
  return()=>{active=false;generation.current++;identity.current=null;loading.current=false;subscription.unsubscribe();document.removeEventListener('visibilitychange',refresh);window.removeEventListener('focus',refresh)}
 },[enabled])
 const update=useCallback(async(action:Action)=>{
  if(!enabled||!available||pending.current||!identity.current)return false
  pending.current=true;setBusy(true);setError('');const g=generation.current;const account=identity.current
  try{const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Vibe-Account':account},body:JSON.stringify(action),keepalive:action.action==='signal'||action.action==='tool'});if(!response.ok)throw Error();const result=await response.json();if(g!==generation.current||result.accountId!==account)return false;const parsed=parseProfile(result.profile);if(!parsed)throw Error('Invalid profile');setProfile(parsed);return true}catch{if(g===generation.current&&action.action!=='signal'&&action.action!=='tool')setError('Could not save. Please try again.');return false}finally{if(g===generation.current){pending.current=false;setBusy(false)}}
 },[available,enabled])
 const signal=useCallback((kind:Signal,text:string)=>{const topics=matchedTopics(text,profile);if(topics.length)void update({action:'signal',kind,topics})},[profile,update])
 const rememberTool=useCallback((tool:'slides'|'whiteboard'|'discussion')=>{if(profile.enabled)void update({action:'tool',tool})},[profile.enabled,update])
 return {profile,available,accountId,busy,error,update,signal,rememberTool}
}
