import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Github, Share2, X } from 'lucide-react'
import { exportPath, instagramPath, repository, siteName } from '../../data/pages'
import { Brand } from './SiteHeader'

function OfflineLicenses() {
  const dialog = useRef(null)
  const [text, setText] = useState('')

  function open() {
    setText(document.getElementById('licenses').textContent)
    dialog.current.showModal()
  }

  return <>
    <button className="licenses-link" aria-haspopup="dialog" onClick={open}>Third-party licenses</button>
    <dialog className="licenses-dialog" aria-labelledby="licenses-title" ref={dialog}>
      <div>
        <h2 id="licenses-title">Third-party licenses</h2>
        <button className="icon-button" aria-label="Close licenses" onClick={() => dialog.current.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <pre tabIndex={0} aria-label="License text">{text}</pre>
    </dialog>
  </>
}

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wide">
        <div className="footer-columns">
          <div className="footer-brand">
            <Brand />
            <p className="footer-tagline">
              Open Telegram sticker packs, convert formats, edit in Studio, and share stickers directly from your browser.
            </p>
            <div className="footer-brand-actions">
              <a className="footer-action" href={repository} target="_blank" rel="noreferrer">
                <Github size={16} />
                <span>GitHub</span>
                <ArrowUpRight size={14} />
              </a>
              <Link className="footer-action" to="/shared">
                <Share2 size={16} />
                <span>Community</span>
              </Link>
            </div>
          </div>

          <div className="footer-col">
            <h2>Tools</h2>
            <Link to="/">Extractor</Link>
            <Link to="/studio">Sticker Studio</Link>
            <Link to="/templates">Meme Maker</Link>
            <Link to="/story">Story Composer</Link>
            <Link to="/my-stickers">My stickers</Link>
          </div>

          <div className="footer-col">
            <h2>Explore</h2>
            <Link to="/shared?tab=community">Community gallery</Link>
            <Link to="/shared?tab=memes">Popular memes</Link>
            <Link to="/shared?tab=creators">Top creators</Link>
            <Link to={exportPath}>Export stickers</Link>
            <Link to={instagramPath}>Instagram Stories</Link>
          </div>

          <div className="footer-col">
            <h2>Project</h2>
            <Link to="/faq">FAQ</Link>
            <Link to="/about">About</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/contact">Contact</Link>
          </div>
        </div>

        <div className="footer-note">
          <div className="footer-legal">
            <span>© {new Date().getFullYear()} {siteName}</span>
            <span className="footer-sep" aria-hidden="true">·</span>
            <span>Created by <strong className="footer-author" translate="no">Tanay</strong></span>
            <span className="footer-sep" aria-hidden="true">·</span>
            <span>Not affiliated with Telegram or Instagram.</span>
          </div>
          <div className="footer-note-links">
            <button
              type="button"
              className="licenses-link"
              aria-haspopup="dialog"
              onClick={() => window.dispatchEvent(new Event('sticker-open-cookies'))}
            >
              Cookie settings
            </button>
            <span className="footer-sep" aria-hidden="true">·</span>
            {import.meta.env.MODE === 'standalone'
              ? <OfflineLicenses />
              : <a className="licenses-link" href="/third-party-licenses.txt">Third-party licenses</a>}
          </div>
        </div>
      </div>
    </footer>
  )
}
