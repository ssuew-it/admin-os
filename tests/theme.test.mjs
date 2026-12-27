import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAccentScale,
  buildSurfaceScale,
  DEFAULT_USER_THEME,
  getThemeStorageKey,
  normalizeHex,
  parseStoredTheme,
} from '../lib/theme.ts'

test('normalizeHex normalizes 3-char and 6-char hex values and rejects invalid ones', () => {
  assert.equal(normalizeHex('#abc'), '#aabbcc')
  assert.equal(normalizeHex('2563EB'), '#2563eb')
  assert.equal(normalizeHex('  #0f172a  '), '#0f172a')
  assert.equal(normalizeHex('not-a-hex'), null)
  assert.equal(normalizeHex('#12345'), null)
})

test('getThemeStorageKey isolates storage per user id', () => {
  assert.equal(getThemeStorageKey('user-1'), 'adminos-theme:user-1')
  assert.notEqual(getThemeStorageKey('user-1'), getThemeStorageKey('user-2'))
})

test('parseStoredTheme validates presets and custom accent safely', () => {
  assert.deepEqual(parseStoredTheme(null), DEFAULT_USER_THEME)
  assert.deepEqual(parseStoredTheme('{bad json'), DEFAULT_USER_THEME)
  assert.deepEqual(
    parseStoredTheme(JSON.stringify({ presetId: 'ocean', customAccent: '#ff00aa' })),
    { presetId: 'ocean', customAccent: '#ff00aa' },
  )
  assert.deepEqual(
    parseStoredTheme(JSON.stringify({ presetId: 'unknown', customAccent: 'invalid' })),
    DEFAULT_USER_THEME,
  )
})

test('buildAccentScale and buildSurfaceScale return full 50-950 hex scales', () => {
  const accent = buildAccentScale('#2563eb')
  assert.equal(accent['600'], '#2563eb')
  assert.match(accent['50'], /^#[0-9a-f]{6}$/)
  assert.match(accent['950'], /^#[0-9a-f]{6}$/)

  const surface = buildSurfaceScale('#0c4a6e')
  assert.match(surface['50'], /^#[0-9a-f]{6}$/)
  assert.match(surface['900'], /^#[0-9a-f]{6}$/)
})
