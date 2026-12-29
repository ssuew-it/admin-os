import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { emails, fixture, ids, migration } from './fixtures/supabase.mjs'

let db
const board2 = '20000000-0000-0000-0000-000000000009'
const as = async who => {
  await db.exec('RESET ROLE')
  await db.query("SELECT set_config('request.jwt.claim.email', $1, false)", [emails[who] ?? 'board2@example.org'])
  await db.exec('SET ROLE authenticated')
}
const changed = async sql => (await db.query(sql)).affectedRows
const denied = (sql, message) => assert.rejects(db.query(sql), message)
const url = name => `https://x.supabase.co/storage/v1/object/public/adminos-files/${name}`

before(async () => {
  db = new PGlite()
  await db.exec(fixture)
  await db.exec(await migration('20261006_enforce_rls_cleanup.sql'))
  await db.exec(await migration('20261228_meeting_protocols_delete_admin.sql'))
  await db.exec(`
    CREATE TYPE public.protocol_status AS ENUM ('draft', 'finalized');
    ALTER TABLE public.meeting_protocols ADD title text, ADD file_url text, ADD protocol_status public.protocol_status NOT NULL DEFAULT 'draft',
      ADD created_by uuid REFERENCES public.users(id) ON DELETE SET NULL;
    ALTER TABLE public.decisions ADD content text, ADD author_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
      ADD approver_id uuid REFERENCES public.users(id) ON DELETE SET NULL, ADD status varchar DEFAULT 'active';
    TRUNCATE public.decisions RESTART IDENTITY;
    INSERT INTO public.users VALUES ('${board2}', 'board2@example.org', 'admin', null);
    INSERT INTO public.meeting_protocols (title, protocol_status, file_url, created_by) VALUES
      ('Zamknięty', 'finalized', '${url('protocols/1/a.pdf')}', '${board2}'), ('Szkic', 'draft', '${url('protocols/2/b.pdf')}', null);
    INSERT INTO storage.objects (bucket_id, name) VALUES ('adminos-files', 'protocols/1/a.pdf'), ('adminos-files', 'protocols/2/b.pdf');
    GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;`)
})
after(async () => { await db?.close() })

test('before the migration a member can edit a finalized protocol and delete its file', async () => {
  await as('member')
  await db.exec('BEGIN')
  assert.equal(await changed("UPDATE public.meeting_protocols SET title = 'x' WHERE id = 1"), 1)
  assert.equal(await changed("DELETE FROM storage.objects WHERE name = 'protocols/1/a.pdf'"), 1)
  await db.exec('ROLLBACK')
})

test('a finalized protocol and its file are immutable, drafts stay editable', async () => {
  await db.exec('RESET ROLE')
  const sql = await migration('20261229_lock_protocols_decisions.sql')
  await db.exec(sql)
  await db.exec(sql)

  for (const who of ['member', 'admin']) {
    await as(who)
    await denied("UPDATE public.meeting_protocols SET title = 'x' WHERE id = 1", /zamknięty/)
    await denied("UPDATE public.meeting_protocols SET protocol_status = 'draft' WHERE id = 1", /zamknięty/)
    assert.equal(await changed("DELETE FROM storage.objects WHERE name = 'protocols/1/a.pdf'"), 0)
    assert.equal(await changed("UPDATE storage.objects SET name = 'z' WHERE name = 'protocols/1/a.pdf'"), 0)
    assert.equal(await changed("UPDATE public.meeting_protocols SET title = 'Szkic 2' WHERE id = 2"), 1)
  }
  assert.equal(await changed("DELETE FROM storage.objects WHERE name = 'protocols/2/b.pdf'"), 1)
})

test('only the board finalizes; it can still delete the meeting and then its file', async () => {
  await as('member')
  await denied("UPDATE public.meeting_protocols SET protocol_status = 'finalized' WHERE id = 2", /zarząd/)
  await denied("INSERT INTO public.meeting_protocols (title, protocol_status) VALUES ('x', 'finalized')", /zarząd/)
  await as('admin')
  assert.equal(await changed("UPDATE public.meeting_protocols SET protocol_status = 'finalized' WHERE id = 2"), 1)
  await db.exec('BEGIN')
  assert.equal(await changed('DELETE FROM public.meeting_protocols WHERE id = 1'), 1)
  assert.equal(await changed("DELETE FROM storage.objects WHERE name = 'protocols/1/a.pdf'"), 1)
  await db.exec('ROLLBACK')
})

test('a decision is drafted by its author and approved by someone else', async () => {
  const add = (author, status = 'draft', approver = null) =>
    db.query('INSERT INTO public.decisions (title, content, author_id, status, approver_id) VALUES ($1, $2, $3, $4, $5)', ['U', 'treść', author, status, approver])
  await as('admin')
  await assert.rejects(add(ids.admin, 'active'))
  await assert.rejects(add(board2))
  await assert.rejects(add(ids.admin, 'draft', board2))
  await add(ids.admin)
  const approve = (approver, extra = '') => `UPDATE public.decisions SET status = 'active', approver_id = '${approver}'${extra}`
  await denied(approve(ids.admin), /inna osoba/)
  await denied(approve(board2), /inna osoba/)
  await denied(`UPDATE public.decisions SET author_id = '${board2}'`, /tylko zatwierdzić/)

  await as('board2')
  await denied(approve(board2, ", content = 'inna'"), /tylko zatwierdzić/)
  assert.equal(await changed(approve(board2)), 1)
  await denied("UPDATE public.decisions SET content = 'po fakcie'", /tylko zatwierdzić/)
})

test('deleting a profile still clears its references', async () => {
  await db.exec('RESET ROLE')
  await db.query('DELETE FROM public.users WHERE id = $1', [board2])
  const { rows } = await db.query('SELECT (SELECT created_by FROM public.meeting_protocols WHERE id = 1) c, (SELECT approver_id FROM public.decisions) a')
  assert.deepEqual(rows, [{ c: null, a: null }])
})
