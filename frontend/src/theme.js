const STORAGE_KEY = 'optisuite-theme'

function readStored() {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : null
  } catch {
    return null
  }
}

export function currentTheme() {
  const attribute = document.documentElement.dataset.theme
  if (attribute === 'light' || attribute === 'dark') return attribute
  return readStored() || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
  try {
    window.localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Theme still applies for this session when storage is unavailable.
  }
  return theme
}
