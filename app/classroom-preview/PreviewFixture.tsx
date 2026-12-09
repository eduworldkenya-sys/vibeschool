'use client'
import {useState} from 'react'
import CanonicalClassroom,{type ClassroomAction,type ClassroomSlide} from '@/components/live-classroom/CanonicalClassroom'

type Mode='neutral'|'teacher'|'viber'
const deck:readonly (ClassroomSlide&{body:string;options?:readonly string[]})[]=[
 {id:'intro',title:'How does your heart move blood?',body:'The heart is a muscle that pumps blood. By the end of this lesson, you can name its four chambers and trace blood through the lungs and body.',aspect:'wide'},
 {id:'chambers',title:'The four chambers',body:'Right atrium → Right ventricle → Lungs → Left atrium → Left ventricle → Body',aspect:'portrait'},
 {id:'flow',title:'Trace one trip through the heart',body:'Blood returns from the body, travels through the lungs to collect oxygen, then flows from the heart to the rest of the body.',aspect:'wide'},
 {id:'check',title:'Quick check',body:'Which chamber pumps oxygenated blood to the body?',aspect:'wide',options:['Right atrium','Right ventricle','Left ventricle','Left atrium']}
]
const mockTools:readonly ClassroomAction[]=[{id:'pointer',icon:'↖',label:'Pointer'},{id:'spotlight',icon:'◎',label:'Spotlight'},{id:'draw',icon:'✎',label:'Draw'},{id:'canvas',icon:'▣',label:'Canvas'},{id:'note',icon:'▤',label:'Note'}]

// Review adapter only. Role toggles never change actual account privileges,
// connect to a session, request a microphone or send network commands.
export default function PreviewFixture(){
 const [mode,setMode]=useState<Mode>('neutral'),[index,setIndex]=useState(0),[explore,setExplore]=useState(false),[answer,setAnswer]=useState<string|null>(null)
 const [tab,setTab]=useState<'Chat'|'Questions'|'Notes'>('Chat')
 const teacher=mode==='teacher',participant=mode==='viber'
 const slide=deck[index]
 const changeMode=(m:Mode)=>{setMode(m);setIndex(0);setExplore(false);setAnswer(null);setTab('Chat')}
 const select=(id:string)=>{const next=deck.findIndex(s=>s.id===id);if(next>=0){setIndex(next);setAnswer(null)}}
 const move=(n:number)=>select(deck[Math.max(0,Math.min(deck.length-1,index+n))].id)
 const headerActions:ClassroomAction[]=teacher?[
  {id:'previous',label:'Previous',onPress:index>0?()=>move(-1):undefined},
  {id:'next',label:'Next',onPress:index<deck.length-1?()=>move(1):undefined}
 ]:[{id:'follow',label:'Follow Live',selected:!explore,onPress:()=>{setExplore(false);setIndex(0);setAnswer(null)}},
 {id:'explore',label:'Explore independently',selected:explore,onPress:()=>setExplore(true)},{id:'return',label:'Return to Live',onPress:()=>{setExplore(false);setIndex(0);setAnswer(null)}}]
 return <CanonicalClassroom title="The Human Heart — How Blood Flows" statusLabel="REVIEW" participantCount={null} elapsedLabel="—:—" identityLabel={mode==='neutral'?'Neutral':teacher?'Teacher':'Viber'} slides={deck} activeSlideId={slide.id}
  onSelectSlide={teacher||explore||mode==='neutral'?select:undefined} headerActions={headerActions} tools={mockTools}
  reviewNotice={<><span>Design review · sample content · no live connection</span><div role="group" aria-label="Preview capability mode">{(['neutral','teacher','viber'] as const).map(m=><button key={m} type="button" data-mode={m} aria-pressed={mode===m} onClick={()=>changeMode(m)}>{m[0].toUpperCase()+m.slice(1)}</button>)}</div></>}
  presentation={<><h2>{slide.title}</h2><p>{slide.body}</p>{slide.options&&<div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:6,marginTop:'2cqh'}}>{slide.options.map(option=><button key={option} type="button" aria-pressed={answer===option} disabled={!participant&&mode!=='neutral'} onClick={()=>setAnswer(option)}>{option}</button>)}</div>}</>}
  communication={<><div role="group" aria-label="Communication tabs" style={{display:'flex',flexWrap:'wrap',gap:3,background:'#edf2fa',borderRadius:10,padding:3}}>{(['Chat','Questions','Notes'] as const).map(t=><button type="button" aria-pressed={tab===t} key={t} onClick={()=>setTab(t)}>{t}</button>)}</div>{tab==='Chat'?<div style={{display:'grid',gap:6,paddingTop:8}}>{[['Teacher','Welcome to today’s class!'],['Amina','The heart is a muscle, right?'],['James','Yes, it pumps blood.']].map(([name,message])=><p key={name} style={{background:'#eef4ff',padding:8,borderRadius:9,margin:0,fontSize:12}}><b>{name}</b><br/>{message}</p>)}<small>Sample messages · sending is not connected</small></div>:<p>{tab==='Questions'?'No live questions connected.':'Personal notes will use the existing notes engine.'}</p>}</>}
  privatePreparation={teacher?<><strong>Sample teacher preparation</strong><p>Teaching cue: ask learners to trace blood flow in their own words.</p><small>Sample preparation only — never part of the public slide.</small></>:undefined}
  sessionActions={[{id:'microphone',icon:'♩',label:'Microphone'},{id:'hand',icon:'✋',label:'Raise hand'},{id:'reactions',icon:'☺',label:'Reactions'},{id:'participants',icon:'♧',label:'Participants'},...(teacher?[{id:'end',label:'End class',danger:true}]:participant?[{id:'leave',label:'Leave class',danger:true}]:[])]}/>
}
