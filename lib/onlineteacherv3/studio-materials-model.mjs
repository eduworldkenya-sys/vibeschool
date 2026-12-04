// Private V3 material projection. The canonical API validates these fields again.
const v3VisualPrefix='VSLIDEVIS1:'
const v3BoardPrefix='VBOARD1:'
const v3NotesPrefix='VSLIDENOTES1:'
function v3PrivateNote(slide){
  const text=String(slide.notes||'')
  let meta={}
  if(slide.v3StoredNotes?.startsWith(v3NotesPrefix)){
    try{meta=JSON.parse(slide.v3StoredNotes.slice(v3NotesPrefix.length))}catch{throw Error('Invalid saved private notes.')}
  }
  const minutes=Number(slide.minutes)||0
  if(minutes>0)meta.minutes=minutes;else delete meta.minutes
  const result=Object.keys(meta).some(k=>k!=='text')?v3NotesPrefix+JSON.stringify({...meta,text}):text
  if(result.length>2000)throw Error('Presenter notes are too long.')
  return result
}
function v3NoteView(value){
  if(typeof value!=='string')return {notes:'',minutes:0}
  if(!value.startsWith(v3NotesPrefix))return {notes:value,minutes:0}
  try{const meta=JSON.parse(value.slice(v3NotesPrefix.length));if(typeof meta.text!=='string')throw Error();return {notes:meta.text,minutes:meta.minutes||0,v3StoredNotes:value}}catch{throw Error('Invalid saved private notes.')}
}
// The existing VSLIDENOTES1 file reference is the material authority; do not
// introduce a second attachment payload or put private bytes in a lesson.
function v3SlideResource(slide){
  const notes=slide?.v3StoredNotes
  if(typeof notes!=='string'||!notes.startsWith(v3NotesPrefix))return null
  try{const file=JSON.parse(notes.slice(v3NotesPrefix.length)).file
    return file&&typeof file.hash==='string'&&/^[0-9a-f]{64}$/.test(file.hash)&&['application/pdf','image/jpeg','image/png','image/webp'].includes(file.mime)?{hash:file.hash,mime:file.mime}:null
  }catch{return null}
}
function v3SetSlideResource(slide,ref){
  if(!slide||!ref||typeof ref.hash!=='string'||!/^[0-9a-f]{64}$/.test(ref.hash)||!['application/pdf','image/jpeg','image/png','image/webp'].includes(ref.mime))throw Error('Invalid private resource reference.')
  let meta={}
  if(slide.v3StoredNotes?.startsWith(v3NotesPrefix)){
    try{meta=JSON.parse(slide.v3StoredNotes.slice(v3NotesPrefix.length))}catch{throw Error('Invalid saved private notes.')}
  }
  const notes=v3NotesPrefix+JSON.stringify({...meta,text:String(slide.notes||''),file:{hash:ref.hash,mime:ref.mime}})
  if(notes.length>2000)throw Error('Presenter notes are too long to attach this resource.')
  slide.v3StoredNotes=notes
}
function v3SlideProjection(slide,toText){
  if(slide.objects?.length||slide.ink?.length)throw Error('Legacy objects need conversion before permanent saving. Your local recovery copy is retained.')
  const source=slide.v3Canvas
  if(!source&&/<(?:b|strong|i|em|u|font|ul|ol|li|a|h[1-6]|blockquote)\b|<[^>]+\s(?:style|color|href)=/i.test(String(slide.title)+String(slide.body)))
    throw Error('Use the canonical Canvas for formatted content before saving. Your local recovery copy is retained.')
  const title=source?source.title:toText(slide.title)
  const body=source?source.body:toText(slide.body)
  const result={title,body,diagram:source?.diagram||slide.diagram||'none',theme:source?.theme||({dark:'night',mint:'forest',ocean:'ocean',paper:'paper'})[slide.theme]||'paper',layout:source?.layout||(slide.layout==='portrait'?'portrait':'wide'),font:source?.font||(slide.size==='large'?'large':'normal'),notes:v3PrivateNote(slide)}
  if(typeof title!=='string'||typeof body!=='string'||title.length>120||body.length>3878)throw Error('Slide exceeds the canonical material limit.')
  return result
}
function v3BoardProjection(slide,toText){
  if(slide.objects?.length||slide.ink?.length)throw Error('Legacy whiteboard objects need conversion before permanent saving.')
  if(!slide.v3Canvas){
    if(toText(slide.title)||toText(slide.body))throw Error('Open the canonical whiteboard to preserve its content.')
    return ''
  }
  const body=slide.v3Canvas.body
  if(typeof body!=='string'||!body.startsWith(v3VisualPrefix+v3BoardPrefix))throw Error('Invalid canonical whiteboard.')
  const board=body.slice(v3VisualPrefix.length)
  if(board.length>3500)throw Error('Whiteboard exceeds the canonical material limit.')
  return board
}
function v3MaterialProjection(presentation,boards,toText){
  if(presentation.resources?.length||boards.resources?.length)throw Error('Legacy attachments need the canonical Studio resource flow. Local recovery is retained.')
  const title=String(presentation.title||'').trim()
  if(!title||title.length>120)throw Error('Enter a presentation title (maximum 120 characters).')
  if(!presentation.slides?.length||presentation.slides.length>30||!boards.slides?.length||boards.slides.length>30)throw Error('A lesson must have 1–30 slides and whiteboard pages.')
  return {title,slides:presentation.slides.map(s=>v3SlideProjection(s,toText)),boardPages:boards.slides.map(s=>v3BoardProjection(s,toText))}
}
function v3MaterialToDecks(material,newSlide,escape){
  if(!material||typeof material.id!=='string'||!Number.isInteger(material.revision)||!Array.isArray(material.slides)||!material.slides.length||!Array.isArray(material.boardPages))throw Error('Invalid saved lesson response.')
  const slides=material.slides.map(s=>{
    if(typeof s.title!=='string'||typeof s.body!=='string')throw Error('Invalid saved slide.')
    const visual=s.body.startsWith(v3VisualPrefix)||/^VSLIDE(?:DEMO|MULTIDEMO|ASK)1:/.test(s.body)||!!(s.diagram&&s.diagram!=='none')
    return {...newSlide(escape(s.title),visual?'':escape(s.body).replace(/\n/g,'<br>')),theme:({night:'dark',forest:'mint'})[s.theme]||s.theme||'paper',layout:s.layout==='portrait'?'portrait':'text',size:s.font||'normal',diagram:s.diagram||'none',...v3NoteView(s.notes),...(visual?{v3Canvas:{title:s.title,body:s.body,theme:s.theme||'paper',layout:s.layout||'wide',font:s.font||'normal',diagram:s.diagram||'none'}}:{})}
  })
  const pages=material.boardPages.length?material.boardPages:['']
  return {presentation:{title:material.title,slides,resources:[]},boards:{title:material.title,resources:[],slides:pages.map(body=>({...newSlide(),theme:'plain',...(body?{v3Canvas:{title:'',body:v3VisualPrefix+body,theme:'paper',layout:'wide',font:'normal'}}:{})}))}}
}
function v3MaterialFingerprint(payload){return JSON.stringify(payload)}
function v3MaterialWorkspace(payload){
  const boardPages=payload.boardPages.length?payload.boardPages:['']
  return {board:boardPages[0],boardPages,boardPage:0,slides:payload.slides,slideIndex:0,mode:'teach',body:'',key:'',clock:'0:00',composers:{}}
}
export {v3SlideResource,v3SetSlideResource,v3SlideProjection,v3BoardProjection,v3MaterialProjection,v3MaterialToDecks,v3MaterialFingerprint,v3MaterialWorkspace}

