import {NextRequest,NextResponse} from 'next/server'
import {identityClient} from '@/lib/identity/server'
import {PublishingError,readPublishing,writePublishing} from '@/lib/pro-publishing/server'
export const dynamic='force-dynamic'
function reply(body:object,status=200){return NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})}
function failure(error:unknown){return error instanceof PublishingError?reply({ok:false,message:error.message},error.status):reply({ok:false,message:'Publishing temporarily unavailable.'},503)}
export async function GET(req:NextRequest){try{return reply({ok:true,...await readPublishing(await identityClient(),req.nextUrl.searchParams)})}catch(error){return failure(error)}}
export async function POST(req:NextRequest){
 if(req.headers.get('origin')!==req.nextUrl.origin||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return reply({ok:false,message:'Invalid request origin.'},403)
 try{const raw=await req.text();if(raw.length>8192)return reply({ok:false,message:'Request too large.'},400);let body:unknown;try{body=JSON.parse(raw)}catch{return reply({ok:false,message:'Invalid request.'},400)}
 return reply({ok:true,...await writePublishing(await identityClient(),body)})}catch(error){return failure(error)}
}
