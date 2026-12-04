import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
const prefix=process.env.PUBLISHING_TEST_PREFIX||'/tmp/pub-test'
const require=createRequire(join(prefix,'package.json'))
const {build}=require('esbuild')
const {chromium}=require('playwright')
const temp=mkdtempSync(join(tmpdir(),'v3-publishing-ui-'))
const source=resolve('lib/pro-publishing/ProPublishingPanel.tsx')
const output=join(temp,'app.js')
const owner='00000000-0000-4000-8000-000000000001'
const id='00000000-0000-4000-8000-000000000002'
const edit='/onlineteacherv3/publishing/edit/'+id
let browser
try{
 await build({stdin:{contents:"import React from 'react';import{createRoot}from'react-dom/client';import{ProPublishingPanel}from "+JSON.stringify(source)+";createRoot(document.getElementById('root')).render(<ProPublishingPanel owner={location.search.includes('guest')?null:"+JSON.stringify(owner)+"}/>);",resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',nodePaths:[join(prefix,'node_modules')],outfile:output,loader:{'.module.css':'local-css'},plugins:[{name:'next-link-browser-fixture',setup(b){b.onResolve({filter:/^next\/link$/},()=>({path:'link',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"import React from 'react';export default function Link(p){return <a {...p}/>}",loader:'jsx',resolveDir:prefix}))}}]})
 browser=await chromium.launch({headless:true,args:['--no-sandbox']})
 const page=await browser.newPage({viewport:{width:390,height:844}})
 const requests=[],errors=[]
 let available=false, fail=false, saved=false
 const item={id,kind:'article',title:'Human heart',description:'A real fixture publication',status:'published',readHref:'/global/read/publication/'+id,editHref:null}
 page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin!=='http://127.0.0.1:9911')return route.abort()
  const reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)})
  if(url.pathname==='/app.js')return route.fulfill({contentType:'text/javascript',body:readFileSync(output)})
  if(url.pathname==='/app.css')return route.fulfill({contentType:'text/css',body:readFileSync(join(temp,'app.css'))})
  if(url.pathname==='/api/pro-publishing'){
   if(req.method()==='POST'){
    const body=req.postDataJSON();requests.push(body)
    if(body.action==='save'){saved=body.saved;return reply({ok:true,saved})}
    if(body.action==='create')return reply({ok:true,editHref:edit})
    return reply({ok:false,message:'Unexpected fixture action'},400)
   }
   const action=url.searchParams.get('action')
   requests.push(Object.fromEntries(url.searchParams))
   if(fail&&action==='discover')return reply({ok:false,message:'Publishing unavailable.'},503)
   return reply({ok:true,items:action==='saved'?(saved?[item]:[]):action==='discover'&&available?[item]:[],nextOffset:null})
  }
  if(url.pathname==='/api/onlineteacherv3/creator-metrics')return reply({ok:true,metrics:{published_count:0,views:0,saves:0,followers:0,save_rate:null,recent_activity:[]}})
  if(url.pathname===edit)return route.fulfill({contentType:'text/html',body:'<!doctype html><h1>Canonical draft destination</h1>'})
  if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>'})
  return route.fulfill({status:404,body:'Not found'})
 })
 const base='http://127.0.0.1:9911/'
 await page.goto(base)
 await page.getByText('No available publications',{exact:true}).waitFor()
 assert.equal(await page.getByRole('heading',{name:'Publishing',exact:true}).count(),1)
 assert.equal(await page.getByRole('link',{name:'Back to VibeSchool'}).getAttribute('href'),'/onlineteacherv3')
 assert.equal(await page.getByRole('link',{name:'Create Mini'}).getAttribute('href'),'/onlineteacherv3/publishing/minis?view=create')
 assert.equal(await page.getByText('Back to VibeSchool Pro').count(),0)
 const font=await page.locator('main').evaluate(el=>getComputedStyle(el).fontFamily)
 assert.match(font,/Inter|Segoe UI|system-ui/)
 assert.equal(await page.getByRole('button',{name:'Discover'}).getAttribute('aria-pressed'),'true')
 assert.ok((await page.getByRole('button',{name:'Create eBook'}).boundingBox()).height>=44)
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width)
 }
 await page.setViewportSize({width:390,height:844})
 await page.getByRole('button',{name:'My publications'}).click()
 await page.getByText('No publications yet',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Saved',exact:true}).click()
 await page.getByText('No saved publications',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Performance'}).click()
 await page.getByText('No publication activity yet.',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Create Video'}).click()
 await page.getByLabel('YouTube URL').waitFor()
 await page.getByRole('button',{name:'Cancel'}).click()
 assert.equal(await page.getByRole('heading',{name:'New Video'}).count(),0)
 fail=true
 await page.getByRole('button',{name:'Discover'}).click()
 await page.getByRole('alert').waitFor()
 assert.equal(await page.getByText('No available publications',{exact:true}).count(),0)
 fail=false;available=true
 await page.getByRole('button',{name:'Retry'}).click()
 await page.getByRole('heading',{name:'Human heart'}).waitFor()
 await Promise.all([page.waitForRequest(r=>r.url().includes('q=heart')&&r.method()==='GET'),page.getByLabel('Search publications').fill('heart')])
 await page.getByRole('heading',{name:'Human heart'}).waitFor()
 await page.getByLabel('Publication type').selectOption('article')
 await page.getByRole('heading',{name:'Human heart'}).waitFor()
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await page.getByRole('button',{name:'Unsave',exact:true}).waitFor()
 assert.ok(requests.some(r=>r.action==='save'&&r.expectedId===owner&&r.id===id&&r.saved===true))
 await page.getByRole('button',{name:'Saved',exact:true}).click()
 await page.getByRole('heading',{name:'Human heart'}).waitFor()
 await page.getByRole('button',{name:'Create Article'}).click()
 await page.getByLabel('Title',{exact:true}).fill('Heart lesson')
 await page.getByLabel('Description',{exact:true}).fill('A short lesson')
 await page.getByRole('button',{name:'Create private draft'}).click()
 await page.getByRole('heading',{name:'Canonical draft destination'}).waitFor()
 assert.ok(requests.some(r=>r.action==='create'&&r.kind==='article'&&r.expectedId===owner&&r.title==='Heart lesson'))
 await page.goto(base+'?guest=1')
 await page.getByRole('heading',{name:'Human heart'}).waitFor()
 assert.equal(await page.getByRole('button',{name:'My publications'}).count(),0)
 assert.equal(await page.getByRole('link',{name:'Create Mini'}).count(),0)
 assert.equal(await page.getByRole('button',{name:'Save',exact:true}).count(),0)
 await page.getByRole('link',{name:'Sign in with Google'}).waitFor()
 assert.deepEqual(errors,[])
 console.log('PASS Publishing: actual rendered component, 320/390/768/1280px layout, tabs, loading/empty/error recovery, filter, save, private draft transport, guest controls')
}finally{await browser?.close();rmSync(temp,{recursive:true,force:true})}
