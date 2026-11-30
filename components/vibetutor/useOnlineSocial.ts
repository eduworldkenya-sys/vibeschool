'use client'
import {useEffect,useState} from 'react'
import {supabase} from '@/lib/supabase'
type Notice={id:string;title:string;hostName:string}
const endpoint='/api/onlineteacherv1/marketplace/social'
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function validNotice(n:unknown):n is Notice{
 if(!n||typeof n!=='object')return false
 const v=n as Partial<Notice>
 return typeof v.id==='string'&&uuid.test(v.id)&&typeof v.title==='string'&&typeof v.hostName==='string'
}
export function useOnlineSocial(enabled:boolean,signedIn:boolean){
 const [following,setFollowing]=useState<string[]>([])
 const [notices,setNotices]=useState<Notice[]>([])
 const [dismissed,setDismissed]=useState<string[]>([])
 const [error,setError]=useState('')
 const [ready,setReady]=useState(false)
 const [busy,setBusy]=useState(false)
 const [refresh,setRefresh]=useState(0)
 useEffect(()=>{
  setFollowing([]);setNotices([]);setReady(false);setDismissed([]);setError('')
  if(!enabled||!signedIn)return
  let active=true,running=false,owner:string|null=null
  let timer:number|undefined
  async function load(){
   if(!active||running)return
   if(document.visibilityState==='hidden'||!navigator.onLine){timer=window.setTimeout(load,15000);return}
   running=true
   try{
    const auth=await supabase.auth.getUser()
    if(!auth.data.user||auth.error)throw Error('Sign in again.')
    const current=auth.data.user.id
    if(owner!==null&&owner!==current){setFollowing([]);setNotices([]);setDismissed([])}
    owner=current
    const response=await fetch(endpoint,{cache:'no-store'})
    const body=await response.json()
    if(!response.ok||!Array.isArray(body.following)||!Array.isArray(body.notices))throw Error(body.error||'Following unavailable.')
    const check=await supabase.auth.getUser()
    if(!active||check.data.user?.id!==current)return
    setFollowing(body.following.filter((x:unknown)=>typeof x==='string'&&uuid.test(x)))
    setNotices(body.notices.filter(validNotice))
    setReady(true);setError('')
   }catch{if(active){setFollowing([]);setNotices([]);setReady(false);setError('Following could not be loaded.')}}
   finally{running=false;if(active)timer=window.setTimeout(load,15000)}
  }
  void load()
  const wake=()=>{if(timer!==undefined)window.clearTimeout(timer);void load()}
  document.addEventListener('visibilitychange',wake);window.addEventListener('online',wake)
  return()=>{active=false;if(timer!==undefined)window.clearTimeout(timer);document.removeEventListener('visibilitychange',wake);window.removeEventListener('online',wake)}
 },[enabled,signedIn,refresh])
 async function toggle(id:string){
  if(!ready||busy)return
  setBusy(true);setError('')
  try{
   const action=following.includes(id)?'unfollow':'follow'
   const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,action})})
   const body=await res.json()
   if(!res.ok)throw Error(body.error||'Could not update following.')
   setFollowing(old=>body.following?[...new Set([...old,id])]:old.filter(x=>x!==id))
   setRefresh(n=>n+1)
  }catch(e){setError(e instanceof Error?e.message:'Could not update following.')}
  finally{setBusy(false)}
 }
 return {following,notices:notices.filter(n=>!dismissed.includes(n.id)),ready,busy,error,toggle,dismiss:(id:string)=>setDismissed(old=>[...old,id])}
}
