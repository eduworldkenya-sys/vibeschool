'use client'

import { useEffect, useState } from 'react'
type Status={status:string;verified:boolean;requestedAt:string|null;decidedAt:string|null;reason:string|null}
const path='/api/onlineteacherv3/adult-verification'
const labels:Record<string,string>={unverified:'Not verified',pending:'Pending independent review',verified:'Verified adult',rejected:'Not approved',withdrawn:'Withdrawn',revoked:'Verification revoked'}
export default function AdultVerificationPage(){
 const [status,setStatus]=useState<Status|null>(null),[account,setAccount]=useState(''),[attested,setAttested]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState('')
 async function load(action?:'request'|'withdraw'){
  setBusy(true);setError('')
  try{
   const response=await fetch(path,action?{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,expectedId:account,attested})}:{credentials:'same-origin',cache:'no-store'})
   const body=await response.json()
   if(!response.ok)throw new Error(body.error||'Verification unavailable.')
   setStatus(body.data);setAccount(body.accountId);setAttested(false)
  }catch(e){setError(e instanceof Error?e.message:'Verification unavailable.');setStatus(null);setAccount('')}
  finally{setBusy(false)}
 }
 useEffect(()=>{void load()},[])
 return <main style={{maxWidth:640,margin:'auto',padding:24,lineHeight:1.6}}>
  <a href="/onlineteacherv3">Back to VibeSchool</a><h1>Adult account verification</h1>
  <p>Some professional features require independent confirmation that you are at least 18. Requesting verification does not unlock those features.</p>
  <p>Do not upload identity documents, ID numbers or dates of birth here. An authorized HQ reviewer must independently examine genuine evidence through a restricted review process.</p>
  {busy&&<p role="status">Checking verification…</p>}
  {error&&<p role="alert">{error}</p>}
  {status&&<section style={{border:'1px solid #8886',padding:20,borderRadius:12}}>
   <h2>{labels[status.status]||'Not verified'}</h2>
   {status.reason&&<p>Reason: {status.reason.replace(/_/g,' ')}</p>}
   {status.status==='pending'?<><p>Await an independent HQ review. Arrange a secure evidence review with HQ; do not send documents in public chat.</p><button disabled={busy} onClick={()=>void load('withdraw')}>Withdraw request</button></>:!status.verified?<><label><input type="checkbox" checked={attested} disabled={busy} onChange={e=>setAttested(e.target.checked)}/> I am at least 18 and request independent verification.</label><p><button disabled={busy||!attested||!account} onClick={()=>void load('request')}>Request verification</button></p><small>After rejection, withdrawal or revocation, wait at least 24 hours before requesting again.</small></>:<p>Verification can be revoked. Other identity, role, privacy and feature restrictions still apply.</p>}
  </section>}
  <p><button disabled={busy} onClick={()=>void load()}>Refresh status</button></p>
 </main>
}
