import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { emails, fixture, migration } from './fixtures/supabase.mjs'
import { deleteMeeting, setMeetingFile } from '../lib/meetings.ts'

// Atrapa klienta Supabase: zapisuje kolejność operacji na bazie i magazynie
function fakeDb(result) {
  const calls = []
  const query = { eq: () => query, select: async () => result }
  return {
    calls,
    from: () => ({
      delete: () => { calls.push('db:delete'); return query },
      update: patch => { calls.push(`db:update:${patch.file_url}`); return query },
    }),
    storage: { from: () => ({ remove: async ([path]) => { calls.push(`file:${path}`); return { error: null } } }) },
  }
}
const ok = { data: [{ id: '1' }], error: null }
const denied = { data: [], error: null }
const failed = { data: null, error: new Error('db') }

test('the file is removed only after the meeting is deleted', async () => {
  const db = fakeDb(ok)
  await deleteMeeting(db, '1', 'protocols/a.pdf')
  assert.deepEqual(db.calls, ['db:delete', 'file:protocols/a.pdf'])
})

test('a denied or failed delete reports an error and keeps the file', async () => {
  for (const result of [denied, failed]) {
    const db = fakeDb(result)
    await assert.rejects(deleteMeeting(db, '1', 'protocols/a.pdf'))
    assert.deepEqual(db.calls, ['db:delete'])
  }
})

test('replacing or clearing the file removes the old one only after the row is saved', async () => {
  const replaced = fakeDb(ok)
  await setMeetingFile(replaced, '1', { url: 'new', name: 'n.pdf' }, 'old.pdf')
  assert.deepEqual(replaced.calls, ['db:update:new', 'file:old.pdf'])
  const cleared = fakeDb(ok)
  await setMeetingFile(cleared, '1', null, 'old.pdf')
  assert.deepEqual(cleared.calls, ['db:update:null', 'file:old.pdf'])
  for (const result of [denied, failed]) {
    const db = fakeDb(result)
    await assert.rejects(setMeetingFile(db, '1', { url: 'new', name: 'n.pdf' }, 'old.pdf'))
    assert.deepEqual(db.calls, ['db:update:new'])
  }
})

let db
const deleteAs = async who => {
  await db.exec('RESET ROLE')
  await db.query("SELECT set_config('request.jwt.claim.email', $1, false)", [emails[who] ?? ''])
  await db.exec(`SET ROLE ${who === 'anon' ? 'anon' : 'authenticated'}`)
  return (await db.query('DELETE FROM public.meeting_protocols WHERE id = 1')).affectedRows
}
before(async () => {
  db = new PGlite()
  await db.exec(fixture)
  await db.exec(await migration('20261006_enforce_rls_cleanup.sql'))
  await db.exec('INSERT INTO public.meeting_protocols DEFAULT VALUES')
})
after(async () => { await db?.close() })

test('only admins can delete meetings, and only after the migration', async () => {
  assert.equal(await deleteAs('admin'), 0)
  await db.exec('RESET ROLE')
  const sql = await migration('20261228_meeting_protocols_delete_admin.sql')
  await db.exec(sql)
  await db.exec(sql) // ponowne uruchomienie jest bezpieczne
  for (const who of ['anon', 'pending', 'inactive', 'member']) assert.equal(await deleteAs(who), 0, who)
  assert.equal(await deleteAs('admin'), 1)
})
