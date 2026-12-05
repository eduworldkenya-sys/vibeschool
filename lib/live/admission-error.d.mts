export function classroomAdmissionError(error: unknown): {status:number;message:string}
export function confirmClassroomAdultAge(
 data:FormData,
 expectedUserId:string,
 getClient:()=>Promise<{
  auth:{getUser:()=>PromiseLike<{data:{user:{id:string}|null};error:unknown}>}
  rpc:(name:'vibe_live_learning_age',args:{p_confirm:true})=>PromiseLike<{data:unknown;error:unknown}>
 }>
):Promise<string|null>
