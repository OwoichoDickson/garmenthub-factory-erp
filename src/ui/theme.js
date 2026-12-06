import { useCallback, useEffect, useState } from 'react'

// Light/dark theme stored in localStorage ('gh-theme'); index.html applies it before first paint.
export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a0d16' : '#f4f5f9')
  }, [dark])
  const toggle = useCallback(() => {
    setDark((d) => {
      try { localStorage.setItem('gh-theme', d ? 'light' : 'dark') } catch { /* private mode */ }
      return !d
    })
  }, [])
  return { dark, toggle }
}
