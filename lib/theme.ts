export type ThemePresetId =
  | 'default'
  | 'ocean'
  | 'emerald'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'midnight'

export interface UserThemeConfig {
  presetId: ThemePresetId
  customAccent: string | null
}

export interface ThemePreset {
  id: ThemePresetId
  name: string
  description: string
  /** Kolor akcentu (HEX) używany gdy customAccent === null */
  accent: string
  /** Kolor bazowy powierzchni/paska bocznego (HEX) lub null dla domyślnego Tailwind slate */
  surfaceTint: string | null
  /** Podgląd w selektorze motywów */
  preview: {
    sidebar: string
    bg: string
    accent: string
  }
}

export const DEFAULT_USER_THEME: UserThemeConfig = {
  presetId: 'default',
  customAccent: null,
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'default',
    name: 'Domyślny',
    description: 'Klasyczny błękit i chłodny łupek',
    accent: '#2563eb',
    surfaceTint: null,
    preview: { sidebar: '#0f172a', bg: '#f8fafc', accent: '#2563eb' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    description: 'Głęboki granat i morski cyjan',
    accent: '#0891b2',
    surfaceTint: '#0c4a6e',
    preview: { sidebar: '#082f49', bg: '#f0f9ff', accent: '#0891b2' },
  },
  {
    id: 'emerald',
    name: 'Szmaragd',
    description: 'Leśna zieleń i świeży szmaragd',
    accent: '#059669',
    surfaceTint: '#064e3b',
    preview: { sidebar: '#022c22', bg: '#ecfdf5', accent: '#059669' },
  },
  {
    id: 'violet',
    name: 'Ametyst',
    description: 'Śliwkowy panel i fioletowy akcent',
    accent: '#7c3aed',
    surfaceTint: '#4c1d95',
    preview: { sidebar: '#2e1065', bg: '#f5f3ff', accent: '#7c3aed' },
  },
  {
    id: 'amber',
    name: 'Bursztyn',
    description: 'Ciepły grafit i złoty akcent',
    accent: '#d97706',
    surfaceTint: '#451a03',
    preview: { sidebar: '#292524', bg: '#fafaf9', accent: '#d97706' },
  },
  {
    id: 'rose',
    name: 'Malina',
    description: 'Ciemny antracyt i różany akcent',
    accent: '#e11d48',
    surfaceTint: '#4c0519',
    preview: { sidebar: '#1f1218', bg: '#fff1f2', accent: '#e11d48' },
  },
  {
    id: 'midnight',
    name: 'Monochrom',
    description: 'Czysta czerń i neutralna szarość',
    accent: '#4f46e5',
    surfaceTint: '#18181b',
    preview: { sidebar: '#09090b', bg: '#fafafa', accent: '#4f46e5' },
  },
]

const SHADE_KEYS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const
type ShadeKey = (typeof SHADE_KEYS)[number]

/** Wagi mieszania: dodatnie = z białym, ujemne = z czarnym. */
const ACCENT_MIX: Record<ShadeKey, number> = {
  '50': 0.92,
  '100': 0.82,
  '200': 0.65,
  '300': 0.45,
  '400': 0.22,
  '500': 0.08,
  '600': 0,
  '700': -0.18,
  '800': -0.34,
  '900': -0.48,
  '950': -0.64,
}

/** Skala neutralnych powierzchni lekko zabarwiona kolorem motywu (od jasnego tła po głęboki sidebar). */
const SURFACE_MIX: Record<ShadeKey, { target: 'white' | 'black'; weight: number }> = {
  '50': { target: 'white', weight: 0.95 },
  '100': { target: 'white', weight: 0.89 },
  '200': { target: 'white', weight: 0.78 },
  '300': { target: 'white', weight: 0.62 },
  '400': { target: 'white', weight: 0.35 },
  '500': { target: 'white', weight: 0.14 },
  '600': { target: 'black', weight: 0.12 },
  '700': { target: 'black', weight: 0.28 },
  '800': { target: 'black', weight: 0.46 },
  '900': { target: 'black', weight: 0.66 },
  '950': { target: 'black', weight: 0.8 },
}

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim()
  const match3 = /^#?([0-9a-fA-F]{3})$/.exec(trimmed)
  if (match3) {
    const [r, g, b] = match3[1].split('')
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  const match6 = /^#?([0-9a-fA-F]{6})$/.exec(trimmed)
  if (match6) {
    return `#${match6[1]}`.toLowerCase()
  }
  return null
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`
}

function mixHex(baseHex: string, target: 'white' | 'black', weight: number): string {
  const [r, g, b] = hexToRgb(baseHex)
  const targetVal = target === 'white' ? 255 : 8
  return rgbToHex(
    r + (targetVal - r) * weight,
    g + (targetVal - g) * weight,
    b + (targetVal - b) * weight,
  )
}

export function buildAccentScale(baseHex: string): Record<ShadeKey, string> {
  const normalized = normalizeHex(baseHex) ?? '#2563eb'
  const out = {} as Record<ShadeKey, string>
  for (const shade of SHADE_KEYS) {
    const mix = ACCENT_MIX[shade]
    if (mix === 0) {
      out[shade] = normalized
    } else if (mix > 0) {
      out[shade] = mixHex(normalized, 'white', mix)
    } else {
      out[shade] = mixHex(normalized, 'black', Math.abs(mix))
    }
  }
  return out
}

export function buildSurfaceScale(tintHex: string): Record<ShadeKey, string> {
  const normalized = normalizeHex(tintHex) ?? '#0f172a'
  const out = {} as Record<ShadeKey, string>
  for (const shade of SHADE_KEYS) {
    const { target, weight } = SURFACE_MIX[shade]
    out[shade] = mixHex(normalized, target, weight)
  }
  return out
}

export function getThemeStorageKey(userId: string): string {
  return `adminos-theme:${userId}`
}

export function parseStoredTheme(raw: string | null): UserThemeConfig {
  if (!raw) return DEFAULT_USER_THEME
  try {
    const parsed = JSON.parse(raw) as Partial<UserThemeConfig>
    const validPreset = THEME_PRESETS.some((p) => p.id === parsed.presetId)
      ? (parsed.presetId as ThemePresetId)
      : 'default'
    const validAccent = parsed.customAccent ? normalizeHex(parsed.customAccent) : null
    return {
      presetId: validPreset,
      customAccent: validAccent,
    }
  } catch {
    return DEFAULT_USER_THEME
  }
}

export function loadUserTheme(userId: string): UserThemeConfig {
  if (typeof window === 'undefined' || !userId) return DEFAULT_USER_THEME
  return parseStoredTheme(window.localStorage.getItem(getThemeStorageKey(userId)))
}

export function saveUserTheme(userId: string, config: UserThemeConfig): void {
  if (typeof window === 'undefined' || !userId) return
  window.localStorage.setItem(getThemeStorageKey(userId), JSON.stringify(config))
}

export function clearAppliedTheme(): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  for (const shade of SHADE_KEYS) {
    root.style.removeProperty(`--color-blue-${shade}`)
    root.style.removeProperty(`--color-slate-${shade}`)
  }
}

export function applyThemeConfig(config: UserThemeConfig): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const preset = THEME_PRESETS.find((p) => p.id === config.presetId) ?? THEME_PRESETS[0]
  const accentHex = config.customAccent ? normalizeHex(config.customAccent) : null

  if (preset.id === 'default' && !accentHex) {
    clearAppliedTheme()
    return
  }

  const effectiveAccent = accentHex ?? preset.accent
  const accentScale = buildAccentScale(effectiveAccent)
  for (const shade of SHADE_KEYS) {
    root.style.setProperty(`--color-blue-${shade}`, accentScale[shade])
  }

  if (preset.surfaceTint) {
    const surfaceScale = buildSurfaceScale(preset.surfaceTint)
    for (const shade of SHADE_KEYS) {
      root.style.setProperty(`--color-slate-${shade}`, surfaceScale[shade])
    }
  } else {
    for (const shade of SHADE_KEYS) {
      root.style.removeProperty(`--color-slate-${shade}`)
    }
  }
}
