'use server'

import { after } from 'next/server'
import { headers } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { EXTERNAL_UPLOAD_PREFIX, FILES_BUCKET, externalFileError, sanitizeFileName, storagePath } from '../../lib/files'
import { contactEmailFromDescription, externalCaseInputError } from '../../lib/request-status'
import { resolveExternalSubmission } from '../../lib/notifications/resolve'
import { dispatch, supabaseStore } from '../../lib/notifications/dispatch'
import { loadBoard } from '../../lib/notifications/load'
import { sendEmail } from '../../lib/email'
import { externalSubmissionConfirmationTemplate } from '../../lib/email-templates'
import { LIMIT_MESSAGE, clientIp, withinLimit } from '../../lib/rate-limit'

function getServiceClient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured')
  }
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )
}

export type CalendarEvent = {
  id: string
  title: string
  date: string
  type: 'meeting'
}

/** Formularz jest publiczny: zwracamy same terminy posiedzeń, bez tytułów i bez zadań wewnętrznych. */
export async function fetchPublicCalendarEvents(
  startDate: string,
  endDate: string
): Promise<CalendarEvent[]> {
  const supabase = getServiceClient()
  const { data } = await supabase
    .from('meeting_protocols')
    .select('id, date')
    .gte('date', startDate)
    .lte('date', endDate)

  return (data ?? []).map(m => ({ id: `m-${m.id}`, title: 'Posiedzenie Komisji', date: m.date, type: 'meeting' as const }))
}

/** Jednorazowy link do wysłania pliku z formularza publicznego (magazyn jest prywatny). */
export async function createExternalUpload(
  name: string,
  size: number
): Promise<{ path: string; token: string; url: string } | { error: string }> {
  const problem = externalFileError(String(name), Number(size))
  if (problem) return { error: problem }
  const supabase = getServiceClient()
  if (!await withinLimit(supabase, 'uploadIp', clientIp(await headers()), process.env.SUPABASE_SERVICE_ROLE_KEY!)) return { error: LIMIT_MESSAGE }
  const path = `${EXTERNAL_UPLOAD_PREFIX}${crypto.randomUUID()}/${sanitizeFileName(String(name))}`
  const { data, error } = await supabase.storage.from(FILES_BUCKET).createSignedUploadUrl(path)
  if (error || !data) return { error: 'Nie udało się przygotować wysyłki pliku' }
  const { data: { publicUrl } } = supabase.storage.from(FILES_BUCKET).getPublicUrl(path)
  return { path, token: data.token, url: publicUrl }
}

export async function submitExternalCase(payload: {
  id: string
  title: string
  description: string
  attachments: { id: string; name: string; url: string; added_at: string }[] | null
}): Promise<{ caseNumber: string } | { error: string }> {
  const invalid = externalCaseInputError(payload?.title, payload?.description)
  if (invalid) return { error: invalid }
  const supabase = getServiceClient()

  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY!
  if (!await withinLimit(supabase, 'submitIp', clientIp(await headers()), secret)) return { error: LIMIT_MESSAGE }
  const applicant = contactEmailFromDescription(payload.description)
  if (applicant && !await withinLimit(supabase, 'submitEmail', applicant, secret)) return { error: LIMIT_MESSAGE }

  // Przyjmujemy wyłącznie pliki wysłane przez createExternalUpload (folder wnioski/ naszego magazynu)
  const attachments = (payload.attachments ?? [])
    .filter(a => typeof a?.url === 'string' && a.url.startsWith(process.env.NEXT_PUBLIC_SUPABASE_URL!)
      && (storagePath(a.url) ?? '').startsWith(EXTERNAL_UPLOAD_PREFIX))
    .slice(0, 3)
    .map(a => ({ id: String(a.id), name: String(a.name).slice(0, 200), url: a.url, added_at: String(a.added_at) }))

  const { data, error } = await supabase
    .from('cases')
    .insert([{
      id: payload.id,
      title: payload.title,
      description: payload.description,
      source: 'Formularz Zewnętrzny',
      status: 'new',
      confidentiality_level: 'internal',
      attachments: attachments.length > 0 ? attachments : null,
    }])
    .select('id, case_number, title, description')
    .single()

  if (error) {
    console.error('Zapis wniosku nie powiódł się:', error)
    return { error: 'Nie udało się zapisać wniosku' }
  }

  // Powiadomienia po wysłaniu odpowiedzi: wnioskodawca nie czeka na e-maile do zarządu,
  // a ich błąd nie zamienia przyjętego wniosku w komunikat o błędzie
  after(async () => {
    try {
      await dispatch(supabaseStore(supabase), resolveExternalSubmission(data, await loadBoard(supabase)))
    } catch (err) {
      console.error('Powiadomienie zarządu o wniosku nie powiodło się:', err)
    }
    // Osobno: błąd powiadomienia zarządu nie może pominąć potwierdzenia dla wnioskodawcy
    try {
      const contact = contactEmailFromDescription(data.description)
      if (contact) {
        const tpl = externalSubmissionConfirmationTemplate(data.case_number, data.title)
        await sendEmail({ to: contact, subject: tpl.subject, html: tpl.html })
      }
    } catch (err) {
      console.error('Potwierdzenie dla wnioskodawcy nie zostało wysłane:', err)
    }
  })

  return { caseNumber: data.case_number }
}
