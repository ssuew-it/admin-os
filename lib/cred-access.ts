export const CRED_MUTATIONS = ['setStatus', 'setOwner', 'setSLA', 'addNote']

/** Parametry odczytu przekazywane do CRED; null oznacza akcję spoza listy (np. dopisaną w Apps Script). */
export function credReadParams(query: URLSearchParams): Record<string, string> | null {
  const action = query.get('action')
  if (action === 'list') return { action }
  if (action === 'getCase') return { action, znak: query.get('znak') ?? '' }
  return null
}
