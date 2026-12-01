import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// The shared V3 shell owner calls this before the existing script hashing step.
// Insert only inside the approved creator-tools IIFE; leave the markup, styles
// and script count unchanged. Reuse the canonical microphone source directly.
export function bindV3CreatorShell(source:string):string{
  const anchor="if(location.hash==='#companion')uOpen('companion');"
  if(source.split(anchor).length!==2)throw Error('Unexpected V3 creator binding anchor')
  const read=(path:string)=>readFileSync(join(process.cwd(),path),'utf8')
  const mic=read('lib/live/mesh-mic.mjs').replace('export class MicController','class MicController')
  const tools=read('lib/onlineteacherv3/creator-tools.mjs')
  const expected="import {MicController} from '../live/mesh-mic.mjs'"
  if(!tools.startsWith(expected))throw Error('Unexpected creator media import')
  const inline=tools.slice(expected.length).replace(/^export /gm,'')
  const binding=read('lib/onlineteacherv3/creator-shell-binding.js')
  const body=[mic,inline,binding].join('\n;\n')
  if(/<\/script/i.test(body)||/^\s*(?:import|export)\s/m.test(body))throw Error('Invalid inline creator binding')
  return source.replace(anchor,()=>body+'\n;\n'+anchor)
}
