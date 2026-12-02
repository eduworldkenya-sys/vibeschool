export const V3_JOIN_PATH: '/onlineteacherv3/join'
export function isRoomId(value: unknown): value is string
export function classroomJoinHref(room?: string | null): string
export function normalizeJoinDestination(value: unknown): string | null
export function parseClassroomInvitation(value: unknown, origin: string): string | null
export function resolveRoomQuery(params: Record<string, unknown>): {room: string | null; invalid: boolean}
