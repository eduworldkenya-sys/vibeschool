import type { identityClient } from '../identity/server'
export class ProChatError extends Error {
  constructor(status: number, message: string)
  readonly status: number
}
export function runProChatCommand(db: Awaited<ReturnType<typeof identityClient>>, owner: string, command: unknown): Promise<unknown>
