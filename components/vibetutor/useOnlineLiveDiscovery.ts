'use client'

import {useEffect,useState} from 'react'
import {supabase} from '@/lib/supabase'
import {onlineLiveRooms,type OnlineLiveRoom} from './OnlineLiveDiscovery'

export type LiveDiscoveryStatus='loading'|'signed-out'|'ready'|'unavailable'

// Both Online entrypoints use the same authorized room list. Do not subscribe
// to raw room changes: their payloads may contain non-public information.
export function useOnlineLiveDiscovery(enabled=true){
 const [rooms,setRooms]=useState<OnlineLiveRoom[]>([])
 const [status,setStatus]=useState<LiveDiscoveryStatus>('loading')
 const [attempt,setAttempt]=useState(0)
 useEffect(()=>{
  if(!enabled)return
  let active=true
  let running=false
  setRooms([]);setStatus('loading')
  async function refresh(){
   if(!active||running||document.visibilityState==='hidden')return
   running=true
   try{
    const {data:{user},error}=await supabase.auth.getUser()
    if(!active)return
    if(!user){setRooms([]);setStatus('signed-out');return}
    if(error)throw error
    const response=await supabase.rpc('vibe_live_command',{p_action:'list',p_class_id:null,p_session_id:null,p_version:null,p_payload:{host:false}})
    if(response.error)throw response.error
    const next=onlineLiveRooms(response.data)
    if(active){setRooms(next);setStatus('ready')}
   }catch{if(active){setRooms([]);setStatus('unavailable')}}
   finally{running=false}
  }
  void refresh()
  const timer=window.setInterval(()=>void refresh(),15000)
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh()}
  document.addEventListener('visibilitychange',onVisible)
  window.addEventListener('online',onVisible)
  return()=>{active=false;window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('online',onVisible)}
 },[enabled,attempt])
 return {rooms,status,retry:()=>setAttempt(x=>x+1)}
}
