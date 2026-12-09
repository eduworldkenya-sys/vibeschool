import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {neutralStudioShellPayload} from '@/lib/onlineteacherv3/neutral-studio-shell.mjs'

export const runtime='nodejs'
export const dynamic='force-dynamic'

export function GET(){
 const result=neutralStudioShellPayload(()=>readFileSync(join(process.cwd(),'app','onlineteacherv3','VibeSchool-Pro-Universal.html'),'utf8'))
 return new Response(result.body,{status:result.status,headers:result.headers})
}
