import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {extractNeutralStudioShell,neutralStudioShellPayload} from '../lib/onlineteacherv3/neutral-studio-shell.mjs'

const source=readFileSync('app/onlineteacherv3/VibeSchool-Pro-Universal.html','utf8')
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex')
const expectedIds=['app','work','stage','modeChip','sessionClock','nav','thumbs','tools','programStage','inspector','bottom']
const classes=['rail','center','right','top','title-edit','railhead','righthead','stagefoot']
const layout=extractNeutralStudioShell(source)
test('reviewed original layout: exact 19 unique slots and unchanged first stylesheet',()=>{
 assert.equal(layout.version,1)
 assert.equal(layout.html.length,796)
 assert.equal(layout.css.length,33089)
 assert.equal(layout.css,source.match(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/i)[1])
 assert.equal(sha(layout.html),layout.htmlSha256)
 assert.equal(sha(layout.css),layout.styleSha256)
 assert.equal(layout.htmlSha256,'c02e0787ce7b186c40b7b6ff693ac9d96ad0da78626dd3d27aff087061f8b32e')
 for(const id of expectedIds)assert.equal([...layout.html.matchAll(new RegExp('id="'+id+'"','g'))].length,1,id)
 const actualClasses=[...layout.html.matchAll(/class="([^"]+)"/g)].flatMap(match=>match[1].split(' '))
 for(const cls of classes)assert.equal(actualClasses.filter(item=>item===cls).length,1,cls)
 assert.equal([...layout.html.matchAll(/<(?!\/)[a-z]+(?:\s[^>]*?)?>/g)].length,22)
 assert.deepEqual(extractNeutralStudioShell(source),layout)
})
test('neutral markup has no private controls, executable elements or network attributes',()=>{
 assert.doesNotMatch(layout.html,/<(?:script|iframe|input|button|select|textarea|svg|form|img|a|object|embed|video|audio|link|style|meta)\b|contenteditable|data-icon|data-cmd|\son\w+=|\s(?:src|href|action|srcdoc)=|__v3Account|slideTitle|slideBody|rehearse|prepare|saved|livePresent/i)
 assert.deepEqual(Object.keys(layout).sort(),['css','fragmentSha256','html','htmlSha256','styleSha256','version'])
})
test('account bootstrap and unrelated runtime canaries are not in payload',()=>{
 const injected=source.replace('</head>','<script>window.__v3Account={private:"CANARY_PRIVATE_ACCOUNT"}</script></head>')+'<script>const draft="CANARY_PRIVATE_DRAFT"</script>'
 assert.notEqual(injected,source)
 const result=neutralStudioShellPayload(()=>injected)
 assert.equal(result.status,200)
 assert.deepEqual(JSON.parse(result.body),layout)
 assert.doesNotMatch(result.body,/CANARY_PRIVATE_ACCOUNT|CANARY_PRIVATE_DRAFT|__v3Account/)
})
const start='<body><div class="app" id="app">'
const nav='<nav class="nav" id="nav"></nav>'
for(const [name,find,replacement] of [
 ['script injection',nav,'<nav class="nav" id="nav"><script>alert(1)</script></nav>'],
 ['inline handler','<header class="top">','<header class="top" onclick="bad()">'],
 ['duplicate slot',nav,nav+nav],
 ['missing slot',nav,''],
 ['CSS import','<style>','<style>@import "https://example.invalid/a.css";'],
 ['CSS network URL','<style>','<style>body{background:url(https://example.invalid/a)}'],
 ['CSS declaration drift','<style>','<style>body{color:red}'],
 ['retained private text','>VibeStudio</div>','>CANARY_PRIVATE_TEXT</div>'],
 ['boundary drift',start,'<body><div class="app altered" id="app">'],
 ['duplicate source boundary',start,start+start]
]){
 test('fails closed: '+name,()=>{
  assert.ok(source.includes(find))
  const changed=source.replace(find,replacement)
  assert.notEqual(changed,source)
  assert.throws(()=>extractNeutralStudioShell(changed),/Unreviewed Studio shell contract/)
  const result=neutralStudioShellPayload(()=>changed)
  assert.equal(result.status,503)
  assert.deepEqual(JSON.parse(result.body),{error:'Studio layout unavailable.'})
  assert.doesNotMatch(result.body,/CANARY|example\.invalid|<script/)
 })
}
test('transport is no-store, non-executable and does not leak filesystem failures',()=>{
 const good=neutralStudioShellPayload(()=>source)
 assert.equal(good.status,200)
 assert.deepEqual(JSON.parse(good.body),layout)
 assert.match(good.headers['Content-Type'],/^application\/json/)
 assert.match(good.headers['Cache-Control'],/no-store/)
 assert.equal(good.headers['X-Content-Type-Options'],'nosniff')
 assert.match(good.headers['Content-Security-Policy'],/default-src 'none'/)
 assert.equal(Object.keys(good.headers).some(key=>key.toLowerCase()==='set-cookie'),false)
 const bad=neutralStudioShellPayload(()=>{throw Error('CANARY_PRIVATE_FILESYSTEM')})
 assert.equal(bad.status,503)
 assert.deepEqual(bad.headers,good.headers)
 assert.doesNotMatch(bad.body,/CANARY_PRIVATE_FILESYSTEM/)
 assert.deepEqual(JSON.parse(bad.body),{error:'Studio layout unavailable.'})
})
