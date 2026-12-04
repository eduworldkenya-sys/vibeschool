import { redirect } from 'next/navigation'

// Retired public screen. Restricted-feature eligibility and HQ review remain server-side.
export default function AdultVerificationPage(){
 redirect('/onlineteacherv3')
}
