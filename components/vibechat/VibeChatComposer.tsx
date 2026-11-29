'use client'

import type {FormEvent,KeyboardEvent} from 'react'
import {Send} from 'lucide-react'
import styles from './VibeChat.module.css'

type Props={body:string;onChange:(body:string)=>void;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;onBlur?:()=>void;disabled?:boolean;sending?:boolean;placeholder?:string;label?:string;maxLength?:number;sendLabel?:string}
export default function VibeChatComposer({body,onChange,onSubmit,onBlur,disabled=false,sending=false,placeholder='Write a message',label='Message',maxLength=1500,sendLabel='Send message'}:Props){
  function keyDown(event:KeyboardEvent<HTMLTextAreaElement>){
    if(event.key!=='Enter'||event.shiftKey||event.altKey||event.ctrlKey||event.metaKey||event.nativeEvent.isComposing||event.keyCode===229||!window.matchMedia('(min-width: 768px) and (pointer: fine)').matches)return
    event.preventDefault()
    if(!disabled&&!sending&&body.trim())event.currentTarget.form?.requestSubmit()
  }
  return <form className={styles.compose} onSubmit={onSubmit}>
    <textarea aria-label={label} value={body} maxLength={maxLength} rows={2} onChange={e=>onChange(e.target.value)} onKeyDown={keyDown} onBlur={onBlur} placeholder={placeholder} disabled={disabled} required/>
    <button type="submit" className={styles.primary} disabled={disabled||sending||!body.trim()} aria-label={sendLabel} title={sendLabel}><Send size={18} aria-hidden/></button>
  </form>
}
