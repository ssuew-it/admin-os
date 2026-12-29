import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { fixture, migration } from './fixtures/supabase.mjs'
import { LIMITS, clientIp, withinLimit } from '../lib/rate-limit.ts'

let db
const client = {
  rpc: async (_name, p) => {
    try {
      const { rows } = await db.query('SELECT public.take_rate_limit($1, $2, $3) ok', [p.p_key, p.p_limit, p.p_window_seconds])
      return { data: rows[0].ok, error: null }
    } catch (error) { return { data: null, error } }
  },
}
const take = (value, name = 'submitEmail') => withinLimit(client, name, value, 'sekret')

before(async () => { db = new PGlite(); await db.exec(fixture) })
after(async () => { await db?.close() })

test('a missing counter does not block the form', async t => {
  t.mock.method(console, 'error', () => {})
  assert.equal(await take('a@example.org'), true)
})

test('attempts over the limit are refused, per address and per limit', async () => {
  const sql = await migration('20261229_form_rate_limit.sql')
  await db.exec(sql)
  await db.exec(sql)
  await db.exec('SET ROLE service_role')
  for (let i = 0; i < LIMITS.submitEmail.limit; i++) assert.equal(await take('a@example.org'), true)
  assert.equal(await take(' A@Example.org '), false)
  assert.equal(await take('b@example.org'), true)
  assert.equal(await take('a@example.org', 'uploadIp'), true)
  await db.exec('RESET ROLE')
})

test('counters hold no addresses and expire after a day', async () => {
  const keys = async () => (await db.query('SELECT key FROM public.rate_limits')).rows.map(r => r.key)
  assert.ok((await keys()).every(k => /^\w+:[0-9a-f]{64}$/.test(k)))
  await db.exec("UPDATE public.rate_limits SET window_start = now() - interval '2 days'")
  assert.equal(await take('a@example.org'), true)
  assert.equal((await keys()).length, 1)
})

test('application accounts can neither read nor use the counter', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`SET ROLE ${role}`)
    await assert.rejects(db.query('SELECT * FROM public.rate_limits'))
    await assert.rejects(db.query("SELECT public.take_rate_limit('x', 1, 60)"))
    await db.exec('RESET ROLE')
  }
})

test('client address comes from the platform headers', () => {
  assert.equal(clientIp(new Headers({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' })), '1.1.1.1')
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '2.2.2.2, 3.3.3.3' })), '2.2.2.2')
  assert.equal(clientIp(new Headers()), 'unknown')
})
