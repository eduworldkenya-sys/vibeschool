export type ViberVoicePanel = {
  connectedIds: readonly string[]
  permittedId: string | null
  speakingId: string | null
  busy: boolean
  grant: (studentId:string)=>void
  revoke: (studentId:string)=>void
}
