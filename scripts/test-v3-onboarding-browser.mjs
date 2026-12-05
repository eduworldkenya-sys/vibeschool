import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const deps=process.env.ONBOARDING_TEST_DEPS || '/tmp/live-test/node_modules'
const {build}=await import(pathToFileURL(join(deps,'esbuild/lib/main.js')).href)
const {chromium}=await import(pathToFileURL(join(deps,'playwright/index.mjs')).href)
const dir=await mkdtemp(join(tmpdir(),'v3-onboarding-browser-'))
let server,browser
try {
 await build({stdin:{contents:`import React from 'react'; import {createRoot} from 'react-dom/client'; import OnboardingClient from './app/v3-onboarding/OnboardingClient'; const old=new URLSearchParams(location.search).has('existing'); createRoot(document.getElementById('root')!).render(<OnboardingClient destination="/vibeclass/join?room=fixture-room" newAccount={!old} missing={{displayName:!old,username:!old,birthDate:!old,policies:true}} initialDisplayName={old?'':'Existing Google name'} policies={{terms:{label:'Terms of Service',href:'/legal/terms',version:'fixture-terms'},community:{label:'Community Guidelines',href:'/legal/aup',version:'fixture-community'},privacy:{label:'Privacy Policy',href:'/legal/privacy',version:'fixture-privacy'}}} currentYear={2026}/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'browser',format:'iife',jsx:'automatic',outdir:dir,entryNames:'fixture',loader:{'.module.css':'local-css'},logLevel:'warning'})
 const js=await readFile(join(dir,'fixture.js')),css=await readFile(join(dir,'fixture.css'))
 server=createServer((req,res)=>{if(req.url==='/fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}else if(req.url==='/fixture.css'){res.setHeader('Content-Type','text/css');res.end(css)}else if(req.url.startsWith('/vibeclass/join')){res.end('Fixture invitation destination')}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>body{margin:0;font-family:Arial,sans-serif}</style><div id="root"></div><script src="/fixture.js"></script>')}})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`
 browser=await chromium.launch({headless:true,args:['--no-sandbox']})
 const page=await browser.newPage({viewport:{width:320,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:1})
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 const submissions=[];await page.route('**/api/onlineteacherv3/onboarding',async route=>{const body=route.request().postDataJSON();if(body.action==='availability')await route.fulfill({json:{ok:true,available:body.username!=='taken'}});else{submissions.push(body);await route.fulfill({json:{ok:true}})}})
 await page.goto(origin);await page.getByRole('heading',{name:'Create your profile'}).waitFor()
 for(const width of [320,360,375,390,430]){await page.setViewportSize({width,height:780});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`overflow at ${width}px`)}
 await page.getByLabel('Display name').fill('New adult');await page.getByLabel('Choose your username').fill('@Taken');await page.getByText('Username unavailable',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Create account'}).isDisabled(),true)
 await page.getByLabel('Choose your username').fill('@NewAdult');await page.getByText('Username available',{exact:true}).waitFor();await page.getByLabel('Day',{exact:true}).selectOption('29');await page.getByLabel('Month',{exact:true}).selectOption('2');await page.getByLabel('Year',{exact:true}).selectOption('2000');await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Create account'}).click();await page.waitForURL('**/vibeclass/join?room=fixture-room')
 assert.deepEqual(submissions[0],{action:'complete',displayName:'New adult',username:'newadult',birthDate:'2000-02-29',acceptedPolicies:{terms:'fixture-terms',community:'fixture-community',privacy:'fixture-privacy'}})
 await page.goto(origin+'/?existing=1');await page.getByRole('heading',{name:'Complete your account'}).waitFor();assert.equal(await page.getByLabel('Display name').count(),0);assert.equal(await page.getByLabel('Choose your username').count(),0);assert.equal(await page.getByLabel('Day',{exact:true}).count(),0);await page.getByRole('checkbox').check();await page.getByRole('button',{name:'Continue'}).click();await page.waitForURL('**/vibeclass/join?room=fixture-room');assert.deepEqual(submissions[1],{action:'complete',acceptedPolicies:{terms:'fixture-terms',community:'fixture-community',privacy:'fixture-privacy'}});assert.deepEqual(errors,[])
 console.log('Portrait browser fixture: 320/360/375/390/430px, username availability, new/returning submission and invitation return PASS. Mock HTTP responses, not live Google authentication.')
} finally {await browser?.close();if(server)await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true})}
