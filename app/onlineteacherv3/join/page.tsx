import Link from 'next/link'
import { NativeInvitedClassroom } from '@/components/live-classroom/LiveClassroom'
import { readV3Account } from '@/app/onlineteacherv3/account'
import { identityClient } from '@/lib/identity/server'
import { resolveRoomQuery } from '@/lib/live/v3-join-route.mjs'
import JoinPanel from './JoinPanel'
import AgeConfirmationForm from './AgeConfirmationForm'
import { classroomAdmissionError, confirmClassroomAdultAge } from '@/lib/live/admission-error.mjs'
import { redirect } from 'next/navigation'
import { onboardingPath, readV3Onboarding, v3OnboardingEnabled } from '@/lib/onlineteacherv3/onboarding'
import { requiresClassroomOnboarding } from '@/components/v3-onboarding/form-model'
import { classroomJoinHref } from '@/lib/live/v3-join-route.mjs'

export const dynamic = 'force-dynamic'

export default async function JoinVibeClass({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  if(process.env.NEXT_PUBLIC_VIBE_LIVE_ENABLED!=='true')
    return <main><h1>VibeClass</h1><p role="status">Live classroom is not enabled.</p><Link href="/onlineteacherv3">Back to VibeSchool</Link></main>
  const params=await searchParams
  const {room,invalid}=resolveRoomQuery(params)
  if(!invalid&&room&&!params.room)redirect(classroomJoinHref(room))
  const client=await identityClient()
  const {data:{user},error}=await client.auth.getUser()
  if(error&&error.name!=='AuthSessionMissingError')return <main><h1>VibeClass</h1><p role="alert">Your account could not be verified. Refresh to try again.</p><Link href="/onlineteacherv3">Back to VibeSchool</Link></main>
  if(!room||invalid||!user)return <JoinPanel room={invalid?undefined:room??undefined} signedIn={!!user} invalid={invalid}/>
  // Direct invitations must provision the same canonical person as the V3 home,
  // including eligible existing institutional accounts. This grants no room access.
  const {data:person,error:identityError}=await client.rpc('vs_ensure_my_person_identity')
  if(identityError||!person||typeof person.identity_id!=='string')
    return <main><h1>VibeClass</h1><p role="alert">Your account identity could not be verified. Refresh to try again.</p><Link href="/onlineteacherv3">Back to VibeSchool</Link></main>
  if(v3OnboardingEnabled()){
    let onboarding
    try { onboarding=await readV3Onboarding(client) } catch { return <JoinPanel room={room} signedIn initialError="Could not check account eligibility. Refresh to try again."/> }
    if(requiresClassroomOnboarding(onboarding))redirect(onboardingPath(classroomJoinHref(room)))
  }
  const age=await client.rpc('vibe_live_learning_age',{p_confirm:false})
  if(age.error)return <JoinPanel room={room} signedIn initialError="Could not check classroom eligibility. Try again."/>
  if(age.data==='blocked')return <JoinPanel room={room} signedIn initialError="Your current account is not eligible to join. Contact support if you believe this classification is incorrect."/>
  if(age.data==='confirm'){
    if(v3OnboardingEnabled())return <JoinPanel room={room} signedIn initialError="Your account eligibility could not be resolved. Refresh to try again."/>
    const selectedRoom=room
    const expectedUserId=user.id
    const confirmAge=async(formData:FormData):Promise<string|null>=>{
      'use server'
      if(v3OnboardingEnabled())return 'Please complete account onboarding before joining.'
      const failure=await confirmClassroomAdultAge(formData,expectedUserId,identityClient)
      if(failure!==null)return failure
      redirect(classroomJoinHref(selectedRoom))
    }
    return <main style={{maxWidth:480,margin:'3rem auto',padding:24}}>
      <h1>Join VibeClass</h1>
      <p>VibeSchool's live classroom pilot is for adults aged 18 and over. Confirm your age once to continue with your existing Google account.</p>
      <AgeConfirmationForm confirmAge={confirmAge}/>
      <Link href="/vibeclass/join">Back to classrooms</Link>
    </main>
  }
  if(age.data!=='eligible')return <JoinPanel room={room} signedIn initialError="Could not check classroom eligibility. Try again."/>
  const invitation=await client.rpc('vibe_live_command',{p_action:'wait_status',p_class_id:null,p_session_id:room,p_version:null,p_payload:{host:false}})
  if(invitation.error||!invitation.data)return <JoinPanel room={room} signedIn initialError={classroomAdmissionError(invitation.error).message}/>
  // Preserve all existing server-side eligibility and room checks. The same
  // canonical account used by the native API must be resolved on this server.
  let account
  try { account=await readV3Account(client) } catch { return <JoinPanel room={room} signedIn initialError="Could not verify your VibeSchool account. Refresh to try again."/> }
  if(!account||account.id!==user.id)return <JoinPanel room={room} signedIn initialError="Your VibeSchool account could not be confirmed. Sign in again."/>
  // Only serializable, verified identity and room props cross this boundary.
  // Native admission controls registration before the shared renderer mounts.
  return <NativeInvitedClassroom room={room} expectedId={account.id}/>
}
