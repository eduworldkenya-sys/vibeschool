'use client'
import {useState,type ButtonHTMLAttributes,type KeyboardEvent} from 'react'
import styles from './ClassroomIconButton.module.css'

type Props=Omit<ButtonHTMLAttributes<HTMLButtonElement>,'aria-label'> & {label:string}
export default function ClassroomIconButton({label,children,className,onKeyDown,onPointerEnter,onPointerLeave,onFocus,onBlur,...props}:Props){
  const [dismissed,setDismissed]=useState(false)
  function key(e:KeyboardEvent<HTMLButtonElement>){
    if(e.key==='Escape'&&!dismissed&&(e.currentTarget.matches(':hover')||e.currentTarget.matches(':focus-visible'))){e.stopPropagation();setDismissed(true);return}
    onKeyDown?.(e)
  }
  return <button {...props} aria-label={label} className={[className,styles.icon].filter(Boolean).join(' ')} data-tooltip-dismissed={dismissed} onKeyDown={key} onPointerEnter={e=>{setDismissed(false);onPointerEnter?.(e)}} onPointerLeave={e=>{setDismissed(false);onPointerLeave?.(e)}} onFocus={e=>{setDismissed(false);onFocus?.(e)}} onBlur={e=>{setDismissed(false);onBlur?.(e)}}>
    {children}<span className={styles.tooltip} aria-hidden="true">{label}</span>
  </button>
}
