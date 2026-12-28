import { useEffect, useState } from 'react'
import { request } from './account'
import { ArrowRight, CloudCheck, Download, FilePenLine, FileUp, Gauge, Moon, SlidersHorizontal, Sparkles, Sun } from 'lucide-react'
import AccountMenu from './AccountMenu'
import { SupportButton } from './Upcoming'

const benefits = [
  [SlidersHorizontal, 'Make it yours', 'Reorder sections, add your own and choose a résumé font.'],
  [CloudCheck, 'Pick up where you left off', 'Log in on another device to open your latest saved résumé.'],
  [Download, 'Watermark-free PDFs', 'Print or save an A4 PDF for free, even as a guest.'],
  [FileUp, 'Start with an existing résumé', 'Import a PDF or DOCX in your browser. Check the entries and preview the layout before saving.'],
  [Gauge, 'Live ATS Readiness Score', 'See your score update as you type. Select a suggestion to jump straight to the field or bullet that needs work.'],
  [Sparkles, 'Optional AI review', 'When review is available, preview what you’ll share from your saved résumé. Accept or dismiss each suggested edit.'],
]

function LandingStats() {
  const [stats, setStats] = useState(null)
  useEffect(() => {
    async function refresh() {
      if (document.hidden) return
      try {
        setStats(await request('stats'))
      } catch {
        // Keep the last known totals and retry on the next refresh.
      }
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    const timer = setInterval(refresh, 60000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      clearInterval(timer)
    }
  }, [])

  if (!stats) return null
  return <div className="stats-window">
    {[0, 1].map(copy => <dl key={copy} aria-hidden={copy === 1}>
      <div><dt>Registered users</dt><dd>{stats.registeredUsers.toLocaleString()}</dd></div>
      <div><dt>Résumés generated</dt><dd>{stats.resumesGenerated.toLocaleString()}</dd></div>
    </dl>)}
  </div>
}

function SamplePage() {
  return <div className="showcase" aria-hidden="true" data-nosnippet="">
    <div className="sample-paper">
      <div className="sample-name">Atharva Patil</div>
      <div className="sample-contact">Pune, India &nbsp; · &nbsp; atharva@example.com &nbsp; · &nbsp; GitHub</div>
      <h3>Education</h3>
      <div className="sample-line"><strong>Deccan College of Technology</strong>Pune, India</div>
      <div className="sample-line"><span>B.Tech in Computer Science · CGPA 8.7</span>2022 – 2026</div>
      <h3>Projects</h3>
      <div className="sample-line"><strong>Campus Connect</strong>React, JavaScript, PostgreSQL</div>
      <ul><li>Built a shared calendar for 12 student clubs.</li><li>Added reminders for workshops and events.</li></ul>
      <h3>Experience</h3>
      <div className="sample-line"><span><strong>Nilaya Labs</strong> | <strong>Intern</strong></span>Pune | May – Jul 2025</div>
      <ul><li>Created a dashboard to track weekly signups.</li></ul>
      <h3>Skills</h3>
      <p>Programming Languages: Python, JavaScript, SQL</p>
      <p>Databases: PostgreSQL, SQLite</p>
    </div>
    <div className="float-tag score-tag">
      <span className="sample-score">84</span> ATS Readiness
    </div>
    <div className="float-tag review-tag">
      <span><Sparkles /> AI review</span>
      Show your impact with numbers.
    </div>
  </div>
}

export function Brand() {
  return <div className="brand">
    <img src="/inkmycv.svg" width="40" height="40" alt="" />
    <span>InkMy<span className="brand-accent">CV</span></span>
  </div>
}

export function ThemeToggle({ dark = false, onClick }) {
  return <button className="theme-toggle" aria-label="Dark mode" aria-pressed={dark}
    title={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={onClick}>
    {dark ? <Sun /> : <Moon />}
  </button>
}

export default function Landing({ children, start, importResume, account, leaving, onLogout, onDelete, openAuth, appOrigin, pending }) {
  const loggedIn = Boolean(account)
  function action(intent, className, label, onClick) {
    if (appOrigin) return <a className={'app-link ' + className} href={appOrigin + '/#' + intent}>{label}</a>
    return <button className={className} disabled={pending} onClick={onClick}>{label}</button>
  }
  return <div className="landing" inert={leaving}>
    <header>
      <nav>
        {children}
        {loggedIn ? <button className="primary" onClick={start}>My résumé</button> : <>
          {action('login', 'login-button', 'Log in', () => openAuth('login'))}
          {action('signup', 'primary', 'Sign up', () => openAuth('signup'))}
        </>}
        {account && <AccountMenu email={account.email} disabled={leaving} onLogout={onLogout} onDelete={onDelete} />}
      </nav>
    </header>
    <main className="welcome">
      <div className="hero">
        <div className="intro">
          <div className="eyebrow"><FilePenLine /> Free résumé builder</div>
          <h1>Your résumé,<br/><em>your way.</em></h1>
          <p>Put your strongest projects first, group your skills and preview every change. {loggedIn
            ? 'Check your ATS readiness as you write or request an AI review.'
            : 'Sign in for live ATS scoring and optional AI feedback.'}</p>
          <div className="hero-actions">
            {action('signup', 'primary', <>{loggedIn ? 'Open my résumé' : 'Build my résumé'} <ArrowRight /></>,
              loggedIn ? start : () => openAuth('signup'))}
            {!loggedIn && action('builder', 'guest-action', 'Continue as guest', start)}
          </div>
          {action('import', 'link import-start', <><FileUp />Import résumé from PDF or DOCX</>, importResume)}
          {!loggedIn && <small>Guest drafts stay in this browser. Sign up to save across devices.</small>}
          {pending && <small role="status" data-nosnippet="">Opening InkMyCV…</small>}
          {appOrigin && <small>The editor may take a minute to wake up.</small>}
          {!appOrigin && !pending && <LandingStats />}
        </div>
        <SamplePage />
      </div>
      <div className="benefits">
        {benefits.map(([Icon, title, text]) => <div key={title}>
          <span className="badge"><Icon /></span>
          <div><h2>{title}</h2><p>{text}</p></div>
        </div>)}
      </div>
    </main>
    <footer className="landing-footer">
      <div className="footer-credit">
        <img src="/inkmycv.svg" width="28" height="28" alt="" />
        <span className="footer-copyright">
          <span>© {new Date().getFullYear()} InkMyCV.</span>
          <span>All rights reserved.</span>
        </span>
      </div>
      <div className="footer-policies">
        <a href="/privacy.html">Privacy Policy</a>
        <a href="/terms.html">Terms of Service</a>
      </div>
      <div className="footer-support">
        <span>Made by <a className="footer-author" href="https://github.com/Apoorv404"
          target="_blank" rel="noopener noreferrer" aria-label="Apoorv on GitHub">
          Apoorv
        </a></span>
        <SupportButton />
      </div>
    </footer>
  </div>
}
