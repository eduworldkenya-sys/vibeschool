import PreviewFixture from './PreviewFixture'

export const dynamic = 'force-static'
export const metadata = {title:'Classroom design review',robots:{index:false,follow:false,noarchive:true}}

// Public sample-content design review only. No account, identity, live
// session, private data, or privileged action is used by this adapter.
export default function ClassroomPreviewPage(){
  return <PreviewFixture/>
}
