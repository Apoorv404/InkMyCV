import { useRef } from 'react'
import { ArrowUpRight, Heart, Sparkles, X } from 'lucide-react'
import { webLink } from './draft'
import chaiIcon from './chai.svg'
import coffeeIcon from './coffee.svg'

const chaiUrl = webLink(import.meta.env.VITE_SUPPORT_URL || 'https://buymeachai.in/apoorv')
const coffeeUrl = 'https://buymeacoffee.com/apoorvjadhav'

function SupportLink({ href, icon, region, children }) {
  return <a className="support-link" href={href} target="_blank" rel="noopener noreferrer">
    <img src={icon} alt="" width="44" height="44" />
    <span>{region}<strong>{children}</strong></span>
    <ArrowUpRight aria-hidden="true" />
  </a>
}

export function SupportButton() {
  const dialog = useRef(null)
  return <>
    <button type="button" className="support" aria-haspopup="dialog" onClick={() => dialog.current.showModal()}>
      <Heart aria-hidden="true" />Support me
    </button>
    <dialog ref={dialog} className="auth" aria-labelledby="support-title">
      <button type="button" className="tool close" aria-label="Close" onClick={() => dialog.current.close()}><X /></button>
      <h2 id="support-title">Support InkMyCV</h2>
      <p>InkMyCV is free to use. If it helped you, you can thank Apoorv with a chai or coffee.</p>
      {chaiUrl?.startsWith('https://') && <SupportLink href={chaiUrl} icon={chaiIcon} region="India">Buy Me a Chai</SupportLink>}
      <SupportLink href={coffeeUrl} icon={coffeeIcon} region="International">Buy Me a Coffee</SupportLink>
    </dialog>
  </>
}

export function ReviewButton({ onClick, disabled, onLogin }) {
  return <button type="button" className="review" onClick={onLogin || onClick} disabled={disabled || (!onLogin && !onClick)}
    aria-haspopup="dialog" title={onLogin ? 'Log in to review your résumé with AI' : !onClick ? 'AI review is unavailable' : undefined}>
    <Sparkles aria-hidden="true" />Review résumé with AI
  </button>
}
