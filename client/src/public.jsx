import { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/lora'
import './style.css'
import './landing.css'
import { loadAppearance, saveAppearance } from './appearance'
import Landing, { Brand, ThemeToggle } from './Landing'

// The static site never checks sessions or asks the editor for usage statistics.
function PublicHome() {
  const [appearance, setAppearance] = useState(() => loadAppearance())
  const dark = appearance.theme === 'dark'
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = appearance.theme
  }, [appearance.theme])

  function toggle() {
    const next = { ...appearance, theme: dark ? 'light' : 'dark' }
    setAppearance(next)
    saveAppearance(next)
  }

  return <Landing appOrigin={__APP_ORIGIN__}>
    <Brand />
    <ThemeToggle dark={dark} onClick={toggle} />
  </Landing>
}

createRoot(document.getElementById('root')).render(<PublicHome />)
