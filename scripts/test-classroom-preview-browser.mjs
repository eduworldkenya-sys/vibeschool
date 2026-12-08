// Run against an actual Next server or protected hosted deployment. An authorized
// founder browser storage state must be supplied by the operator; never invent it.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const base=process.env.CLASSROOM_PREVIEW_BASE_URL
const state=process.env.CLASSROOM_PREVIEW_OWNER_STATE
if(!base||!state)throw Error('CLASSROOM_PREVIEW_BASE_URL and CLASSROOM_PREVIEW_OWNER_STATE required')
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright')
const browser=await chromium.launch({headless:true})
const output=process.env.CLASSROOM_PREVIEW_SCREENSHOTS||'/tmp/classroom-preview-browser'
await mkdir(output,{recursive:true})
try{
 const denied=await browser.newPage()
 await denied.goto(new URL('/classroom-preview',base).href)
 assert.equal(await denied.locator('[data-canonical-classroom]').count(),0,'anonymous visitor must not see preview')
 await denied.close()
 if(process.env.CLASSROOM_PREVIEW_NONOWNER_STATE){
   const context=await browser.newContext({storageState:process.env.CLASSROOM_PREVIEW_NONOWNER_STATE})
   const page=await context.newPage()
   await page.goto(new URL('/classroom-preview',base).href)
   assert.equal(await page.locator('[data-canonical-classroom]').count(),0,'authenticated non-owner must not see preview')
   await context.close()
 }else throw Error('CLASSROOM_PREVIEW_NONOWNER_STATE required for negative authorization evidence')
 for(const [width,height] of [[1440,900],[390,844],[844,390]]){
  const context=await browser.newContext({storageState:state,viewport:{width,height}})
  const page=await context.newPage(),errors=[]
  page.on('pageerror',error=>errors.push(String(error)))
  await page.goto(new URL('/classroom-preview',base).href)
  await page.locator('[data-canonical-classroom]').waitFor()
  for(const mode of ['neutral','teacher','viber']){
   await page.locator('[data-mode="'+mode+'"]').click()
   assert.equal(await page.locator('[data-canonical-classroom]').count(),1)
   assert.equal(await page.locator('[data-action="end"]').count(),mode==='teacher'?1:0)
   assert.equal(await page.locator('[data-action="leave"]').count(),mode==='viber'?1:0)
   const geometry=await page.evaluate(()=>{const stage=document.querySelector('[data-classroom-stage]').getBoundingClientRect(),slide=document.querySelector('[data-classroom-slide]').getBoundingClientRect(),shell=document.querySelector('[data-canonical-classroom]').getBoundingClientRect(),footer=document.querySelector('[data-canonical-classroom] footer').getBoundingClientRect();return {horizontal:document.documentElement.scrollWidth<=innerWidth+1,slide:slide.width>0&&slide.height>0&&slide.left>=stage.left-1&&slide.right<=stage.right+1&&slide.top>=stage.top-1&&slide.bottom<=stage.bottom+1,footer:footer.bottom<=shell.bottom+1}})
   assert.deepEqual(geometry,{horizontal:true,slide:true,footer:true},mode+' '+width+'x'+height)
   await page.screenshot({path:output+'/'+mode+'-'+width+'x'+height+'.png'})
   const chat=page.getByRole('button',{name:'Chat & notes',exact:true})
   if(await chat.getAttribute('aria-expanded')==='false')await chat.click()
   assert.equal(await page.locator('[data-private-preparation]').count(),mode==='teacher'?1:0)
   if(await chat.getAttribute('aria-expanded')==='true')await chat.click()
   if(mode==='viber')await page.locator('[data-action="explore"]').click()
   const rail=page.getByRole('button',{name:'Slides',exact:true})
   if(await rail.getAttribute('aria-expanded')==='false')await rail.click()
   await page.locator('[data-slide-id="chambers"]').click()
   assert.equal(await page.locator('[data-classroom-slide]').getAttribute('data-aspect'),'portrait')
   await page.locator('[data-slide-id="check"]').click()
   assert.equal(await page.getByRole('button',{name:'Left ventricle',exact:true}).count(),1)
   await page.screenshot({path:output+'/'+mode+'-'+width+'x'+height+'-assessment.png'})
   if(await rail.getAttribute('aria-expanded')==='true')await rail.click()
  }
  assert.deepEqual(errors,[])
  await context.close()
 }
 console.log('Owner preview: nine role/viewports, portrait and assessment, privacy and anonymous/nonowner denial passed')
}finally{await browser.close()}
