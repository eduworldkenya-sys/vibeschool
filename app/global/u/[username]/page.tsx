import {redirect} from 'next/navigation'
export default async function RetiredProfilePage({params}:{params:Promise<{username:string}>}){
 const {username}=await params
 redirect(/^[a-z][a-z0-9_]{2,23}$/.test(username)?'/vibeschool/profile/'+encodeURIComponent(username):'/onlineteacherv3')
}
