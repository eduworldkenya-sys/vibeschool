// Navigation only. Never use an arbitrary referrer as a destination.
// Keep ordinary same-origin back navigation; direct/shared links return home.
/** @param {string} referrer @param {string} origin @param {number} historyLength @returns {'back'|'home'} */
export function publicationReturnAction(referrer, origin, historyLength) {
  if (!referrer || historyLength < 2) return 'home'
  try {
    const source = new URL(referrer)
    return (source.protocol === 'https:' || source.protocol === 'http:') && source.origin === origin ? 'back' : 'home'
  } catch {
    return 'home'
  }
}
