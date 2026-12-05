import Link from 'next/link'
import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import PublicPersonProfile from './PublicPersonProfile'
export const dynamic='force-dynamic'
export default async function V3PublicProfilePage({params}:{params:Promise<{username:string}>}){
 const {username}=await params
 if(!/^[a-z][a-z0-9_]{2,23}$/.test(username))return <main><h1>Profile unavailable</h1><Link href="/onlineteacherv3">Back to VibeSchool</Link></main>
 const account=await readV3Account(await identityClient())
 return <PublicPersonProfile key={username+':'+(account?.id??'guest')} username={username} userId={account?.id??null}/>
}
