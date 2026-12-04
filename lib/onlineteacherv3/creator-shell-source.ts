import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// The shared V3 shell owner calls this before the existing script hashing step.
// Insert only inside the approved creator-tools IIFE; leave the markup, styles
// and script count unchanged. Reuse the canonical microphone source directly.
export function bindV3CreatorShell(source:string):string{
  const anchor="if(location.hash==='#companion')uOpen('companion');"
  if(source.split(anchor).length!==2)throw Error('Unexpected V3 creator binding anchor')
  const mic=readFileSync(join(process.cwd(),'lib/live/mesh-mic.mjs'),'utf8').replace('export class MicController','class MicController')
  const tools=readFileSync(join(process.cwd(),'lib/onlineteacherv3/creator-tools.mjs'),'utf8')
  const expected="import {MicController} from '../live/mesh-mic.mjs'"
  if(!tools.startsWith(expected))throw Error('Unexpected creator media import')
  const inline=tools.slice(expected.length).replace(/^export /gm,'')
  const joinSource=readFileSync(join(process.cwd(),'lib/live/v3-join-route.mjs'),'utf8').replace(/^export /gm,'')
  const joinHelpers='const {classroomJoinHref,parseClassroomInvitation,isRoomId}=(()=>{\n'+joinSource+'\nreturn {classroomJoinHref,parseClassroomInvitation,isRoomId}\n})()'
  const binding=[joinHelpers,readFileSync(join(process.cwd(),'lib/onlineteacherv3/creator-shell-binding.js'),'utf8')].join('\n;\n')
  const archive=readFileSync(join(process.cwd(),'lib/onlineteacherv3/archive-shell-binding.js'),'utf8')
  const publishing=readFileSync(join(process.cwd(),'lib/onlineteacherv3/publishing-shell-binding.js'),'utf8')
  const materialModel=readFileSync(join(process.cwd(),'lib/onlineteacherv3/studio-materials-model.mjs'),'utf8').replace(/^export \{[^\n]*\}\s*$/m,'')
  const materialShell=readFileSync(join(process.cwd(),'lib/onlineteacherv3/studio-materials-shell.js'),'utf8')
  const portableShell=readFileSync(join(process.cwd(),'lib/onlineteacherv3/studio-portable-shell.js'),'utf8')
  const continuity=readFileSync(join(process.cwd(),'lib/onlineteacherv3/continuity-shell-binding.js'),'utf8')
  const workspace=readFileSync(join(process.cwd(),'lib/onlineteacherv3/workspace-shell-binding.js'),'utf8')
  const geometry=readFileSync(join(process.cwd(),'lib/live/workspace-fit.mjs'),'utf8').replace(/^export /gm,'')
  const body=[mic,inline,binding,archive,materialModel,materialShell,portableShell,publishing].concat(continuity,geometry,workspace).join('\n;\n')
  if(/<\/script/i.test(body)||/^\s*(?:import|export)\s/m.test(body))throw Error('Invalid inline creator binding')
  // Insert after Discovery/Scheduling's earlier anchor, before initial rendering.
  const lateAnchor="applyTheme();if(restoreSignInReturn())return;go('home');"
  if(source.split(lateAnchor).length!==2)throw Error('Unexpected V3 ads binding anchor')
  const ads=readFileSync(join(process.cwd(),'lib/onlineteacherv3/ads-shell-binding.js'),'utf8')
  if(/<\/script/i.test(ads)||/^\s*(?:import|export)\s/m.test(ads))throw Error('Invalid inline ads binding')
  return source.replace(anchor,()=>body+'\n;\n'+anchor).replace(lateAnchor,()=>ads+'\n;\n'+lateAnchor)
}
