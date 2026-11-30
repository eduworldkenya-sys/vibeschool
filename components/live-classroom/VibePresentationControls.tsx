'use client'

import {ArrowLeft,ArrowRight,Eye,PanelTop,Pencil,Play,Undo2,MousePointer2,Focus,Pause,EyeOff} from 'lucide-react'
import ClassroomIconButton from './ClassroomIconButton'
import styles from './VibePresentation.module.css'
import type {CueMode} from './LiveCueSurface'

type Props={
  view:'program'|'draft'|'preview';editingLive:boolean;title:string;version:number;hasProgram:boolean;
  canPreview:boolean;canPresent:boolean;canPrevious:boolean;canNext:boolean;canReturn:boolean;canLiveEdit:boolean;
  frozen?:boolean;canFreeze?:boolean;onFreeze?:()=>void;
  blank?:boolean;canBlank?:boolean;onBlank?:()=>void;
  canCue?:boolean;cueMode?:CueMode|null;onCueMode?:(mode:CueMode|null)=>void;
  onProgram:()=>void;onDraft:()=>void;onPreview:()=>void;onPresent:()=>void;onPrevious:()=>void;onNext:()=>void;onReturn:()=>void;onEditLive:()=>void;
}

export function VibePresentationControls(p:Props){
  const label=p.editingLive?'Live edit':p.frozen?'Program frozen':p.blank?'Program blank':p.view==='program'?'Now showing':p.view==='preview'?'Private preview':'Private edit'
  return <div className={styles.controls} role="group" aria-label="Presentation controls">
    <div className={styles.status} role="status"><span className={styles.mode} data-private={p.view!=='program'}>{label}</span><span className={styles.title} title={p.title}>{p.view==='program'?p.title:'Now showing: '+p.title}</span></div>
    <div className={styles.actions}>
      {p.view==='program'?<>
        <ClassroomIconButton type="button" label="Present previous slide" disabled={!p.canPrevious} onClick={p.onPrevious}><ArrowLeft size={18}/></ClassroomIconButton>
        <ClassroomIconButton type="button" label="Present next slide" disabled={!p.canNext} onClick={p.onNext}><ArrowRight size={18}/></ClassroomIconButton>
        {p.canReturn&&<ClassroomIconButton type="button" label="Return to prepared slide" onClick={p.onReturn}><Undo2 size={18}/></ClassroomIconButton>}
        {p.canLiveEdit&&<ClassroomIconButton type="button" label="Edit live" onClick={p.onEditLive}><Pencil size={18}/></ClassroomIconButton>}
        {p.canCue&&<><ClassroomIconButton type="button" label="Live pointer" aria-pressed={p.cueMode==='pointer'} onClick={()=>p.onCueMode?.(p.cueMode==='pointer'?null:'pointer')}><MousePointer2 size={18}/></ClassroomIconButton><ClassroomIconButton type="button" label="Live spotlight" aria-pressed={p.cueMode==='spotlight'} onClick={()=>p.onCueMode?.(p.cueMode==='spotlight'?null:'spotlight')}><Focus size={18}/></ClassroomIconButton></>}
        {p.canBlank&&<ClassroomIconButton type="button" label={p.blank?'Restore presentation':'Blank presentation'} aria-pressed={!!p.blank} onClick={p.onBlank}>{p.blank?<Eye size={18}/>:<EyeOff size={18}/>}</ClassroomIconButton>}
        {p.canFreeze&&<ClassroomIconButton type="button" label="Freeze presentation" onClick={p.onFreeze}><Pause size={18}/></ClassroomIconButton>}
        <ClassroomIconButton type="button" label="Edit private draft" onClick={p.onDraft}><PanelTop size={18}/></ClassroomIconButton>
      </>:<>
        {p.hasProgram&&!p.editingLive&&<ClassroomIconButton type="button" label={p.frozen?'Unfreeze presentation':'Return to program'} onClick={p.onProgram}><PanelTop size={18}/></ClassroomIconButton>}
        {p.view==='preview'?<ClassroomIconButton type="button" label="Edit private draft" onClick={p.onDraft}><Pencil size={18}/></ClassroomIconButton>:p.canPreview&&<ClassroomIconButton type="button" label="Preview privately" onClick={p.onPreview}><Eye size={18}/></ClassroomIconButton>}
        {p.view==='preview'&&<button type="button" className={styles.present} disabled={!p.canPresent} onClick={p.onPresent}><Play size={16}/> Present</button>}
      </>}
    </div>
  </div>
}
