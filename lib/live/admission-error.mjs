// Only expose stable, explicitly recognized outcomes. Authorization and a
// missing/private room deliberately share a response; never echo DB details.
export function classroomAdmissionError(error) {
 const tag=typeof error?.message==='string'?error.message:''
 switch(tag){
  case 'live_session_closed':
   return {status:410,message:'This class has ended or its session has expired. Ask the teacher for a new invitation.'}
  case 'live_waiting_denied':
   return {status:403,message:'The teacher did not admit you to this class. Contact the teacher.'}
  case 'live_waiting_closed':
   return {status:409,message:'The waiting room is closed. Ask the teacher when you can join.'}
  case 'live_guardian_required':
  case 'live_guardian_review':
  case 'live_age_restricted':
   return {status:403,message:'Your account needs additional safeguarding approval before joining. Check your account or ask your guardian for help.'}
  case 'live_learner_required':
  case 'live_not_authorized':
   return {status:403,message:'You cannot join this classroom with your current account or invitation. Check your account eligibility or ask the teacher for access.'}
  default:
   if(error?.code==='42501')return {status:403,message:'You cannot join this classroom with your current account or invitation. Check your account eligibility or ask the teacher for access.'}
   return {status:503,message:'Could not verify classroom access. Try again.'}
 }
}
