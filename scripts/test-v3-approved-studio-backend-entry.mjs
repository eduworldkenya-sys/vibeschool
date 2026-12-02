import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {bindV3CreatorShell} from '../lib/onlineteacherv3/creator-shell-source.ts'

const html=readFileSync(new URL('../app/onlineteacherv3/VibeSchool-Pro-Universal.html',import.meta.url),'utf8')
const page=readFileSync(new URL('../app/onlineteacherv3/studio/page.tsx',import.meta.url),'utf8')
const editor=readFileSync(new URL('../components/live-classroom/LiveTeachingLibrary.tsx',import.meta.url),'utf8')
const transport=readFileSync(new URL('../lib/onlineteacherv3/studio-commands.ts',import.meta.url),'utf8')

test('approved V3 Studio entry routes into the existing persistent editor',()=>{
  const bound=bindV3CreatorShell(html)
  assert.match(bound,/function hostStudio\(\)\{if\(!guard\('studio'\)\)return;window\.location\.assign\('\/onlineteacherv3\/studio'\)\}/)
  assert.match(page,/return <LiveClassroom[^\n]*launchOnly/)
  assert.match(editor,/command\('materials_list'\)/)
  assert.match(editor,/command\('materials_get'/)
  assert.match(editor,/command\('materials_save'/)
  assert.match(transport,/action==='materials_save'/)
  assert.match(transport,/call\('materials_save'/)
  assert.match(editor,/boardPages/)
  assert.match(editor,/autoSave/)
  assert.match(editor,/notes/)
})
