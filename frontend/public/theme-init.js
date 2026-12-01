(() => {
  const key = 'mihomo-deck-theme'
  let theme = 'system'

  try {
    const stored = window.localStorage.getItem(key)
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      theme = stored
    }
  } catch {
    // Use the system preference when storage is unavailable.
  }

  const dark = theme === 'dark' || (
    theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches
  )
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.style.colorScheme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0e1118' : '#f8fafc')
})()
