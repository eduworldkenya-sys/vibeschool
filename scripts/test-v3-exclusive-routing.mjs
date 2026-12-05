import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as join from '../lib/live/v3-join-route.mjs'

function load(path, imports={}) {
  const exports={}
  const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
  runInNewContext(code,{exports,URL,console,process:{env:{}},require(name){if(!(name in imports))throw Error('unexpected import '+name);return imports[name]}})
  return exports
}
const routing=load('lib/auth-routing.ts')
const room='00000000-0000-4000-8000-000000000001'
for(const path of ['/','/home','/welcome','/login/global','/onlineteacherv1','/onlineteacherv2','/onlineteacherv3','/onlineteacherv1/live','/onlineteacherv1/schedule']) {
  assert.equal(routing.publicV3Destination(path,join.normalizeJoinDestination),'/')
}
for(const version of [1,2,3]) {
  assert.equal(routing.publicV3Destination('/onlineteacherv'+version+'/join?room='+room,join.normalizeJoinDestination),'/vibeclass/join?room='+room)
  assert.equal(routing.publicV3Destination('/onlineteacherv'+version+'/join?room=invalid',join.normalizeJoinDestination),'/vibeclass/join?invalid=1')
}
for(const bad of ['//evil.test','https://evil.test','/%5cevil.test','/student/live?resumeRoom='+room,'/teacher/pulse','/parent','/admin','/api/onlineteacherv1','/join?role=teacher'])assert.equal(routing.publicV3Destination(bad,join.normalizeJoinDestination),null)
for(const malicious of ['/public/../admin','/public/%2e%2e/admin','/public/%252e%252e/admin','/%252f%252fevil.test'])assert.equal(routing.safeInternalPath(malicious),null)
assert.equal(routing.roleCanVisit('parent','/teacher/pulse'),false)
assert.equal(routing.roleCanVisit('teacher','/student'),false)
assert.equal(routing.roleCanVisit('student','/admin'),false)
assert.equal(routing.roleCanVisit('teacher','/teacher/pulse'),true)

function mockUrl(value) {
  const url=new URL(value)
  url.clone=()=>mockUrl(url.href)
  return url
}
const response=(kind,url)=>({kind,url:url?.href,headers:new Map(),cookies:{getAll:()=>[],set(){}}})
for(const role of [null,'teacher','student','parent','unaffiliated']) {
  let authCalls=0
  const {middleware}=load('middleware.ts',{
    '@/lib/learner/learning-levels':{POST_SECONDARY_PUBLIC_ENABLED:true,isMutedPostSecondaryPublication:()=>false,isGeneralStoryRoute:()=>false},
    '@/lib/vibetwin-availability':{VIBETWIN_ENABLED:false},
    '@supabase/ssr':{createServerClient(){authCalls++;throw Error('Public routing must not resolve school authority for '+role)}},
    'next/server':{NextResponse:{redirect:u=>response('redirect',u),rewrite:u=>response('rewrite',u),next:()=>response('next')}},
    '@/lib/auth-routing':routing,
    '@/lib/live/v3-join-route.mjs':join,
  })
  for(const host of ['vibeschool.co.ke','www.vibeschool.co.ke']) {
    let req={method:'GET',nextUrl:mockUrl('https://'+host+'/'),cookies:{getAll:()=>role?[{name:'fixture-role',value:role}]:[]}}
    let result=await middleware(req)
    if(host.startsWith('www.')) {
      assert.equal(result.url,'https://vibeschool.co.ke/')
      result=await middleware({...req,nextUrl:mockUrl(result.url)})
    }
    assert.equal(result.kind,'rewrite')
    assert.equal(result.url,'https://vibeschool.co.ke/onlineteacherv3')
    for(const path of ['/welcome','/login/global','/onlineteacherv1','/onlineteacherv2','/onlineteacherv2/join?room='+room]) {
      const out=await middleware({...req,nextUrl:mockUrl('https://vibeschool.co.ke'+path)})
      assert.equal(out.url,'https://vibeschool.co.ke'+routing.publicV3Destination(path,join.normalizeJoinDestination))
    }
  }
  for (const target of ['/login','/login?redirect=%2Fonlineteacherv1','/login?redirect=https%3A%2F%2Fevil.test']) {
    const out=await middleware({method:'GET',nextUrl:mockUrl('https://vibeschool.co.ke'+target),cookies:{getAll:()=>[]}})
    assert.equal(out.kind,'redirect')
    assert.equal(out.url,'https://vibeschool.co.ke/')
  }
  assert.equal(authCalls,0)
}
console.log('V3 exclusive public routing and role-isolation fixtures passed.')

const approved = readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const composed = routing.bindV3PublicShare(approved)
const legacyShare = "url:'https://vibeschool.co.ke/onlineteacherv2'"
const canonicalShare = "url:'https://vibeschool.co.ke/'"
assert.ok(approved.includes(legacyShare))
assert.equal(composed,approved.replace(legacyShare,canonicalShare))
assert.equal(routing.bindV3PublicShare(composed),composed)
const shellRoute = readFileSync('app/onlineteacherv3/route.ts','utf8')
assert.ok(shellRoute.includes('const source = bindV3PublicShare(readFileSync('))
assert.ok(shellRoute.includes('bindV3CreatorShell(source)'))
assert.ok(shellRoute.includes('bindV3OfficialPublicPaths('))
assert.throws(()=>routing.bindV3PublicShare('missing share handler'),/Unexpected V3 Studio share anchor/)
// Execute the actual transformed share case with native and clipboard fixtures.
const shareCase = composed.match(/case'share':\{let data=\{title:'VibeSchool',url:'[^']+'\};try\{if\(navigator.share\).*?break\}/)?.[0]
assert.ok(shareCase)
for (const mode of ['native','clipboard','fallback']) {
  let actual
  const navigator = mode==='native'?{share:async data=>{actual=data.url}}:
    {clipboard:{writeText:async url=>{if(mode==='fallback')throw Error('blocked');actual=url}}}
  await runInNewContext('(async()=>{switch("share"){'+shareCase+'}})()',{navigator,uStatus:value=>{if(mode==='fallback')actual=value}})
  assert.equal(actual,'https://vibeschool.co.ke/')
}
const official = routing.bindV3OfficialPublicPaths(composed + " '/api/onlineteacherv3/studio' '/onlineteacherv3/studio' '/onlineteacherv3/output'")
assert.ok(official.includes('<title>VibeSchool — Teach. Learn. Connect.</title>'))
assert.ok(official.includes('class="u-tagline">Teach. Learn. Connect.'))
assert.ok(official.includes("'/api/onlineteacherv3/studio'"))
assert.ok(official.includes("'/vibestudio'"))
assert.ok(official.includes("'/vibeclass/output'"))
assert.equal(routing.publicV3Destination('/onlineteacherv3/join?resumeRoom='+room,join.normalizeJoinDestination),'/vibeclass/join?room='+room)
assert.equal(routing.publicV3Destination('/onlineteacherv3/join?room='+room+'&room='+room,join.normalizeJoinDestination),'/vibeclass/join?invalid=1')
assert.equal(routing.publicV3Destination('/onlineteacherv3/resources/upload?tab=files',join.normalizeJoinDestination),'/vibeschool/resources/upload?tab=files')
assert.equal(routing.publicImplementationPath('/vibeschool/resources/upload'),'/onlineteacherv3/resources/upload')
assert.equal(routing.publicImplementationPath('/vibeclass/join'),'/onlineteacherv3/join')
assert.equal(routing.publicImplementationPath('/join'),null)
assert.equal(join.parseClassroomInvitation('/onlineteacherv3/join?resumeRoom='+room,'https://vibeschool.co.ke'),null)
assert.equal(join.normalizeJoinDestination('/vibeclass/join?room='+room+'&'),null)
assert.equal(join.normalizeJoinDestination('/vibeclass/join?room='+room+'&resumeRoom=00000000-0000-4000-8000-000000000002'),null)
assert.equal(routing.publicImplementationPath('/api/onlineteacherv3/account'),null)
console.log('Studio sharing, official runtime branding, legacy invitations and internal aliases passed; approved HTML unchanged.')
