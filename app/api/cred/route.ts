import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { logAudit } from '../../../lib/audit'
import { isActiveMember, isBoard } from '../../../lib/notifications/events'
import { CRED_MUTATIONS, credReadParams } from '../../../lib/cred-access'

type ProfileRow = { id: string; system_role: string }

// Klient działa w imieniu zalogowanego użytkownika, więc zapytania podlegają RLS jak w przeglądarce
function makeSupabase(token: string) {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } }
  )
}

// ─── Pomocnicza: autoryzacja użytkownika przez Supabase ───────────────────────
async function authorizeUser(request: Request) {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '')
  if (!token) return { user: null, supabase: null, error: 'Unauthorized' as const }

  const supabase = makeSupabase(token)
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return { user: null, supabase: null, error: 'Unauthorized' as const }

  return { user, supabase, error: null }
}

// ─── Pomocnicza: profil z rolą (samo zalogowanie nie wystarcza — konto może czekać na zatwierdzenie) ───
async function loadProfile(supabase: SupabaseClient, email: string): Promise<ProfileRow | null> {
  const { data } = await supabase.from('users').select('system_role, id').eq('email', email).maybeSingle()
  return data as ProfileRow | null
}

/* ═══════════════════════════════════════════════════════════════
   GET — tylko odczyt (list, getCase)
   Mutacje przez GET zwracają 405, żeby złapać stare wywołania.
   ═══════════════════════════════════════════════════════════════ */
export async function GET(request: Request) {
  try {
    const { user, supabase, error } = await authorizeUser(request)
    if (error || !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const profile = await loadProfile(supabase, user.email!)
    if (!isActiveMember(profile?.system_role)) {
      return Response.json({ error: 'Konto nie jest aktywne.' }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const action = searchParams.get('action') || ''

    // Blokuj mutacje przez GET
    if (CRED_MUTATIONS.includes(action)) {
      return Response.json(
        { error: `Akcja "${action}" wymaga metody POST. Zaktualizuj wywołanie po stronie frontendu.` },
        { status: 405 }
      )
    }

    // Read-only: wyłącznie list i getCase — token CRED nie może obsłużyć innych akcji
    const params = credReadParams(searchParams)
    if (!params) return Response.json({ error: `Nieznana akcja: "${action}"` }, { status: 400 })

    const credApiUrl = process.env.CRED_API_URL
    const credToken  = process.env.CRED_TOKEN

    const qs = new URLSearchParams({
      ...params,
      token: credToken!,
      autor: user.email!,
    }).toString()

    const res  = await fetch(`${credApiUrl}?${qs}`)
    const data = await res.json()
    return Response.json(data)

  } catch {
    return Response.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}

/* ═══════════════════════════════════════════════════════════════
   POST — mutacje (setStatus, setOwner, setSLA, addNote)
   Body: { action, znak, value/email/date/text, autor? }
   ═══════════════════════════════════════════════════════════════ */
export async function POST(request: Request) {
  try {
    const { user, supabase, error } = await authorizeUser(request)
    if (error || !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body   = await request.json()
    const action = body.action || ''

    if (!CRED_MUTATIONS.includes(action)) {
      return Response.json({ error: `Nieznana akcja: "${action}"` }, { status: 400 })
    }

    // Wymagana rola admin/superadmin dla mutacji
    const userData = await loadProfile(supabase, user.email!)
    if (!userData || !isBoard(userData.system_role)) {
      return Response.json(
        { error: 'Brak uprawnień. Wymagana rola: Admin.' },
        { status: 403 }
      )
    }

    const credApiUrl = process.env.CRED_API_URL
    const credToken  = process.env.CRED_TOKEN

    // Wysyłamy POST z JSON body do CRED Apps Script
    const res = await fetch(credApiUrl!, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...body,
        token: credToken,
        autor: user.email,
      }),
    })

    const data = await res.json()

    // Logujemy do audit_log AdminOS (niezależnie od CRED AUDIT_LOG)
    if (!data.error) {
      await logAudit({
        userId:     userData.id,
        action:     `cred.${action}`,
        entityType: 'cred_case',
        entityId:   body.znak || '',
        newValue:   body,
      }, supabase)
    }

    return Response.json(data)

  } catch {
    return Response.json({ error: 'Internal Server Error' }, { status: 500 })
  }
}
