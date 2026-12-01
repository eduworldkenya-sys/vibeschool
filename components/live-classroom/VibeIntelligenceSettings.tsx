'use client'
import { useState } from 'react'
import { type Format, type Profile } from '@/lib/vibe-intelligence/engine'
import type { Action } from '@/lib/vibe-intelligence/validation'
export default function VibeIntelligenceSettings({profile,busy,error,update}:{profile:Profile;busy:boolean;error:string;update:(a:Action)=>Promise<boolean>}){
 const [enabled,setEnabled]=useState(profile.enabled)
 const [topics,setTopics]=useState(profile.interests.map(x=>x.topic).join(', '))
 const [format,setFormat]=useState<Format>(profile.teachingFormat)
 const [level,setLevel]=useState<Profile['learningLevel']>(profile.learningLevel)
 const [language,setLanguage]=useState(profile.language)
 const [notice,setNotice]=useState('')
 return <form style={{display:'grid',gap:10,maxWidth:520,padding:16}} onSubmit={async e=>{e.preventDefault();setNotice('');const ok=await update({action:'preferences',enabled,topics:topics.split(',').map(x=>x.trim()).filter(Boolean).slice(0,12),teachingFormat:format,learningLevel:level,language});if(ok){if(!enabled)setTopics('');setNotice('Preferences saved.')}}}>
  <label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Personalize my experience</label>
  <p>Optional. Selected interests, deliberate teaching-tool choices and supported learning checks can help tailor your experience. Raw searches, answers, chat and recordings are not stored by this feature. Avoid entering private or sensitive information. Turning this off clears learned interests, tool history and learning evidence.</p>
  <label>Topics (up to 12, separated by commas)<input style={{display:'block',width:'100%'}} disabled={!enabled} value={topics} maxLength={600} onChange={e=>setTopics(e.target.value)} placeholder="Photography, mathematics, business"/></label>
  <label>Teaching format <select value={format} onChange={e=>setFormat(e.target.value as Format)}><option value="mixed">Any</option><option value="slides">Slides</option><option value="whiteboard">Whiteboard</option><option value="discussion">Discussion</option></select></label>
  <label>Preferred learning level <select value={level} onChange={e=>setLevel(e.target.value as Profile['learningLevel'])}><option value="any">Any level</option><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></label>
  <label>Preferred language <input value={language} maxLength={35} onChange={e=>setLanguage(e.target.value)}/></label>
  <div style={{display:'flex',gap:12,flexWrap:'wrap'}}><button disabled={busy} type="submit">Save preferences</button><button disabled={busy} type="button" onClick={async()=>{setNotice('');if(await update({action:'reset'})){setEnabled(false);setTopics('');setFormat('mixed');setLevel('any');setLanguage('');setNotice('Personalization reset.')}}}>Clear preferences and history</button></div>
  <p role="status">{error||notice}</p>
 </form>
}
