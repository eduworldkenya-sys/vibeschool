import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export function bindV3PersonalShell(source:string):string{
 const anchor="if(location.hash==='#companion')uOpen('companion');"
 if(source.split(anchor).length!==2)throw Error('Unexpected V3 personal workspace binding anchor')
 const binding=readFileSync(join(process.cwd(),'lib/onlineteacherv3/personal-shell-binding.js'),'utf8')
 if(/<\/script/i.test(binding)||/^\s*(?:import|export)\s/m.test(binding))throw Error('Invalid inline personal workspace binding')
 return source.replace(anchor,()=>binding+'\n;\n'+anchor)
}
