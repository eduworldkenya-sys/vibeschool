import {redirect} from 'next/navigation'
import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import {MiniLiveExplore} from '@/components/public/MiniLiveExplore'
export const dynamic='force-dynamic'
export default async function ProMiniPublishing(){
 const account=await readV3Account(await identityClient())
 if(!account)redirect('/onlineteacherv3')
 // Reuse the existing creator composer, safety checks, interactions and release flags.
 return <MiniLiveExplore enabled={process.env.NEXT_PUBLIC_MINI_LESSONS_BACKEND_ENABLED==='true'} directPostingEnabled={process.env.MINI_TEACHER_PHOTO_POSTING_ENABLED==='true'}/>
}
