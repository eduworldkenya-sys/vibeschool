import {composeVisualSlide,decodeBoard,encodeBoard} from '../../components/live-classroom/LiveBoardProtocol.ts'
import {importDeck,exportDeck,encodeSlide,decodeDemo,decodeMultiDemo,decodeAssessment,visualSlidePayload,visualSlideBody,studioFile,studioResource,type LiveSlide,type PortableDeck} from '../../components/live-classroom/LiveSlideProtocol.ts'

// The portable format is the existing v1 deck. This adapter only ensures that
// accepted content can survive the V3 editor, private material and public path.
function portableSlide(slide:LiveSlide,index:number,total:number):LiveSlide {
 const fail=(message:string):never=>{throw Error(`Slide ${index+1}: ${message}`)}
 if(studioFile(slide)||studioResource(slide))fail('Private resource references are not portable. Remove the attachment before transferring this presentation.')
 if(slide.notes?.startsWith('VSLIDENOTES1:')){
  let meta:unknown
  try{meta=JSON.parse(slide.notes.slice('VSLIDENOTES1:'.length))}catch{fail('Invalid private presenter notes.')}
  if(!meta||typeof meta!=='object'||Array.isArray(meta)||typeof (meta as {text?:unknown}).text!=='string')fail('Invalid private presenter notes.')
  if(Object.keys(meta as object).some(k=>k==='file'||k==='resource'))fail('Private resource references are not portable.')
 }
 const raw=visualSlidePayload(slide.body)
 let result=slide
 if(raw!==null){
  const doc=decodeBoard(raw)
  if(!doc)return fail('Invalid Canvas objects.')
  if(doc.objects.some(o=>o.kind==='image'))fail('Private or classroom images require the canonical resource flow.')
  if(slide.diagram&&slide.diagram!=='none')fail('A Canvas slide cannot also contain a separate legacy diagram.')
  const body=encodeBoard({...doc,page:1,total:1})
  if(!body)fail('Canvas objects exceed the existing board protocol limit.')
  result={...slide,body:visualSlideBody(body)}
 }else if(decodeDemo(slide.body)||decodeMultiDemo(slide.body)){
  if(slide.diagram&&slide.diagram!=='none')fail('Use one native demonstration or a legacy diagram, not both.')
  let id=0
  const body=composeVisualSlide(slide.body,undefined,()=>`import-${++id}`)
  if(body===null)return fail('Cannot convert the demonstration without losing content.')
  result={...slide,body}
 }else if(/^VSLIDE[A-Z0-9]*:/.test(slide.body)&&!decodeAssessment(slide.body)){
  fail('Unsupported slide body version or type. Update the preparation kit or remove the unsupported content.')
 }
 const blank=!result.title.trim()&&!result.body.trim()&&(!result.diagram||result.diagram==='none')
 if(!blank&&!encodeSlide(result,index+1,total))fail('Slide exceeds the existing public presentation protocol limit.')
 return result
}
export function preparePortableDeck(source:unknown):PortableDeck {
 // The route transports a parsed JSON value rather than double-escaping the
 // file; importDeck remains the canonical validator and budget authority.
 const deck=importDeck(JSON.stringify(source)??'')
 const slides=deck.slides.map((s,i)=>portableSlide(s,i,deck.slides.length))
 return importDeck(exportDeck(deck.title,slides,true))
}
export function exportPortableDeck(title:unknown,slides:unknown,includeNotes:unknown):string {
 if(typeof title!=='string'||!Array.isArray(slides)||typeof includeNotes!=='boolean')throw Error('Invalid presentation export request.')
 // Validate the complete original deck, even when exporting without notes.
 const checked=preparePortableDeck({format:'vibeschool-slides',version:1,title,slides})
 return exportDeck(checked.title,checked.slides,includeNotes)
}
