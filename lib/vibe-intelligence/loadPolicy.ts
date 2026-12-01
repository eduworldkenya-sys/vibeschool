/** Avoid overlapping account reloads without allowing one account to block another. */
export function shouldLoadProfile(current: string | null, next: string | null, refresh: boolean, pending: boolean, loading: boolean): boolean {
  if (current !== next) return true
  if (next === null) return false
  return refresh && !pending && !loading
}
