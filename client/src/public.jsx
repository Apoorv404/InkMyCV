import { useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/lora'
import './style.css'
import './landing.css'
import { loadAppearance, saveAppearance } from './appearance'
import Landing, { Brand, ThemeToggle } from './Landing'

// Start waking the editor once per page load, without waiting for it or sending a session.
fetch(__APP_ORIGIN__ + '/healthz', {
  mode: 'no-cors',
  credentials: 'omit',
  referrerPolicy: 'no-referrer',
  cache: 'no-store',
  keepalive: true,
}).catch(() => {
  // The static page and its links work even if the editor is unreachable.
})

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
