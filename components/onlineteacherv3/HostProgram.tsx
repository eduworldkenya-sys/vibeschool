import {SharedPrompt} from '@/components/live-classroom/LiveClassroom'
import styles from '@/components/live-classroom/LiveClassroom.module.css'
import type {hostProgram} from '@/lib/onlineteacherv3/host-program'

// Presentation-only adapter; the identical canonical read-only renderer serves Vibers.
export default function HostProgram({roomId,prompt}:{roomId:string;prompt:NonNullable<ReturnType<typeof hostProgram>>}){
 return <main data-v3-host-program={roomId} data-v3-prompt-id={prompt.id} aria-label="Shared classroom program" className={styles.stageContent}
  style={{position:'fixed',inset:0,boxSizing:'border-box',height:'100dvh',width:'100%',margin:0,padding:0,display:'flex',justifyContent:'center',alignItems:'stretch',background:'white',color:'#101c3c',overflow:'auto'}}>
  <SharedPrompt prompt={prompt} roomId={roomId} studioAppearance/>
 </main>
}
