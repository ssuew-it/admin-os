import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { emails, fixture, ids, migration } from './fixtures/supabase.mjs'

let db
const as = async who => {
  await db.exec('RESET ROLE')
  await db.query("SELECT set_config('request.jwt.claim.email', $1, false)", [emails[who]])
  await db.exec('SET ROLE authenticated')
}
const titles = async table => (await db.query(`SELECT title FROM public.${table} ORDER BY id`)).rows.map(r => r.title)
const changed = async sql => (await db.query(sql)).affectedRows

before(async () => {
  db = new PGlite()
  await db.exec(fixture)
  await db.exec(await migration('20261006_enforce_rls_cleanup.sql'))
  await db.exec(`
    ALTER TABLE public.cases ADD confidentiality_level text;
    ALTER TABLE public.tasks ADD is_zarzad boolean DEFAULT false;
    ALTER TABLE public.case_comments ADD case_id int, ADD user_id uuid, ADD content text;
    INSERT INTO public.cases (title, owner_id, confidentiality_level) VALUES
      ('Tajna zarządu', '${ids.admin}', 'board_only'), ('Tajna członka', '${ids.member}', 'board_only');
    INSERT INTO public.tasks (title, is_zarzad) VALUES ('Zadanie zarządu', true);
    INSERT INTO public.case_comments (case_id, user_id, content)
      SELECT id, '${ids.admin}', title FROM public.cases;`)
})
after(async () => { await db?.close() })

test('before the migration every member can read board-only records', async () => {
  await as('member')
  assert.ok((await titles('cases')).includes('Tajna zarządu'))
  assert.ok((await titles('tasks')).includes('Zadanie zarządu'))
})

test('after the migration only the board and the assigned owner can', async () => {
  await db.exec('RESET ROLE')
  const sql = await migration('20261229_board_only_access.sql')
  await db.exec(sql)
  await db.exec(sql)

  await as('member')
  assert.deepEqual(await titles('cases'), ['Sprawa członka', 'Cudza sprawa', 'Tajna członka'])
  assert.deepEqual(await titles('tasks'), ['Istniejące zadanie'])
  const comments = (await db.query('SELECT content FROM public.case_comments')).rows.map(r => r.content)
  assert.equal(comments.includes('Tajna zarządu'), false)
  assert.equal(comments.length, 3)

  await as('admin')
  assert.equal((await titles('cases')).length, 4)
  assert.equal((await titles('tasks')).length, 2)

  await as('pending')
  assert.deepEqual(await titles('cases'), [])
})

test('members comment as themselves and change only their own comments', async () => {
  await as('member')
  assert.equal(await changed("UPDATE public.case_comments SET content = 'x' WHERE case_id = 1"), 0)
  assert.equal(await changed('DELETE FROM public.case_comments WHERE case_id = 1'), 0)
  await assert.rejects(db.query(`INSERT INTO public.case_comments (case_id, user_id, content) VALUES (1, '${ids.admin}', 'podszycie')`))
  await assert.rejects(db.query(`INSERT INTO public.case_comments (case_id, user_id, content) VALUES (3, '${ids.member}', 'do ukrytej')`))
  await db.query(`INSERT INTO public.case_comments (case_id, user_id, content) VALUES (1, '${ids.member}', 'moje')`)
  assert.equal(await changed("UPDATE public.case_comments SET content = 'moje 2' WHERE content = 'moje'"), 1)
  await as('admin')
  assert.equal(await changed("DELETE FROM public.case_comments WHERE content = 'moje 2'"), 1)
})
