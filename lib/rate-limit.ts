import { createHmac } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const HOUR = 3600

/** Limity na godzinę. Kampusowe Wi-Fi ma wspólny adres IP, więc limit IP jest celowo wysoki. */
export const LIMITS = {
  submitIp: { limit: 20, seconds: HOUR },
  // Potwierdzenie idzie na adres wpisany w formularzu — chroni cudzą skrzynkę przed zalaniem
  submitEmail: { limit: 5, seconds: HOUR },
  uploadIp: { limit: 60, seconds: HOUR },
} as const

export const LIMIT_MESSAGE = 'Zbyt wiele zgłoszeń w krótkim czasie. Spróbuj ponownie za godzinę.'

/** Na Vercelu oba nagłówki ustawia platforma, więc klient ich nie podrobi. */
export function clientIp(headers: Headers): string {
  return headers.get('x-real-ip')?.trim() || headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
}

/** true = można kontynuować. Awaria licznika nie blokuje przyjmowania wniosków. */
export async function withinLimit(db: SupabaseClient, name: keyof typeof LIMITS, value: string, secret: string): Promise<boolean> {
  const hash = createHmac('sha256', secret).update(value.trim().toLowerCase()).digest('hex')
  const { limit, seconds } = LIMITS[name]
  const { data, error } = await db.rpc('take_rate_limit', { p_key: `${name}:${hash}`, p_limit: limit, p_window_seconds: seconds })
  if (error) {
    console.error('Limit zgłoszeń nie działa:', error.message)
    return true
  }
  return data !== false
}
