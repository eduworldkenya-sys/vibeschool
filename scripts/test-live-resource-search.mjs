import test from 'node:test'
import assert from 'node:assert/strict'
import {resourcePageRange,resourceSearchFilter,splitResourcePage} from '../lib/live/resourceSearch.ts'

test('bounded pages reach beyond the former 80-item window', () => {
  assert.deepEqual(resourcePageRange(0),[0,40]);assert.deepEqual(resourcePageRange(1),[40,80]);assert.deepEqual(resourcePageRange(2),[80,120])
  const rows=Array.from({length:41},(_,i)=>i+80)
  assert.deepEqual(splitResourcePage(rows),{items:rows.slice(0,40),hasNext:true})
  assert.equal(splitResourcePage(rows.slice(0,40)).hasNext,false)
  assert.equal(splitResourcePage([]).hasNext,false)
})
test('invalid pagination fails closed',()=>{for(const p of [-1,0.5,Infinity,NaN,Number.MAX_SAFE_INTEGER])assert.throws(()=>resourcePageRange(p),RangeError)})
test('library and school search use only fixed allowed columns',()=>{
  assert.equal(resourceSearchFilter(' Grade 4 ','library'),'title.ilike."%Grade 4%",subject.ilike."%Grade 4%",grade.ilike."%Grade 4%"')
  assert.equal(resourceSearchFilter('Maths','class'),'title.ilike."%Maths%",subject.ilike."%Maths%"')
  assert.equal(resourceSearchFilter('  ','library'),null)
  assert.throws(()=>resourceSearchFilter('x','private'),TypeError)
})
test('quoted reserved syntax cannot become another PostgREST clause',()=>{
  const input='x"),status.eq.draft,or(visibility.eq.private)'
  const filter=resourceSearchFilter(input,'library')
  assert.ok(filter.includes('x\\"),status.eq.draft,or(visibility.eq.private)'))
  // The only unescaped quotes delimit each column value.
  assert.equal((filter.match(/(?<!\\)"/g)||[]).length,6)
})
test('percent and underscore are literal LIKE characters',()=>{
  const filter=resourceSearchFilter('100%_','class')
  assert.ok(filter.includes('100\\\\%\\\\_'))
})

const {certifiedVersionId,resourceRequestIsCurrent}=await import('../lib/live/resourceSearch.ts')
test('metadata requires one authorized certified version',()=>{
  assert.equal(certifiedVersionId([{id:'v1'}]),'v1')
  for(const invalid of [null,undefined,[],[{}],[{id:''}],[{id:3}],[{id:'v1'},{id:'v2'}],{id:'v1'}]) assert.equal(certifiedVersionId(invalid),null)
})
test('a retired or inaccessible pinned version is not silently replaced',()=>{
  assert.equal(certifiedVersionId([{id:'v2'}],'v1'),null)
  assert.equal(certifiedVersionId([{id:'v1'}],'v1'),'v1')
  assert.equal(certifiedVersionId([{id:'v1'}],null),'v1')
})
test('replaced, cancelled and unmounted requests cannot publish results',()=>{
  assert.equal(resourceRequestIsCurrent(2,2,true),true)
  assert.equal(resourceRequestIsCurrent(1,2,true),false)
  assert.equal(resourceRequestIsCurrent(2,2,false),false)
})

const {appendResourceObjects,emptyBoard,decodeBoard,resourceInsertObjects,BOARD_COLORS}=await import('../components/live-classroom/LiveBoardProtocol.ts')
const {setStudioResource,setStudioFile}=await import('../components/live-classroom/LiveSlideProtocol.ts')
const ids=()=>{let index=0;return ()=> 'new-'+(++index)}
test('insert copies editable objects without modifying an existing draft',()=>{
 const original={id:'existing',kind:'rectangle',x:4,y:4,w:40,h:25,angle:0,color:BOARD_COLORS[0],stroke:3}
 const destination={...emptyBoard(),objects:[original]}
 const raw=appendResourceObjects(destination,{title:'Example',body:'Two equal parts.'},ids())
 assert.ok(raw);const doc=decodeBoard(raw);assert.equal(doc.objects.length,3);assert.deepEqual(doc.objects[0],original);assert.equal(destination.objects.length,1);assert.equal(new Set(doc.objects.map(x=>x.id)).size,3)
 assert.equal(doc.objects[1].text,'Example');assert.equal(doc.objects[2].text,'Two equal parts.')
 assert.ok(doc.objects[1].y>=original.y+original.h+3)
})
test('protected references, oversized content and occupied destinations cannot be flattened or overwritten',()=>{
 const plain={title:'Resource',body:'Text'}
 const notes=setStudioResource(plain,{id:'00000000-0000-4000-8000-000000000001',version:'00000000-0000-4000-8000-000000000002',page:0});assert.ok(notes)
 assert.equal(resourceInsertObjects({...plain,notes},ids()),null)
 const file=setStudioFile(plain,{hash:'a'.repeat(64),mime:'application/pdf'});assert.ok(file);assert.equal(resourceInsertObjects({...plain,notes:file},ids()),null)
 assert.equal(resourceInsertObjects({...plain,body:'a'.repeat(181)},ids()),null)
 const full={...emptyBoard(),objects:[{id:'full',kind:'rectangle',x:0,y:0,w:320,h:220,angle:0,color:BOARD_COLORS[0],stroke:3}]}
 assert.equal(appendResourceObjects(full,plain,ids()),null);assert.equal(full.objects.length,1)
})
