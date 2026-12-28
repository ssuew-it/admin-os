'use client'

import { useEffect, useState } from 'react'
import { Check, Palette, RotateCcw, X } from 'lucide-react'
import {
  applyThemeConfig,
  DEFAULT_USER_THEME,
  loadUserTheme,
  normalizeHex,
  saveUserTheme,
  THEME_PRESETS,
  type ThemePresetId,
  type UserThemeConfig,
} from '../lib/theme'

interface ThemeCustomizerModalProps {
  isOpen: boolean
  userId: string | null
  onClose: () => void
}

export default function ThemeCustomizerModal({
  isOpen,
  userId,
  onClose,
}: ThemeCustomizerModalProps) {
  const [config, setConfig] = useState<UserThemeConfig>(DEFAULT_USER_THEME)
  const [hexInput, setHexInput] = useState<string>('#2563eb')

  useEffect(() => {
    if (!isOpen || !userId) return
    const loaded = loadUserTheme(userId)
    setConfig(loaded)
    const preset = THEME_PRESETS.find((p) => p.id === loaded.presetId) ?? THEME_PRESETS[0]
    setHexInput(loaded.customAccent ?? preset.accent)
  }, [isOpen, userId])

  if (!isOpen) return null

  const currentPreset = THEME_PRESETS.find((p) => p.id === config.presetId) ?? THEME_PRESETS[0]
  const effectiveAccent = config.customAccent ?? currentPreset.accent

  const commitConfig = (next: UserThemeConfig) => {
    setConfig(next)
    applyThemeConfig(next)
    if (userId) {
      saveUserTheme(userId, next)
    }
  }

  const handleSelectPreset = (presetId: ThemePresetId) => {
    const preset = THEME_PRESETS.find((p) => p.id === presetId) ?? THEME_PRESETS[0]
    const next: UserThemeConfig = {
      presetId,
      customAccent: null,
    }
    setHexInput(preset.accent)
    commitConfig(next)
  }

  const handleColorPickerChange = (value: string) => {
    const normalized = normalizeHex(value)
    if (!normalized) return
    setHexInput(normalized)
    commitConfig({
      ...config,
      customAccent: normalized,
    })
  }

  const handleHexInputChange = (value: string) => {
    setHexInput(value)
    const normalized = normalizeHex(value)
    if (normalized) {
      commitConfig({
        ...config,
        customAccent: normalized,
      })
    }
  }

  const handleResetToPresetAccent = () => {
    setHexInput(currentPreset.accent)
    commitConfig({
      ...config,
      customAccent: null,
    })
  }

  const handleResetAll = () => {
    setHexInput(THEME_PRESETS[0].accent)
    commitConfig(DEFAULT_USER_THEME)
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden text-slate-900 dark:text-white"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-modal-title"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          <div className="flex items-center gap-2.5">
            <Palette size={20} className="text-blue-600 dark:text-blue-400" />
            <div>
              <h2 id="theme-modal-title" className="text-base font-extrabold">
                Personalizacja kolorystyki
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ustawienia zapisują się tylko dla Twojego konta w tej przeglądarce
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            aria-label="Zamknij"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[75dvh] overflow-y-auto custom-scrollbar">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Motywy kolorystyczne
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_PRESETS.map((preset) => {
                const isSelected = config.presetId === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset.id)}
                    className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-blue-500/20'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 bg-white dark:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center shrink-0 rounded-lg overflow-hidden border border-black/10 dark:border-white/10 shadow-sm">
                      <span
                        className="w-4 h-8 block"
                        style={{ backgroundColor: preset.preview.sidebar }}
                      />
                      <span
                        className="w-4 h-8 block"
                        style={{ backgroundColor: preset.preview.bg }}
                      />
                      <span
                        className="w-4 h-8 block"
                        style={{ backgroundColor: preset.preview.accent }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-sm truncate">{preset.name}</span>
                        {isSelected && (
                          <Check size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {preset.description}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Własny kolor akcentu
              </h3>
              {config.customAccent && (
                <button
                  type="button"
                  onClick={handleResetToPresetAccent}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Użyj akcentu z motywu
                </button>
              )}
            </div>
            <div className="flex items-center gap-3">
              <label className="relative flex items-center cursor-pointer">
                <input
                  type="color"
                  value={effectiveAccent}
                  onChange={(e) => handleColorPickerChange(e.target.value)}
                  className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                  aria-label="Wybierz własny kolor akcentu"
                />
              </label>
              <input
                type="text"
                value={hexInput}
                onChange={(e) => handleHexInputChange(e.target.value)}
                placeholder="#2563eb"
                maxLength={7}
                className="w-32 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono uppercase outline-none focus:ring-2 focus:ring-blue-500"
                aria-label="Kod HEX koloru akcentu"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400 flex-1">
                Zmienia przyciski, aktywne zakładki i akcenty na żywo
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
          <button
            type="button"
            onClick={handleResetAll}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors"
          >
            <RotateCcw size={14} /> Przywróć domyślne
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-md transition-colors"
          >
            Gotowe
          </button>
        </div>
      </div>
    </div>
  )
}
