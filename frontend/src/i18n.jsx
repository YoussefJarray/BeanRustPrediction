import { createContext, useCallback, useContext, useEffect, useState } from 'react'

const LanguageContext = createContext(null)

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('leaf-lang') || 'fr')

  useEffect(() => {
    localStorage.setItem('leaf-lang', lang)
    document.documentElement.lang = lang
  }, [lang])

  // t('texte français', 'english text')
  const t = useCallback((fr, en) => (lang === 'fr' ? fr : en), [lang])

  // n(98.629, 2) -> "98,63" in French, "98.63" in English
  const n = useCallback(
    (value, digits = 1) => {
      if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
      return Number(value).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      })
    },
    [lang]
  )

  const toggle = useCallback(() => setLang((current) => (current === 'fr' ? 'en' : 'fr')), [])

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggle, t, n }}>
      {children}
    </LanguageContext.Provider>
  )
}

export function useI18n() {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('useI18n must be used inside LanguageProvider')
  return context
}
