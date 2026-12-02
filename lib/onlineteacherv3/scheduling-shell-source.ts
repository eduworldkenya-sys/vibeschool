import {readFileSync} from 'node:fs'
import {join} from 'node:path'

// Compose after the existing creator shell. Do not change the approved markup,
// script count, CSP, canonical identity, or VibeClass admission.
export function bindV3SchedulingShell(source:string):string {
  const replaceOnce=(html:string,anchor:string,value:string)=>{
    if(html.split(anchor).length!==2)throw Error('Unexpected V3 scheduling anchor')
    return html.replace(anchor,()=>value)
  }
  const removeCases=(html:string,start:string,end:string)=>{
    if(html.split(start).length!==2||html.split(end).length!==2)throw Error('Unexpected V3 scheduling action anchor')
    const a=html.indexOf(start),b=html.indexOf(end)
    if(b<=a)throw Error('Invalid V3 scheduling action range')
    return html.slice(0,a)+html.slice(b)
  }
  let html=replaceOnce(source,"schedule=read('schedule',[]),bookings=read('bookings',[])","schedule=[],bookings=[]")
  html=removeCases(html,"case'book':","case'expert-edit':")
  html=removeCases(html,"case'schedule-new':","case'read-all':")
  if(/(?:read|write)\(['"](?:schedule|bookings)['"]/.test(html))throw Error('Unexpected local scheduling persistence')
  const client=readFileSync(join(process.cwd(),'lib/onlineteacherv3/scheduling-client.mjs'),'utf8').replace(/^export /gm,'')
  const binding=readFileSync(join(process.cwd(),'lib/onlineteacherv3/scheduling-shell-binding.js'),'utf8')
  const inline=';(()=>{\n'+client+'\n;\n'+binding+'\n})();\n'
  if(/<\/script/i.test(inline)||/^\s*(?:import|export)\s/m.test(inline))throw Error('Invalid inline scheduling binding')
  const anchor="if(location.hash==='#companion')uOpen('companion');"
  return replaceOnce(html,anchor,inline+anchor)
}
