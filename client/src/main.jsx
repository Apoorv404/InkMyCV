import { useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { request, session } from './account'
import { loadAppearance, saveAppearance } from './appearance'
import Workspace from './Workspace'
import Landing, { Brand, ThemeToggle } from './Landing'
import Auth from './Auth'
import DeleteAccount from './DeleteAccount'
import './landing.css'

function App() {
  const [appearance, setAppearance] = useState(() => loadAppearance())
  const [appearanceSaved, setAppearanceSaved] = useState(true)
  const [user, setUser] = useState(null)
  const [leaving, setLeaving] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [editing, setEditing] = useState(false)
  const [startImport, setStartImport] = useState(false)
  const [authMode, setAuthMode] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [loadError, setLoadError] = useState('')
  const dark = appearance.theme === 'dark'

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = appearance.theme
  }, [appearance.theme])

  function updateAppearance(changes) {
    const next = { ...appearance, ...changes }
    setAppearance(next)
    setAppearanceSaved(saveAppearance(next))
  }

  function show(next, editor, importing = false) {
    setStartImport(importing)
    setConfirmDelete(false)
    setDeleted(false)
    setLogoutError('')
    setUser(next)
    setEditing(editor)
    setAuthMode(null)
    setLoadError('')
    window.history.replaceState(null, '', location.pathname + (editor ? '#builder' : ''))
    window.scrollTo(0, 0)
  }

  async function logOut() {
    setLeaving(true)
    setLogoutError('')
    try {
      await request('logout', 'POST')
      show({ account: null }, false)
    } catch (error) {
      setLogoutError(error.message)
    } finally {
      setLeaving(false)
    }
  }

  async function restore(importing = false) {
    setUser(null)
    setLoadError('')
    try {
      const current = await session()
      const intent = location.hash
      importing ||= intent === '#import'
      show(current, Boolean(current.account) || intent === '#builder' || importing, importing)
      if (!current.account && (intent === '#login' || intent === '#signup')) setAuthMode(intent.slice(1))
    } catch (error) {
      setLoadError(error.message)
    }
  }
  useEffect(() => { restore() }, [])

  const brand = <Brand />
  const theme = <ThemeToggle dark={dark} onClick={() => updateAppearance({ theme: dark ? 'light' : 'dark' })} />

  const openingEditor = !user && (editing || Boolean(location.hash))
  const retry = loadError && <div className="notice" role="alert">
    {loadError}
    <button onClick={() => restore()}>Retry</button>
    {openingEditor && <button onClick={() => show({ account: null }, true)}>Continue as guest</button>}
  </div>
  if (openingEditor) return <div className="loading">
    {brand}{retry || <p>Opening InkMyCV…</p>}
  </div>

  return <>
    {retry}
    {deleted && <div className="notice" role="status">
      Account and saved résumé deleted. You’re signed out on all devices.
      <button onClick={() => setDeleted(false)}>Dismiss</button>
    </div>}
    {logoutError && <div role="alert" className="notice">{logoutError}</div>}
    {!appearanceSaved && <div role="alert" className="notice">Appearance settings could not be saved.</div>}
    {editing ? <Workspace key={user.account?.id || 'guest'} user={user} appearance={appearance} startImport={startImport}
      updateAppearance={updateAppearance} openAuth={setAuthMode}
      leaving={leaving} onLogout={logOut} onDelete={() => setConfirmDelete(true)}
      onHome={() => show({ account: user.account }, false)}>
      {brand}{theme}
    </Workspace> : <Landing account={user?.account} pending={!user && !loadError} leaving={leaving} onLogout={logOut} openAuth={setAuthMode}
      onDelete={() => setConfirmDelete(true)} start={() => user?.account ? restore() : show({ account: null }, true)}
      importResume={() => user?.account ? restore(true) : show({ account: null }, true, true)}>
      {brand}{theme}
    </Landing>}
    {authMode && <Auth mode={authMode} setMode={setAuthMode} onLogin={next => show(next, true)} />}
    {confirmDelete && <DeleteAccount account={user.account} onCancel={() => setConfirmDelete(false)}
      onDeleted={() => {
        show({ account: null }, false)
        setDeleted(true)
      }} />}
  </>
}

createRoot(document.getElementById('root')).render(<App />)
