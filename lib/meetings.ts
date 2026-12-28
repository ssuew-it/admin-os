import type { SupabaseClient } from '@supabase/supabase-js'

const TABLE = 'meeting_protocols'
const BUCKET = 'adminos-files'

/**
 * Kolejność ma znaczenie: plik znika z magazynu dopiero, gdy baza potwierdzi zmianę.
 * RLS nie zgłasza błędu przy braku uprawnień, tylko zmienia 0 wierszy, stąd select('id').
 * Nieudane usunięcie pliku zostawia najwyżej osierocony plik, więc nie cofa operacji.
 */
async function removeFile(db: SupabaseClient, path: string | null) {
  if (!path) return
  const { error } = await db.storage.from(BUCKET).remove([path])
  if (error) console.error('Nie udało się usunąć pliku protokołu z magazynu', path, error)
}

export async function deleteMeeting(db: SupabaseClient, id: string, filePath: string | null) {
  const { data, error } = await db.from(TABLE).delete().eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error('Spotkanie nie zostało usunięte (brak uprawnień lub już nie istnieje)')
  await removeFile(db, filePath)
}

/** Ustawia (lub czyści, gdy file === null) plik protokołu, a potem usuwa poprzedni. */
export async function setMeetingFile(
  db: SupabaseClient,
  id: string,
  file: { url: string; name: string } | null,
  previousPath: string | null,
) {
  const { data, error } = await db.from(TABLE)
    .update({ file_url: file?.url ?? null, file_name: file?.name ?? null, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
  if (error) throw error
  if (!data?.length) throw new Error('Plik protokołu nie został zapisany w spotkaniu')
  await removeFile(db, previousPath)
}
