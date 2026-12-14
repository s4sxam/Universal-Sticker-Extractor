import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  ArrowUpRight, Bookmark, ChevronDown, Compass, Flame, GalleryVerticalEnd, HelpCircle, Home,
  LogIn, LogOut, Menu, Moon, PanelsTopLeft, Share2, ShieldCheck, Sun, Trophy, User, UserPen, WandSparkles, X,
} from 'lucide-react'
import { exportPath, instagramPath, siteName } from '../../data/pages'
import { useAuth } from '../../firebase/auth'
import { preloadStudio } from '../../routes/CreativePage'
import Avatar from '../community/Avatar'
import ProfileDialog from '../dialogs/ProfileDialog'
import '../../styles/shared.css'

export function Brand() {
  return <Link to="/" className="brand">
    <img src="/mark.svg" width="42" height="42" alt="" />
    <span>{siteName}</span>
  </Link>
}

function ThemeToggle() {
  function toggleTheme() {
    const root = document.documentElement
    const next = root.dataset.theme === 'light' ? 'dark' : 'light'
    root.dataset.theme = next
    try { localStorage.setItem('sticker-theme', next) } catch { /* Private browsing */ }
  }
  return <button className="theme-toggle" type="button" onClick={toggleTheme}>
    <span className="sun"><Sun size={18} /><span className="theme-name">Light mode</span></span>
    <span className="moon"><Moon size={18} /><span className="theme-name">Dark mode</span></span>
  </button>
}

function AccountControl({ onEditProfile }) {
  const { user, profile, authReady, signingIn, signInWithGoogle, signOutUser } = useAuth()
  const [open, setOpen] = useState(false)
  const menu = useRef(null)
  const location = useLocation()

  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!menu.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  if (!authReady) return null

  if (!user) {
    return (
      <button type="button" className="auth-signin" disabled={signingIn} onClick={signInWithGoogle}>
        <LogIn size={16} />
        {signingIn ? 'Signing in…' : 'Sign in'}
      </button>
    )
  }

  const label = profile?.displayName || user.displayName || user.email?.split('@')[0] || 'Account'
  const handle = profile?.username ? '@' + profile.username : user.email
  const avatarSrc = profile?.avatarUrl ?? user.photoURL
  const myProfileUrl = profile?.username ? '/creator/@' + profile.username : '/creator/' + user.uid

  return (
    <div className="auth-control" ref={menu}>
      <button type="button" className="auth-chip" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu">
        <Avatar name={label} photo={avatarSrc} />
        <span className="auth-name" dir="auto">{label}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="auth-menu" role="menu">
          <div className="auth-menu-header">
            <strong dir="auto">{label}</strong>
            <span dir="auto">{handle}</span>
          </div>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onEditProfile() }}>
            <UserPen size={16} /> Edit profile &amp; @handle
          </button>
          <Link to={myProfileUrl} role="menuitem" onClick={() => setOpen(false)}>
            <User size={16} /> My creator page
          </Link>
          <Link to="/shared?tab=mine" role="menuitem" onClick={() => setOpen(false)}>
            <Share2 size={16} /> My uploads
          </Link>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); signOutUser() }}>
            <LogOut size={16} /> Sign out
          </button>
        </div>
      )}
    </div>
  )
}

function GuideLinks() {
  return <>
    <NavLink to={exportPath}>Export Telegram stickers <ArrowUpRight size={16} /></NavLink>
    <NavLink to={instagramPath}>Stickers for Instagram <ArrowUpRight size={16} /></NavLink>
  </>
}

function GuideMenu() {
  const [open, setOpen] = useState(false)
  const menu = useRef(null)
  const toggle = useRef(null)
  const location = useLocation()
  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!menu.current.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  return <div className="guide-menu" ref={menu} onKeyDown={event => {
    if (event.key === 'Escape') {
      setOpen(false)
      toggle.current.focus()
    }
  }}>
    <button ref={toggle} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="guide-links">
      Guides <ChevronDown size={15} />
    </button>
    <div hidden={!open} className="guide-links" id="guide-links"><GuideLinks /></div>
  </div>
}

function MobileDrawer({ language, toggleLanguage, install, onEditProfile }) {
  const drawer = useRef(null)
  const location = useLocation()
  const { user, profile, authReady, signingIn, signInWithGoogle, signOutUser } = useAuth()
  useEffect(() => { drawer.current.close() }, [location])
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)')
    const close = () => drawer.current.close()
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])

  const displayName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Google User'
  const handleOrEmail = profile?.username ? '@' + profile.username : user?.email
  const avatarSrc = profile?.avatarUrl ?? user?.photoURL
  const myProfileUrl = profile?.username ? '/creator/@' + profile.username : user?.uid ? '/creator/' + user.uid : '/shared'

  return <>
    <button
      className="icon-button menu-button"
      aria-label="Open menu"
      aria-haspopup="dialog"
      onClick={() => { preloadStudio(); drawer.current.showModal() }}
    >
      <Menu size={22} />
    </button>
    <dialog
      ref={drawer}
      className="drawer"
      aria-label="Site menu"
      onClick={event => { if (event.target === drawer.current) drawer.current.close() }}
    >
      <div className="drawer-content">
        <div className="drawer-top">
          <Brand />
          <button className="icon-button drawer-close" aria-label="Close menu" onClick={() => drawer.current.close()}>
            <X size={20} />
          </button>
        </div>

        {authReady && (
          <div className="drawer-account">
            {user ? (
              <div style={{ display: 'grid', gap: '10px' }}>
                <div className="drawer-user-card">
                  <div className="drawer-user">
                    <Avatar name={displayName} photo={avatarSrc} />
                    <div>
                      <strong dir="auto">{displayName}</strong>
                      <span dir="auto">{handleOrEmail}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="drawer-signout"
                    onClick={() => { drawer.current.close(); signOutUser() }}
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="drawer-signout"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => { drawer.current.close(); onEditProfile() }}
                  >
                    <UserPen size={14} /> Edit profile
                  </button>
                  <Link
                    to={myProfileUrl}
                    className="drawer-signout"
                    style={{ flex: 1, justifyContent: 'center' }}
                    onClick={() => drawer.current.close()}
                  >
                    <User size={14} /> Profile
                  </Link>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="primary drawer-signin"
                disabled={signingIn}
                onClick={() => { drawer.current.close(); signInWithGoogle() }}
              >
                <LogIn size={17} /> {signingIn ? 'Signing in…' : 'Sign in with Google'}
              </button>
            )}
          </div>
        )}

        <nav className="drawer-nav" aria-label="Mobile">
          <div className="drawer-group">
            <NavLink to="/" end><Home size={18} /><span>Home</span></NavLink>
          </div>

          <div className="drawer-group">
            <span className="drawer-heading">Create</span>
            <NavLink to="/studio" onPointerEnter={preloadStudio} onFocus={preloadStudio}><WandSparkles size={18} /><span>Sticker Studio</span></NavLink>
            <NavLink to="/templates" onPointerEnter={preloadStudio} onFocus={preloadStudio}><PanelsTopLeft size={18} /><span>Meme Maker</span></NavLink>
            <NavLink to="/story" onPointerEnter={preloadStudio} onFocus={preloadStudio}><GalleryVerticalEnd size={18} /><span>Story Composer</span></NavLink>
          </div>

          <div className="drawer-group">
            <span className="drawer-heading">Library &amp; Community</span>
            <NavLink to="/my-stickers" onPointerEnter={preloadStudio} onFocus={preloadStudio}><Bookmark size={18} /><span>My stickers</span></NavLink>
            <NavLink to="/shared" end><Share2 size={18} /><span>Community gallery</span></NavLink>
            <Link to="/shared?tab=memes" onClick={() => drawer.current.close()}><Flame size={18} /><span>Popular memes</span></Link>
            <Link to="/shared?tab=creators" onClick={() => drawer.current.close()}><Trophy size={18} /><span>Top creators</span></Link>
          </div>

          <div className="drawer-group">
            <span className="drawer-heading">Guides &amp; Support</span>
            <NavLink to={exportPath}><ArrowUpRight size={18} /><span>Export Telegram stickers</span></NavLink>
            <NavLink to={instagramPath}><ArrowUpRight size={18} /><span>Stickers for Instagram</span></NavLink>
            <Link to="/#how-it-works" onClick={() => drawer.current.close()}><Compass size={18} /><span>How it works</span></Link>
            <NavLink to="/faq"><HelpCircle size={18} /><span>FAQ</span></NavLink>
            <NavLink to="/privacy"><ShieldCheck size={18} /><span>Privacy</span></NavLink>
          </div>
        </nav>

        <div className="drawer-footer">
          <div className="drawer-controls">
            <ThemeToggle />
            <button
              type="button"
              className="drawer-lang"
              onClick={toggleLanguage}
              translate="no"
              lang={language === 'en' ? 'hi' : 'en'}
            >
              {language === 'en' ? 'हिन्दी' : 'English'}
            </button>
          </div>
          {install && (
            <button type="button" className="secondary drawer-install" onClick={() => { drawer.current.close(); install() }}>
              Install app
            </button>
          )}
        </div>
      </div>
    </dialog>
  </>
}

export default function SiteHeader({ language, toggleLanguage, install, notify }) {
  const [editingProfile, setEditingProfile] = useState(false)
  const { authError } = useAuth()
  const shownAuthError = useRef('')
  useEffect(() => {
    if (!authError) {
      shownAuthError.current = ''
      return
    }
    if (shownAuthError.current === authError) return
    shownAuthError.current = authError
    notify?.(authError, true)
  }, [authError, notify])
  const actions = <>
    {install && <button className="install-action" onClick={install}>Install app</button>}
    <button className="language-action" onClick={toggleLanguage} translate="no" lang={language === 'en' ? 'hi' : 'en'}>
      {language === 'en' ? 'हिन्दी' : 'English'}
    </button>
  </>
  return <>
    <Link className="skip-link" to="#main">Skip to content</Link>
    <header className="site-header">
      <div className="header-inner wide">
        <Brand />
        <nav className="desktop-links" aria-label="Main">
          <NavLink to="/studio" onPointerEnter={preloadStudio} onFocus={preloadStudio}>Sticker Studio</NavLink>
          <NavLink to="/my-stickers" onPointerEnter={preloadStudio} onFocus={preloadStudio}>My stickers</NavLink>
          <NavLink to="/shared">Community</NavLink>
          <GuideMenu />
          <NavLink to="/faq">FAQ</NavLink>
          {actions}
          <AccountControl onEditProfile={() => setEditingProfile(true)} />
          <span className="divider" />
          <ThemeToggle />
        </nav>
        <MobileDrawer language={language} toggleLanguage={toggleLanguage} install={install} onEditProfile={() => setEditingProfile(true)} />
      </div>
    </header>
    {editingProfile && <ProfileDialog onClose={() => setEditingProfile(false)} notify={notify} />}
  </>
}
