import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Script } from 'node:vm'
import { compatibleSlide, readCompatibleSlide, encodeV2Ink, decodeV2Ink } from '../app/onlineteacherv2/compatibility.ts'
import { encodeSlide, decodeSlide, setStudioFile } from '../components/live-classroom/LiveSlideProtocol.ts'
import { decodeBoard } from '../components/live-classroom/LiveBoardProtocol.ts'

const textSlide={title:'A lesson',body:'Line one\nLine two',theme:'paper',layout:'wide',font:'normal',notes:'Private note',minutes:20}
const saved=compatibleSlide(textSlide,true)
assert.ok(saved)
assert.deepEqual(readCompatibleSlide(saved),textSlide)
const published=compatibleSlide(textSlide)
assert.ok(published)
assert.equal(published.notes,undefined)
assert.equal(decodeSlide(encodeSlide(published,1,1)).notes,undefined)
assert.equal(compatibleSlide({...textSlide,body:'VSLIDE1:invalid'}),null)
assert.equal(compatibleSlide({...textSlide,theme:'forest'}),null)
assert.equal(compatibleSlide({...textSlide,minutes:121},true),null)
assert.equal(compatibleSlide({...textSlide,notes:'x'.repeat(2001)},true),null)
assert.equal(readCompatibleSlide({...saved,diagram:'ruler'}),null)
const fileNotes=setStudioFile(saved,{hash:'a'.repeat(64),mime:'application/pdf'})
assert.ok(fileNotes)
assert.equal(readCompatibleSlide({...saved,notes:fileNotes}),null)

const ink=[[[0,0],[500,281],[1000,562]],[[22,43],[129,137],[140,141]]]
const board=encodeV2Ink(ink,2,3)
assert.ok(board.startsWith('VBOARD1:'))
assert.equal(decodeBoard(board).page,2)
assert.deepEqual(decodeV2Ink(board),{page:2,total:3,ink})
assert.equal(encodeV2Ink([[[1001,0]]],1,1),'')
assert.equal(encodeV2Ink([[[1,-1]]],1,1),'')
assert.equal(encodeV2Ink([Array.from({length:241},()=>[5,5])],1,1),'')
assert.equal(encodeV2Ink(ink,2,1),'')
assert.equal(decodeV2Ink('VBOARD1:bad'),null)

const root=new URL('../app/onlineteacherv2/',import.meta.url)
const source=readFileSync(new URL('VibeClass-Pro.html',root),'utf8')
assert.equal(createHash('sha256').update(source).digest('hex'),'ea098256361c410de9171dfa90996f4b5d6fa3ddaada51c0c296d27db7f009dc')
const adapters=['backend-bridge.js','native-live.js','native-materials-chat.js'].map(name=>readFileSync(new URL(name,root),'utf8')).join('\n')
const marker="applyTheme();go('home');const hash="
assert.equal(source.split(marker).length,2)
const hostile={id:'test',name:"$& $\x60 $' </script><script>throw Error('injected')</script>",email:'test@example.test'}
const bootstrap=JSON.stringify(hostile).replace(/</g,'\\u003c')
const transformed=source.replace("let user=read('profile',null)",()=> "let user="+bootstrap+";let ignoredBootstrap=null").replace(marker,()=>adapters+'\n'+marker)
const scripts=[...transformed.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
assert.equal(scripts.length,4)
for(const s of scripts)new Script(s[1])
const styles=s=>[...s.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)].map(m=>m[0]).join('')
assert.equal(styles(source),styles(transformed))
assert.ok(transformed.includes('\\u003c/script>'))
console.log('V2 compatibility: private/public slide projection, canonical ink, unsupported data, original HTML and script safety passed')
