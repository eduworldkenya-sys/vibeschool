'use client'

import {useState,type FormEvent} from 'react'

export default function AgeConfirmationForm({confirmAge}:{confirmAge:(data:FormData)=>Promise<string|null>}){
  const [error,setError]=useState<string|null>(null)
  const [busy,setBusy]=useState(false)
  const submit=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault()
    if(busy)return
    const data=new FormData(event.currentTarget)
    setError(null)
    setBusy(true)
    try {
      const result=await confirmAge(data)
      if(typeof result==='string')setError(result)
    } catch {
      setError('Could not confirm classroom eligibility. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return <form onSubmit={submit}>
    <label><input type="checkbox" name="adult" value="yes" required/> I am 18 years old or older.</label>
    {error&&<p role="alert">{error}</p>}
    <p><button type="submit" disabled={busy}>{busy?'Confirming…':'Confirm and continue'}</button></p>
  </form>
}
