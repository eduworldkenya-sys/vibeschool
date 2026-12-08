import {identityClient} from '@/lib/identity/server'
import PreviewFixture from './PreviewFixture'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const metadata = {title:'Classroom design review',robots:{index:false,follow:false,noarchive:true}}

type AccessResult = 'owner' | 'signin' | 'denied' | 'unavailable'

// No identity details or authorization failure internals are rendered.
// Missing sessions have a recovery path rather than an indistinguishable 404.
async function previewAccess(): Promise<AccessResult> {
  try {
    const client = await identityClient()
    const {data:{user},error} = await client.auth.getUser()
    if (error) {
      return !user && error.name === 'AuthSessionMissingError' ? 'signin' : 'unavailable'
    }
    if (!user) return 'signin'
    if (!user.email_confirmed_at) return 'denied'
    const [owner,access] = await Promise.all([client.rpc('is_platform_owner'),client.rpc('get_my_auth_access_state')])
    const state = access.data
    if (owner.error || access.error || typeof owner.data !== 'boolean' ||
        !state || typeof state !== 'object' || Array.isArray(state)) return 'unavailable'
    return owner.data === true && state.authenticated === true &&
      state.account_status === 'active' && state.is_anonymized === false ? 'owner' : 'denied'
  } catch {
    return 'unavailable'
  }
}

function AccessRecovery({state}:{state:Exclude<AccessResult,'owner'>}) {
  const copy = {
    signin: {heading:'Sign in to review the classroom',description:'Open VibeSchool in a new tab and sign in with your authorized Google account.'},
    denied: {heading:'Founder access required',description:'This signed-in account is not authorized to review the classroom. Open VibeSchool, sign out if necessary, and sign in with your authorized Google account.'},
    unavailable: {heading:'Classroom access temporarily unavailable',description:'VibeSchool could not verify your access. Retry, or reopen VibeSchool and sign in again.'},
  }[state]
  return <main data-preview-access={state} style={{minHeight:'100dvh',display:'grid',placeItems:'center',padding:20,background:'#edf3fc',color:'#101c3c',fontFamily:'system-ui,sans-serif',boxSizing:'border-box'}}>
    <section aria-labelledby="preview-access-heading" style={{width:'100%',maxWidth:480,padding:28,background:'#fff',border:'1px solid #d8e2f1',borderRadius:20,boxSizing:'border-box',boxShadow:'0 8px 24px #10234f12'}}>
      <div style={{color:'#0755ef',fontSize:18,fontWeight:750,marginBottom:16}}>VibeSchool</div>
      <h1 id="preview-access-heading" style={{fontSize:24,lineHeight:1.3,margin:'0 0 12px'}}>{copy.heading}</h1>
      <p style={{lineHeight:1.6,margin:'0 0 20px'}}>{copy.description}</p>
      <a data-preview-signin href="/" target="_blank" rel="noopener noreferrer" style={{display:'block',padding:'12px 16px',borderRadius:10,background:'#0755ef',color:'#fff',textAlign:'center',textDecoration:'none',fontWeight:650}}>Open VibeSchool and sign in</a>
      <p style={{fontSize:14,lineHeight:1.5,margin:'16px 0 12px'}}>After signing in, return to this tab and select Check access again. The review stays at this address.</p>
      <a data-preview-retry href="/classroom-preview" style={{display:'block',padding:'12px 16px',borderRadius:10,border:'1px solid #b7c9e7',color:'#0755ef',textAlign:'center',textDecoration:'none',fontWeight:650}}>Check access again</a>
      <p style={{fontSize:13,color:'#526581',margin:'18px 0 0'}}>Founder design review only. No live classroom session is connected.</p>
    </section>
  </main>
}

// This is a founder-only review route, not a classroom join or session authority.
export default async function ClassroomPreviewPage() {
  const state = await previewAccess()
  if (state !== 'owner') return <AccessRecovery state={state}/>
  return <PreviewFixture/>
}
