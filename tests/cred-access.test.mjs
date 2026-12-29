import test from 'node:test'
import assert from 'node:assert/strict'
import { credReadParams } from '../lib/cred-access.ts'

const read = query => credReadParams(new URLSearchParams(query))

test('CRED reads are limited to known actions and parameters', () => {
  assert.deepEqual(read('action=list&token=x&autor=y'), { action: 'list' })
  assert.deepEqual(read('action=getCase&znak=A/1&extra=1'), { action: 'getCase', znak: 'A/1' })
  for (const query of ['', 'action=setStatus', 'action=deleteAll', 'znak=A/1']) assert.equal(read(query), null, query)
})
