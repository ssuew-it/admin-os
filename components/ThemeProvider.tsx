'use client'

import { useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { applyThemeConfig, clearAppliedTheme, loadUserTheme } from '../lib/theme'

/**
 * Synchronizuje kolorystykę aplikacji z profilem aktualnie zalogowanego użytkownika
 * (przechowywaną lokalnie w przeglądarce pod kluczem powiązanym z user.id).
 */
export default function ThemeProvider() {
  useEffect(() => {
    let active = true

    const syncFromSession = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      if (!active) return
      if (session?.user?.id) {
        applyThemeConfig(loadUserTheme(session.user.id))
      } else {
        clearAppliedTheme()
      }
    }

    syncFromSession()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.id) {
        applyThemeConfig(loadUserTheme(session.user.id))
      } else {
        clearAppliedTheme()
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  return null
}
