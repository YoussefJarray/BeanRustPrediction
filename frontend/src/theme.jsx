import { createContext, useContext, useEffect, useMemo, useState } from 'react'

const ThemeContext = createContext(null)
const THEMES = ['auto', 'light', 'dark']

const systemPrefersDark = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches

function initialTheme() {
  if (typeof window === 'undefined') return 'auto'
  const fromUrl = new URLSearchParams(window.location.search).get('theme')
  if (THEMES.includes(fromUrl)) return fromUrl
  const stored = localStorage.getItem('leaf-theme')
  return THEMES.includes(stored) ? stored : 'auto'
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(initialTheme)
  const [dark, setDark] = useState(() => theme === 'dark' || (theme === 'auto' && systemPrefersDark()))

  useEffect(() => {
    const root = document.documentElement

    const apply = () => {
      const isDark = theme === 'dark' || (theme === 'auto' && systemPrefersDark())
      root.classList.toggle('dark', isDark)
      root.style.colorScheme = isDark ? 'dark' : 'light'
      root.dataset.theme = theme
      setDark(isDark)
      window.dispatchEvent(new CustomEvent('leaf-theme-change', { detail: { dark: isDark } }))
    }

    apply()
    localStorage.setItem('leaf-theme', theme)

    if (theme !== 'auto') return undefined
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    query.addEventListener('change', apply)
    return () => query.removeEventListener('change', apply)
  }, [theme])

  const cycle = () =>
    setTheme((current) => (current === 'auto' ? 'light' : current === 'light' ? 'dark' : 'auto'))

  const value = useMemo(() => ({ theme, setTheme, cycle, dark }), [theme, dark])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useTheme must be used inside ThemeProvider')
  return context
}
