import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// The shared V3 shell owner calls this before the existing script hashing step.
// Insert only inside the approved creator-tools IIFE; leave the markup, styles
// and script count unchanged. Reuse the canonical microphone source directly.
export function bindV3CreatorShell(source:string):string{
  const studioEntry="function hostStudio(){if(!guard('studio'))return;P.hidden=true;$('app').inert=false;summary.hidden=true;if(studioMode==='ended'){studioMode='prepare';view='draft';session=null;program=null;programBlank=false;resetInspectorLabels();render();updateMode()}R.hidden=false;R.innerHTML=I(isHostLive()?'users':'home')+(isHostLive()?'Switch to Viber':'VibeClass home');requestAnimationFrame(fit)}"
  if(source.split(studioEntry).length!==2)throw Error('Unexpected approved V3 Studio entry')
  const persistentStudioEntry="function hostStudio(){if(!guard('studio'))return;window.location.assign('/onlineteacherv3/studio')}"
  const anchor="if(location.hash==='#companion')uOpen('companion');"
  if(source.split(anchor).length!==2)throw Error('Unexpected V3 creator binding anchor')
  const mic=readFileSync(join(process.cwd(),'lib/live/mesh-mic.mjs'),'utf8').replace('export class MicController','class MicController')
  const tools=readFileSync(join(process.cwd(),'lib/onlineteacherv3/creator-tools.mjs'),'utf8')
  const expected="import {MicController} from '../live/mesh-mic.mjs'"
  if(!tools.startsWith(expected))throw Error('Unexpected creator media import')
  const inline=tools.slice(expected.length).replace(/^export /gm,'')
  const binding=readFileSync(join(process.cwd(),'lib/onlineteacherv3/creator-shell-binding.js'),'utf8')
  const publishing=readFileSync(join(process.cwd(),'lib/onlineteacherv3/publishing-shell-binding.js'),'utf8')
  const body=[mic,inline,binding,publishing].join('\n;\n')
  if(/<\/script/i.test(body)||/^\s*(?:import|export)\s/m.test(body))throw Error('Invalid inline creator binding')
  // Insert after Discovery/Scheduling's earlier anchor, before initial rendering.
  const lateAnchor="applyTheme();if(restoreSignInReturn())return;go('home');"
  if(source.split(lateAnchor).length!==2)throw Error('Unexpected V3 ads binding anchor')
  const ads=readFileSync(join(process.cwd(),'lib/onlineteacherv3/ads-shell-binding.js'),'utf8')
  if(/<\/script/i.test(ads)||/^\s*(?:import|export)\s/m.test(ads))throw Error('Invalid inline ads binding')
  return source.replace(studioEntry,()=>persistentStudioEntry).replace(anchor,()=>body+'\n;\n'+anchor).replace(lateAnchor,()=>ads+'\n;\n'+lateAnchor)
}
