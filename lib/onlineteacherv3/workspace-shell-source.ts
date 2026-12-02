import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export function bindV3WorkspaceShell(source:string):string{
 const anchor="if(location.hash==='#companion')uOpen('companion');"
 if(source.split(anchor).length!==2)throw Error('Unexpected V3 workspace binding anchor')
 const workspace=readFileSync(join(process.cwd(),'lib/onlineteacherv3/workspace-shell-binding.js'),'utf8')
 if(/<\/script/i.test(workspace)||/^\s*(?:import|export)\s/m.test(workspace))throw Error('Invalid inline workspace binding')
 return source.replace(anchor,()=>workspace+'\n;\n'+anchor)
}
