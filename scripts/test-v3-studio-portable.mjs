import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {preparePortableDeck,exportPortableDeck} from '../lib/onlineteacherv3/studio-portable.ts'
import {DEMO_RANGES,encodeDemo,encodeSlide,decodeSlide,decodeAssessment,visualSlidePayload,importDeck} from '../components/live-classroom/LiveSlideProtocol.ts'
import {decodeBoard} from '../components/live-classroom/LiveBoardProtocol.ts'
import {runStudioCommand} from '../lib/onlineteacherv3/studio-commands.ts'
import {v3MaterialToDecks,v3MaterialProjection} from '../lib/onlineteacherv3/studio-materials-model.mjs'
const deck=slides=>({format:'vibeschool-slides',version:1,title:'Preparation test',slides})
const slide=(body,notes='private')=>({title:'Example',body,notes})
const noRpc=async()=>{throw Error('Portable operations must not invoke the RPC')}
test('all registered models import as native editable board objects',()=>{
 for(const [kind,r] of Object.entries(DEMO_RANGES)){
  const source=slide(encodeDemo({kind,a:r.initial[0],b:r.initial[1]}))
  const s=preparePortableDeck(deck([source])).slides[0]
  const doc=decodeBoard(visualSlidePayload(s.body))
  assert.deepEqual(doc.objects[0].demo,{kind,a:r.initial[0],b:r.initial[1]})
  assert.equal(s.notes,'private')
  assert.ok(!encodeSlide(s,1,1).includes('private'))
 }
})
test('original kit sample imports; quiz stays native; export and reimport preserve content',()=>{
 const source=JSON.parse(readFileSync(new URL('../public/vibeschool-ai-preparation-kit/SAMPLE_COMPLETE_LESSON.json',import.meta.url),'utf8'))
 const prepared=preparePortableDeck(source)
 assert.equal(prepared.slides.length,source.slides.length)
 assert.ok(prepared.slides.some(s=>decodeAssessment(s.body)))
 assert.deepEqual(importDeck(exportPortableDeck(prepared.title,prepared.slides,true)),prepared)
 assert.ok(importDeck(exportPortableDeck(prepared.title,prepared.slides,false)).slides.every(s=>s.notes===undefined))
})
test('reject unsupported data, broken boards and nonportable references rather than dropping content',()=>{
 for(const bad of [null,{...deck([slide('text')]),version:2},{...deck([slide('text')]),animation:{}},deck([slide('VSLIDEVIS1:bad')]),deck([slide('VSLIDEFUTURE1:{}')]),deck([slide('VSLIDEDEMO1:{"kind":"unknown","a":1,"b":2}')]),deck([slide('plain','VSLIDENOTES1:invalid')]),deck([slide('plain','VSLIDENOTES1:{"text":"private","file":{}}')])])assert.throws(()=>preparePortableDeck(bad))
})
test('canonical V3 transport validates without mutating material or invoking RPC',async()=>{
 const result=await runStudioCommand({action:'portable_import',source:deck([slide('Text')])},noRpc)
 assert.equal(result.slides[0].body,'Text')
 const exported=await runStudioCommand({action:'portable_export',title:result.title,slides:result.slides,includeNotes:false},noRpc)
 assert.equal(importDeck(exported.json).slides[0].notes,undefined)
 await assert.rejects(runStudioCommand({action:'portable_import',source:deck([])},noRpc),/1–30 slides/)
})
test('material projection retains canonical demo and quiz bodies, and private notes',()=>{
 const original=preparePortableDeck(deck([slide(encodeDemo({kind:'fraction-circle',a:1,b:2})),slide('VSLIDEASK1:{"kind":"quiz","question":"Half?","options":["Yes","No"]}')]))
 const make=(title='',body='')=>({title,body,objects:[],ink:[],notes:'',minutes:0,theme:'paper',layout:'text',diagram:'none'})
 const decks=v3MaterialToDecks({...original,id:'test',revision:1,boardPages:['']},make,x=>x)
 const payload=v3MaterialProjection(decks.presentation,decks.boards,x=>x)
 assert.deepEqual(payload.slides.map(s=>s.body),original.slides.map(s=>s.body))
 assert.ok(payload.slides.every(s=>s.notes==='private'))
})
test('public transport unwraps canonical snapshot once and keeps notes private',async()=>{
 const room='00000000-0000-4000-8000-000000000001',calls=[]
 const source=preparePortableDeck(deck([slide(encodeDemo({kind:'fraction-circle',a:1,b:2}))])).slides[0]
 const encoded=encodeSlide(source,1,1)
 await runStudioCommand({action:'publish_slide',roomId:room,version:1,requestId:room,number:1,total:1,slide:{title:'Example',body:encoded,notes:'private'}},async(action,room,version,payload)=>{calls.push(payload);return action==='get'?{id:room,mode:'open',teacher:true}:{} })
 assert.equal(decodeSlide(calls.at(-1).body).body,source.body)
 assert.ok(!calls.at(-1).body.includes('private'))
})

test('five complete lesson fixtures survive the native edit, material projection and live export paths',async()=>{
 const make=(title='',body='')=>({title,body,objects:[],ink:[],notes:'',minutes:0,theme:'paper',layout:'text',diagram:'none'})
 for(const name of ['circulation','mathematics','physics','chemistry','storytelling']){
  const json=JSON.parse(readFileSync(new URL(`./fixtures/v3-portable-lessons/${name}.json`,import.meta.url),'utf8'))
  const lesson=await runStudioCommand({action:'portable_import',source:json},noRpc)
  const opened=v3MaterialToDecks({...lesson,id:'test',revision:1,boardPages:['']},make,x=>x)
  opened.presentation.slides[0].title+=' · revised'
  const saved=v3MaterialProjection(opened.presentation,opened.boards,x=>x)
  const reopened=v3MaterialToDecks({...saved,id:'test',revision:2},make,x=>x)
  const projected=v3MaterialProjection(reopened.presentation,reopened.boards,x=>x)
  assert.equal(projected.slides[0].title,lesson.slides[0].title+' · revised',name)
  const exported=await runStudioCommand({action:'portable_export',title:lesson.title,slides:projected.slides,includeNotes:false},noRpc)
  const publicDeck=importDeck(exported.json)
  assert.equal(publicDeck.slides.length,lesson.slides.length,name)
  for(const [index,slide] of publicDeck.slides.entries()){
   assert.equal(slide.notes,undefined,name)
   assert.ok(decodeSlide(encodeSlide(slide,index+1,publicDeck.slides.length)),name)
  }
 }
})
