import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import test from 'node:test'

const read=(path)=>readFileSync(new URL(path,import.meta.url),'utf8')
const api=read('../app/api/onlineteacherv3/workspace/route.ts')
const binding=read('../lib/onlineteacherv3/workspace-shell-binding.js')
const migration=read('../supabase/migrations/20261202090000_v3_personal_workspace_preferences.sql')
const shell=read('../app/onlineteacherv3/route.ts')

test('Personal Workspace API uses the canonical active account and existing authorities',()=>{
  assert.match(api,/readV3Account\(db\)/)
  assert.match(api,/const db=await identityClient\(\),owner=await accountId\(db\)/)
  assert.match(api,/get_my_library/)
  assert.match(api,/get_continue_reading/)
  assert.match(api,/vibe_reading_sessions/)
  assert.match(api,/learning_resources/)
  assert.match(api,/notifications/)
  assert.match(api,/toggle_publication_save/)
  assert.match(api,/\.eq\('viewer_id',owner\)/)
  assert.match(api,/\.eq\('created_by',owner\)/)
  assert.match(api,/\.eq\('user_id',owner\)/)
  assert.doesNotMatch(api,/service_role|students\.id|learner_id/)
})

test('preferences extend the auth-owned profile without a second store',()=>{
  assert.match(migration,/alter table public\.profiles[\s\S]*add column if not exists preferences jsonb/)
  assert.match(migration,/grant select \(preferences\), update \(preferences\)/)
  assert.match(migration,/jsonb_typeof\(preferences\)='object'/)
  assert.doesNotMatch(migration,/create table/i)
})

test('approved V3 shell composes the personal workspace adapter',()=>{
  assert.match(shell,/bindV3WorkspaceShell\(bindV3DiscoveryShell/)
  for(const section of ['saved','reading','activity','resources','notifications','preferences'])assert.ok(binding.includes("['"+section+"'"),section)
  assert.match(binding,/data-do="go:workspace"/)
  assert.match(binding,/workspace-save-publication/)
  assert.match(binding,/workspace-save-preferences/)
  assert.match(binding,/workspace-mark-all-read/)
  assert.match(binding,/cache:'no-store'/)
})

test('open action rejects external and protocol-relative destinations',()=>{
  let assigned=[]
  const context=createContext({
    window:{__v3Account:null}, user:null, route:'home',
    page(){return ''},renderProduct(){},hubHome(){return ''},v3DiscoveryMarkup(){return ''},hubAction(){return false},
    P:{querySelector(){return null}}, document:{createElement(){return {dataset:{},setAttribute(){},innerHTML:'',type:'button'} }},
    Node:{TEXT_NODE:3}, location:{assign(value){assigned.push(value)}},
    E:String, B:(label,icon,action)=>'<button data-do="'+action+'">'+label+'</button>', I:()=>'', title:()=>'',
    fetch:async()=>({ok:false,status:401,json:async()=>({})}), toast(){}, prefs:{}, applyTheme(){}, $(){return null},
    console, URL, Date, Math, Object, Array, String, Boolean, Error, encodeURIComponent,
  })
  runInContext(binding,context)
  runInContext("hubAction('workspace-open','//attacker.example/path'); hubAction('workspace-open','https://attacker.example/path'); hubAction('workspace-open','/read/textbook/ok');",context)
  assert.deepEqual(assigned,['/read/textbook/ok'])
})
