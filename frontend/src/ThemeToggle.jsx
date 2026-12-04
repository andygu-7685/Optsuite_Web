import { useState } from 'react'
import { MoonIcon, SunIcon } from './Icons.jsx'
import { applyTheme, currentTheme } from './theme.js'

export default function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme)
  const next = theme === 'dark' ? 'light' : 'dark'
  return <button
    className="tool-button icon-only"
    type="button"
    onClick={() => setTheme(applyTheme(next))}
    aria-label={`Switch to ${next} theme`}
    title={`${next === 'dark' ? 'Dark' : 'Light'} theme`}
  >{theme === 'dark' ? <SunIcon /> : <MoonIcon />}</button>
}
