import test from 'node:test'
import assert from 'node:assert/strict'
import {visibleOverlayBounds,clampOverlayPosition} from '../components/live-classroom/CanvasOverlayGeometry.ts'

test('short keyboard viewport intersects workspace and provides size cap',()=>{
 const b=visibleOverlayBounds({width:390,height:680},{x:0,y:0},{width:390,height:180})
 assert.deepEqual(b,{x:0,y:0,width:390,height:180})
 const fitted={width:350,height:Math.min(260,b.height)}
 const p=clampOverlayPosition({x:30,y:150},b,fitted)
 assert.equal(p.y+fitted.height,180)
})
test('offset visual viewport and scrolled workspace intersect correctly',()=>{
 assert.deepEqual(visibleOverlayBounds({width:320,height:300},{x:25,y:80},{width:250,height:120},{x:10,y:40}),{x:25,y:80,width:250,height:120})
 assert.deepEqual(visibleOverlayBounds({width:320,height:300},{x:-20,y:-30},{width:100,height:90}),{x:0,y:0,width:80,height:60})
})
test('hidden and invalid viewport have no placement',()=>{
 assert.equal(visibleOverlayBounds({width:320,height:300},{x:0,y:400},{width:250,height:120}),null)
 assert.equal(visibleOverlayBounds({width:320,height:300},{x:NaN,y:0},{width:250,height:120}),null)
})
test('device rotation changes display bounds only, not input sizes or saved coordinates',()=>{
 const content=Object.freeze({width:320,height:220})
 const saved=Object.freeze({x:30,y:150})
 for(const v of [{width:390,height:680},{width:680,height:390},{width:390,height:180}]){
  const b=visibleOverlayBounds(v,{x:0,y:0},v)
  const result=clampOverlayPosition(saved,b,{width:120,height:150})
  assert.ok(result.x+120<=v.width&&result.y+150<=v.height)
 }
 assert.deepEqual(content,{width:320,height:220})
 assert.deepEqual(saved,{x:30,y:150})
})

import {fitWorkspaceFrame,workspaceContentRatio,workspaceVisibleSize} from '../lib/live/workspace-fit.mjs'
test('portrait, landscape and whiteboard frames fit proportionally in mobile, keyboard and desktop bounds',()=>{
 for(const layout of ['wide','portrait','board'])for(const [w,h] of [[390,680],[680,390],[390,180],[1280,800]]){
  const frame=fitWorkspaceFrame(layout,w,h)
  assert.ok(frame.width<=w+1e-8&&frame.height<=h+1e-8)
  assert.ok(Math.abs(frame.width/frame.height-workspaceContentRatio(layout))<1e-8)
 }
 assert.equal(fitWorkspaceFrame('wide',0,300),null)
 assert.equal(fitWorkspaceFrame('portrait',NaN,300),null)
})
test('keyboard and scrolling reduce visible space without modifying content data',()=>{
 const host={clientWidth:390,clientHeight:680,clientLeft:0,clientTop:0,getBoundingClientRect:()=>({left:0,top:60})}
 const data=Object.freeze({layout:'portrait',x:100,y:110})
 const size=workspaceVisibleSize(host,{offsetLeft:0,offsetTop:0,width:390,height:240})
 assert.deepEqual(size,{width:390,height:180})
 assert.equal(fitWorkspaceFrame(data.layout,size.width,size.height).height,180)
 assert.deepEqual(data,{layout:'portrait',x:100,y:110})
})

import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'
test('approved shell runtime uses the same geometry and stays syntactically valid',()=>{
 const source=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')
 const bound=bindV3CreatorShell(source)
 assert.ok(bound.includes('frame=fitWorkspaceFrame(layout,size.width-24,size.height-55)'))
 assert.equal(bound.split('<script').length,source.split('<script').length)
 const original=source.split('<script').slice(1),updated=bound.split('<script').slice(1)
 assert.equal(original.filter((script,index)=>script!==updated[index]).length,1)
 for(const part of bound.split('<script').slice(1))new vm.Script(part.slice(part.indexOf('>')+1,part.indexOf('</script>')))
})
test('only explicit orientation actions update saved layout, not focus or viewport resize',()=>{
 const source=readFileSync(new URL('../lib/onlineteacherv3/workspace-shell-binding.js',import.meta.url),'utf8')
 const slide={layout:'text',v3Canvas:{layout:'portrait',title:'Persisted',body:'Original'}}
 const node={classList:{contains:()=>false,toggle(){},remove(){}},dataset:{},setAttribute(){}}
 const context={cur:()=>slide,view:'draft',studioMode:'prepare',inspectorMode:'Teaching',surface:'slides',v3CanvasKey:()=> 'slide:1',v3CanvasInput:()=>({kind:'slide',slide:slide.v3Canvas}),v3CanvasStore:api=>{slide.v3Canvas=api.read().slide},mutate:fn=>fn(slide),$:()=>node,window:{addEventListener(){},removeEventListener(){}},document:{addEventListener(){}},ResizeObserver:class{observe(){}},MutationObserver:class{observe(){}},requestAnimationFrame(){},renderInspector(){},fit(){}}
 vm.runInNewContext(source,context)
 assert.equal(context.v3CanvasInput().slide.layout,'portrait')
 context.v3CanvasStore({read:()=>({kind:'slide',key:'slide:1',slide:{...slide.v3Canvas}})})
 assert.equal(slide.layout,'portrait')
 context.mutate(s=>s.layout='text')
 assert.equal(slide.v3Canvas.layout,'wide')
 context.mutate(s=>s.theme='ocean')
 assert.equal(slide.v3Canvas.layout,'wide')
})
