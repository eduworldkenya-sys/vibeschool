// Project only the already-authorized current public program, never private notes.
export function hostProgram(room:unknown,roomId:string,promptId:string){
 if(!room||typeof room!=='object'||Array.isArray(room))return null
 const r=room as Record<string,unknown>
 if(r.id!==roomId||r.teacher!==true||r.mode!=='open'||!['active','paused'].includes(String(r.status))||r.presentationBlank===true)return null
 const current=r.prompt as Record<string,unknown>|null|undefined
 const selected=r.presentedPromptId===undefined?current?.id:r.presentedPromptId
 if(selected!==promptId)return null
 const raw=current?.id===selected?current:Array.isArray(r.history)?r.history.find(p=>p&&typeof p==='object'&&p.id===selected):null
 if(!raw||typeof raw.body!=='string'||raw.body.length>4000||!['teach','board','clock','quiz','poll','exercise'].includes(String(raw.kind))||typeof raw.revealed!=='boolean')return null
 return {id:promptId,kind:raw.kind as 'teach'|'board'|'clock'|'quiz'|'poll'|'exercise',body:raw.body,revealed:raw.revealed,answerKey:raw.revealed&&typeof raw.answerKey==='string'?raw.answerKey:null}
}
