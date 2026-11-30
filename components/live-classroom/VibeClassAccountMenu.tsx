'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronRight, Eye, EyeOff, Lock, LogOut, Shield, UserRound, Video, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import styles from './VibeClassAccountMenu.module.css'

const HOME='/onlineteacherv1'
type Mode='login'|'signup'|'join'|'account'|'edit'|'reset'|'newPassword'
export type AccountRequest={mode:Mode;destination?:string}
type Account={id:string;name:string;email:string}
const roomPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function joinDestination(input:string):string|null{
  const code=input.trim()
  if(roomPattern.test(code))return HOME+'/join?room='+encodeURIComponent(code)
  try {
    const url=new URL(code,window.location.origin)
    const room=url.searchParams.get('room')||''
    if(url.origin!==window.location.origin||url.pathname!==HOME+'/join'||!roomPattern.test(room))return null
    return HOME+'/join?room='+encodeURIComponent(room)
  }catch{return null}
}
function callback(intent:'signin'|'signup'|'recovery',destination:string){
  const url=new URL('/auth/callback',window.location.origin)
  url.searchParams.set('intent',intent);url.searchParams.set('next',destination)
  return url.href
}

export default function VibeClassAccountMenu({request,signedIn=false,defaultDestination=HOME}:{request?:AccountRequest;signedIn?:boolean;defaultDestination?:string}){
  const [account,setAccount]=useState<Account|null>(null)
  const [mode,setMode]=useState<Mode>('login')
  const [destination,setDestination]=useState(HOME)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [showPassword,setShowPassword]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const trigger=useRef<HTMLElement|null>(null)
  function open(next:Mode,target=defaultDestination){
    if(!dialog.current?.open)trigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null
    setMode(next);setDestination(target);setError('');setNotice('');setShowPassword(false)
    if(!dialog.current?.open)dialog.current?.showModal()
  }
  useEffect(()=>{
    let active=true
    async function load(){
      const {data:{user},error:authError}=await supabase.auth.getUser()
      if(authError||!user||!active)return
      const {data}=await supabase.from('profiles').select('full_name').eq('id',user.id).maybeSingle()
      if(!active)return
      setAccount({id:user.id,name:data?.full_name?.trim()||user.email?.split('@')[0]||'Your account',email:user.email||''})
    }
    void load().catch(()=>{})
    return()=>{active=false}
  },[])
  useEffect(()=>{if(request)open(request.mode,request.destination)},[request])
  async function authenticated(){
    const {data:{user},error:authError}=await supabase.auth.getUser()
    const {data:access,error:accessError}=await supabase.rpc('get_my_auth_access_state')
    const reason=access&&'reason_code' in access?access.reason_code:null
    const blocked=reason==='PROFILE_MISSING'||reason==='ADMIN_MEMBERSHIP_MISSING'||reason==='AMBIGUOUS_LEARNER_IDENTITY'||reason==='ACCOUNT_ANONYMIZED'||reason==='ACCOUNT_NOT_ACTIVE'
    if(authError||!user?.email_confirmed_at||accessError||!access||access.account_status!=='active'||access.is_anonymized||blocked||(!access.role&&reason!=='ROLE_UNCLAIMED')){
      await supabase.auth.signOut()
      throw new Error('Your account could not be verified. Check your email or contact support.')
    }
    window.location.assign(destination)
  }
  async function google(){
    if(busy)return
    setBusy(true);setError('')
    try{
      const {error:providerError}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:callback(mode==='signup'?'signup':'signin',destination)}})
      if(providerError)throw new Error('Google sign-in could not be started. Try again.')
    }catch(e){setError(e instanceof Error?e.message:'Could not sign in.');setBusy(false)}
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(busy)return
    const form=new FormData(event.currentTarget)
    const email=String(form.get('email')||'').trim()
    const password=String(form.get('password')||'')
    setBusy(true);setError('');setNotice('')
    try{
      if(mode==='join'){
        const target=joinDestination(String(form.get('room')||''))
        if(!target)throw new Error('Enter a valid VibeClass invitation link or room ID.')
        if(signedIn||account)window.location.assign(target)
        else open('login',target)
      }else if(mode==='login'){
        const {error:signInError}=await supabase.auth.signInWithPassword({email,password})
        if(signInError)throw new Error('Could not sign in. Check your email and password.')
        await authenticated()
      }else if(mode==='signup'){
        const name=String(form.get('name')||'').trim()
        if(!name)throw new Error('Enter your display name.')
        const {data,error:signUpError}=await supabase.auth.signUp({email,password,options:{data:{full_name:name},emailRedirectTo:callback('signup',destination)}})
        if(signUpError)throw new Error('Could not create your account. Try again or log in.')
        if(data.session)await authenticated()
        else setNotice('Check your email for a verification link, then return to VibeClass.')
      }else if(mode==='reset'){
        const {error:resetError}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:callback('recovery',HOME)})
        if(resetError)throw new Error('Could not request a reset link. Try again.')
        setNotice('If your email is registered, a recovery link will be sent.')
      }else if(mode==='newPassword'){
        if(password!==String(form.get('confirm')||''))throw new Error('Passwords do not match.')
        const {error:updateError}=await supabase.auth.updateUser({password})
        if(updateError)throw new Error('Could not change password. Request a fresh recovery link.')
        await logout(true)
      }else if(mode==='edit'&&account){
        const name=String(form.get('name')||'').trim()
        if(!name)throw new Error('Enter your display name.')
        const {data:{user}}=await supabase.auth.getUser()
        if(!user||user.id!==account.id)throw new Error('Your session changed. Sign in again.')
        const {data,error:profileError}=await supabase.from('profiles').update({full_name:name}).eq('id',user.id).select('full_name').single()
        if(profileError||!data)throw new Error('Could not save your profile.')
        setAccount({...account,name:data.full_name||name});open('account')
      }
    }catch(e){setError(e instanceof Error?e.message:'Something went wrong. Try again.')}
    finally{setBusy(false)}
  }
  async function logout(recovery=false){
    if(busy&&!recovery)return
    setBusy(true);setError('')
    try{
      const response=await fetch('/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store'})
      if(!response.ok||!(await response.json()).ok)throw new Error('logout_failed')
      window.location.replace(HOME)
    }catch{setError('Could not log out. Try again.');setBusy(false)}
  }
  const auth=mode==='login'||mode==='signup'
  const title={login:'Welcome back',signup:'Create your account',join:'Join a class',account:'Your account',edit:'Edit profile',reset:'Reset password',newPassword:'Choose a new password'}[mode]
  const passwordField=<label className={styles.field}>Password<span className={styles.pass}><input name="password" type={showPassword?'text':'password'} autoComplete={mode==='login'?'current-password':'new-password'} minLength={mode==='login'?undefined:8} required placeholder={mode==='login'?'Your password':'At least 8 characters'}/><button type="button" className={styles.eye} aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></span></label>
  return <>
    <div className={styles.headerActions}>{account?<button className={styles.avatar} type="button" aria-label="Your account" onClick={()=>open('account')}>{account.name.charAt(0).toUpperCase()}</button>:!signedIn?<><button type="button" className={styles.top} onClick={()=>open('login')}>Log in</button><button type="button" className={styles.signup} onClick={()=>open('signup')}>Sign up</button></>:null}</div>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="vibeclass-account-title" onClose={()=>trigger.current?.focus()} onCancel={event=>{if(busy)event.preventDefault()}} onClick={event=>{if(event.target===event.currentTarget&&!busy)dialog.current?.close()}}>
      <div className={styles.content}>
        <button className={styles.close} type="button" aria-label="Close account" disabled={busy} onClick={()=>dialog.current?.close()}><X size={20}/></button>
        <div className={styles.lockup}><Video size={24}/> VibeSchool · VibeClass</div>
        <h1 id="vibeclass-account-title">{title}</h1>
        {auth&&<><p className={styles.muted}>{mode==='signup'?'One account to teach and learn.':'Sign in to continue to VibeClass.'}</p><button className={styles.outline} type="button" disabled={busy} onClick={()=>void google()}><svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.2 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.5a12 12 0 0 1 0-7.1v-5.3H5.8a20 20 0 0 0 0 17.7Z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3l5.9-5.9A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12Z"/></svg>Continue with Google</button><div className={styles.divider}>or continue with email</div></>}
        {mode==='account'&&account?<><div className={styles.profile}><span className={styles.initial}>{account.name.charAt(0).toUpperCase()}</span><div><strong>{account.name}</strong><small>{account.email}</small></div></div><p className={styles.muted}>One account to teach and learn.</p><button className={styles.setting} onClick={()=>open('edit')}><UserRound size={20}/>Edit profile <ChevronRight size={17}/></button><a className={styles.setting} href="/onlineteacherv1?marketplace=1"><UserRound size={20}/>My VibeTutor profile <ChevronRight size={17}/></a><button className={styles.setting} onClick={()=>open('reset')}><Lock size={20}/>Password and security <ChevronRight size={17}/></button><a className={styles.setting} href="/legal/privacy" target="_blank" rel="noopener noreferrer"><Shield size={20}/>Privacy and safety <ChevronRight size={17}/></a><button className={styles.logout} disabled={busy} onClick={()=>void logout()}><LogOut size={20}/>Log out <ChevronRight size={17}/></button></>:<form key={mode} onSubmit={event=>void submit(event)}>
          {(mode==='signup'||mode==='edit')&&<label className={styles.field}>Display name<input name="name" autoComplete="name" required maxLength={60} defaultValue={mode==='edit'?account?.name:undefined} placeholder="Your name"/></label>}
          {(auth||mode==='reset')&&<label className={styles.field}>Email address<input name="email" type="email" autoComplete="email" required defaultValue={mode==='reset'?account?.email:undefined} placeholder="you@example.com"/></label>}
          {(auth||mode==='newPassword')&&passwordField}
          {mode==='newPassword'&&<label className={styles.field}>Confirm password<input name="confirm" type="password" required minLength={8} autoComplete="new-password"/></label>}
          {mode==='join'&&<><p className={styles.muted}>Enter the invitation link shared with you.</p><label className={styles.field}>Class link or room ID<input name="room" required maxLength={500} placeholder="Paste invitation or enter room ID"/></label><button className={styles.link} type="button" onClick={()=>{const target=HOME+'/join';if(signedIn||account)window.location.assign(target);else open('login',target)}}>Browse live classes</button></>}
          {mode==='signup'&&<label className={styles.check}><input type="checkbox" required/> I accept the <a href="/legal/terms" target="_blank" rel="noopener noreferrer">Terms</a> and <a href="/legal/privacy" target="_blank" rel="noopener noreferrer">Privacy Notice</a>.</label>}
          {mode==='login'&&<div className={styles.forgot}><button type="button" className={styles.link} onClick={()=>open('reset',destination)}>Forgot password?</button></div>}
          <button className={styles.primary} disabled={busy} type="submit">{busy?'Please wait…':{login:'Log in',signup:'Create account',join:'Continue',edit:'Save changes',reset:'Send reset link',newPassword:'Save password',account:'Continue'}[mode]}</button>
        </form>}
        {auth&&<p className={styles.switch}>{mode==='signup'?'Already have an account?':'New to VibeSchool?'} <button className={styles.link} type="button" disabled={busy} onClick={()=>open(mode==='signup'?'login':'signup',destination)}>{mode==='signup'?'Log in':'Sign up'}</button></p>}
        {(mode==='edit'||mode==='reset')&&<p className={styles.switch}><button className={styles.link} type="button" disabled={busy} onClick={()=>open(account?'account':'login',destination)}>Back</button></p>}
        {notice&&<p className={styles.notice} role="status">{notice}</p>}
        {error&&<p className={styles.error} role="alert">{error}</p>}
      </div>
    </dialog>
  </>
}
