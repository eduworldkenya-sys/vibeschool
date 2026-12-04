import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export function bindV3DiscoveryShell(source:string):string{
 const anchor="if(location.hash==='#companion')uOpen('companion');"
 if(source.split(anchor).length!==2)throw Error('Unexpected V3 discovery binding anchor')
 const discovery=readFileSync(join(process.cwd(),'lib/onlineteacherv3/discovery-shell-binding.js'),'utf8')
 if(/<\/script/i.test(discovery)||/^\s*(?:import|export)\s/m.test(discovery))throw Error('Invalid inline discovery binding')
 return source.replace(anchor,()=>discovery+'\n;\n'+anchor)
}
