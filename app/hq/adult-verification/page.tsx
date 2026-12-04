'use client'

import { useEffect, useState } from 'react'
import { hqSupabase } from '@/lib/hq/supabase'
type Row={id:string;name:string;username:string;status:string;requestedAt:string|null;decidedAt:string|null;reason:string|null}
type Decision='approve'|'reject'|'revoke'
const path='/api/hq/adult-verification'
const reasons:Record<string,string>={insufficient_evidence:'Insufficient evidence',identity_mismatch:'Identity mismatch',underage:'Under 18',verification_invalid:'Verification invalid',safety_concern:'Safety concern',other:'Other'}
export default function HQAdultVerificationPage(){
 const [rows,setRows]=useState<Row[]>([]),[filter,setFilter]=useState('pending'),[offset,setOffset]=useState(0),[busy,setBusy]=useState(true),[error,setError]=useState(''),[selected,setSelected]=useState<Row|null>(null),[action,setAction]=useState<Decision>('approve'),[birthdate,setBirthdate]=useState(''),[reference,setReference]=useState(''),[reason,setReason]=useState(''),[confirm,setConfirm]=useState(false)
 async function request(query='',body?:object){
  const {data:{session}}=await hqSupabase.auth.getSession()
  if(!session)throw new Error('Sign in to HQ.')
  const res=await fetch(path+query,{cache:'no-store',headers:{Authorization:'Bearer '+session.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})})
  const result=await res.json()
  if(!res.ok)throw new Error(result.error||'Verification unavailable.')
  return result.data
 }
 function clear(){setSelected(null);setBirthdate('');setReference('');setReason('');setConfirm(false)}
 useEffect(()=>{
  let active=true
  setBusy(true);setRows([]);setError('');clear()
  void request('?status='+encodeURIComponent(filter)+'&offset='+offset).then(data=>{if(active)setRows(Array.isArray(data)?data:[])}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Verification unavailable.')}).finally(()=>{if(active)setBusy(false)})
  return ()=>{active=false}
 },[filter,offset])
 function select(row:Row,next:Decision){clear();setSelected(row);setAction(next)}
 async function decide(){
  if(!selected||!confirm||busy)return
  setBusy(true);setError('')
  try{
   await request('',{target:selected.id,action,confirm:true,...(action==='approve'?{birthdate,reference}:{reason})})
   clear();setRows(await request('?status='+encodeURIComponent(filter)+'&offset='+offset))
  }catch(e){setError(e instanceof Error?e.message:'Decision unavailable.');clear()}
  finally{setBusy(false)}
 }
 return <main style={{maxWidth:960,margin:'auto',padding:24,lineHeight:1.6}}>
  <a href="/hq/security">Back to security</a><h1>Adult verification review</h1>
  <p>Authorized independent review only. Match the person and account against genuine age evidence before approval. Do not collect or paste ID images, ID numbers, document URLs or other sensitive evidence into this screen. Use a restricted HQ case reference. Self-review is prohibited.</p>
  <label>Queue <select value={filter} disabled={busy} onChange={e=>{setOffset(0);setFilter(e.target.value)}}>{['pending','verified','rejected','revoked','withdrawn'].map(s=><option key={s}>{s}</option>)}</select></label>
  {busy&&<p role="status">Loading…</p>}
  {error&&<p role="alert">{error}</p>}
  {!busy&&!error&&!rows.length&&<p>No accounts in this queue.</p>}
  {rows.map(row=><section key={row.id} style={{border:'1px solid #8886',padding:16,marginTop:12,borderRadius:10}}>
   <strong>{row.name||'Account'}</strong> {row.username&&<span>@{row.username}</span>}<p><small>Account: {row.id}</small></p><p>{row.status}</p>
   {row.status==='pending'&&<><button disabled={busy} onClick={()=>select(row,'approve')}>Review approval</button>{' '}<button disabled={busy} onClick={()=>select(row,'reject')}>Reject</button></>}
   {row.status==='verified'&&<button disabled={busy} onClick={()=>select(row,'revoke')}>Revoke</button>}
  </section>)}
  <p><button disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous</button>{' '}<button disabled={busy||rows.length!==50} onClick={()=>setOffset(offset+50)}>Next</button></p>
  {selected&&<section style={{border:'1px solid #8886',padding:20,borderRadius:12}}>
   <h2>{action} {selected.name||selected.username||selected.id}</h2>
   {action==='approve'?<><p><label>Independently verified date of birth <input autoComplete="off" type="date" value={birthdate} onChange={e=>setBirthdate(e.target.value)}/></label></p><p><label>Restricted HQ case reference <input autoComplete="off" placeholder="HQ-opaque-case-reference" value={reference} maxLength={83} onChange={e=>setReference(e.target.value)}/></label></p></>:<label>Reason <select value={reason} onChange={e=>setReason(e.target.value)}><option value="">Select reason</option>{(action==='reject'?['insufficient_evidence','identity_mismatch','underage','other']:['verification_invalid','safety_concern','other']).map(k=><option value={k} key={k}>{reasons[k]}</option>)}</select></label>}
   <p><label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> {action==='approve'?'I independently inspected genuine evidence, matched this account, confirmed adulthood and recorded a restricted HQ case.':'I am authorized to make this independent decision.'}</label></p>
   <button disabled={busy||!confirm||(action==='approve'?(!birthdate||!/^HQ-[A-Za-z0-9_-]{12,80}$/.test(reference)):!reason)} onClick={()=>void decide()}>Confirm {action}</button>{' '}<button disabled={busy} onClick={clear}>Cancel</button>
  </section>}
 </main>
}
