import {notFound,redirect} from 'next/navigation'
import {identityClient} from '@/lib/identity/server'
import {readV3Account} from '@/app/onlineteacherv3/account'
import {ownedProPublication,PublishingError} from '@/lib/pro-publishing/server'
import {PublicationEditor} from '@/components/global/publish/PublicationEditor'
export const dynamic='force-dynamic'
export default async function ProPublicationEdit({params}:{params:Promise<{id:string}>}){
 const {id}=await params,db=await identityClient(),account=await readV3Account(db)
 if(!account)redirect('/onlineteacherv3')
 let row
 try{row=await ownedProPublication(db,account.id,id)}catch(e){if(e instanceof PublishingError&&(e.status===404||e.status===400))notFound();throw e}
 if(!['draft','unpublished'].includes(row.status))notFound()
 return <PublicationEditor authorId={account.id} format={row.format==='ebook'?'ebook':'vibepress'} publicationId={row.id} proKind={row.kind}/>
}
