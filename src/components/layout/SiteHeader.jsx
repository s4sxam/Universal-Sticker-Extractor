import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import {
  ArrowUpRight, Bookmark, ChevronDown, Compass, Flame, GalleryVerticalEnd, HelpCircle, Home,
  LogIn, LogOut, Menu, Moon, PanelsTopLeft, Search, Share2, ShieldCheck, Sun, Trophy, User, UserPen, WandSparkles, X,
} from 'lucide-react'
import { exportPath, instagramPath, siteName } from '../../data/pages'
import { useAuth } from '../../firebase/auth'
import { preloadStudio } from '../../routes/CreativePage'
import Avatar from '../community/Avatar'
import ProfileDialog from '../dialogs/ProfileDialog'
import { emit } from '../../fx/fxBus'
import '../../styles/shared.css'

export function Brand({ compact = false }) {
  return (
    <Link to="/" className={'brand' + (compact ? ' is-compact' : '')} aria-label={siteName}>
      <img src="/mark.svg" width="38" height="38" alt="" />
      <span className="brand-full">{siteName}</span>
      {compact && <span className="brand-short" aria-hidden="true">Sticker Extractor</span>}
    </Link>
  )
}

function ThemeToggle({ showLabel = false }) {
  function toggleTheme() {
    const root = document.documentElement
    const next = root.dataset.theme === 'light' ? 'dark' : 'light'
    root.dataset.theme = next
    try { localStorage.setItem('sticker-theme', next) } catch { /* Private browsing */ }
    emit('theme:changed', next)
  }
  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle color theme"
      title="Toggle dark / light mode"
    >
      <span className="sun"><Sun size={17} />{showLabel && <span className="theme-name">Light mode</span>}</span>
      <span className="moon"><Moon size={17} />{showLabel && <span className="theme-name">Dark mode</span>}</span>
    </button>
  )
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
      <button type="button" className="auth-signin header-pill-btn" disabled={signingIn} onClick={signInWithGoogle}>
        <LogIn size={15} />
        <span className="signin-label">{signingIn ? 'Signing in…' : 'Sign in'}</span>
      </button>
    )
  }

  const label = profile?.displayName || user.displayName || user.email?.split('@')[0] || 'Account'
  const handle = profile?.username ? '@' + profile.username : user.email
  const avatarSrc = profile?.avatarUrl ?? user.photoURL
  const myProfileUrl = profile?.username ? '/creator/@' + profile.username : '/creator/' + user.uid

  return (
    <div className="auth-control" ref={menu}>
      <button
        type="button"
        className="auth-chip"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={'Account menu for ' + label}
      >
        <Avatar name={label} photo={avatarSrc} />
        <span className="auth-name" dir="auto">{label}</span>
        <ChevronDown size={13} />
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
    <NavLink to={exportPath}>Export Telegram stickers <ArrowUpRight size={15} /></NavLink>
    <NavLink to={instagramPath}>Stickers for Instagram <ArrowUpRight size={15} /></NavLink>
  </>
}

function GuideMenu() {
  const [open, setOpen] = useState(false)
  const menu = useRef(null)
  const toggle = useRef(null)
  const location = useLocation()
  const isGuideActive = location.pathname === exportPath || location.pathname === instagramPath

  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!menu.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  return (
    <div
      className="guide-menu"
      ref={menu}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          setOpen(false)
          toggle.current?.focus()
        }
      }}
    >
      <button
        type="button"
        ref={toggle}
        className={'nav-pill-item' + (isGuideActive ? ' active' : '')}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="guide-links"
      >
        Guides <ChevronDown size={14} />
      </button>
      <div hidden={!open} className="guide-links" id="guide-links"><GuideLinks /></div>
    </div>
  )
}

function MobileDrawer({ install, onEditProfile, uiLang, onUiLangChange, onOpenPalette }) {
  const drawer = useRef(null)
  const location = useLocation()
  const { user, profile, authReady, signingIn, signInWithGoogle, signOutUser } = useAuth()
  useEffect(() => { if (drawer.current?.open) drawer.current.close() }, [location])
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1080px)')
    const close = () => { if (drawer.current?.open) drawer.current.close() }
    desktop.addEventListener('change', close)
    return () => desktop.removeEventListener('change', close)
  }, [])

  const displayName = profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Google User'
  const handleOrEmail = profile?.username ? '@' + profile.username : user?.email
  const avatarSrc = profile?.avatarUrl ?? user?.photoURL
  const myProfileUrl = profile?.username ? '/creator/@' + profile.username : user?.uid ? '/creator/' + user.uid : '/shared'

  return <>
    <button
      type="button"
      className="icon-button menu-button"
      aria-label="Open menu"
      aria-haspopup="dialog"
      onClick={() => { preloadStudio(); drawer.current?.showModal() }}
    >
      <Menu size={21} />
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
          <button type="button" className="icon-button drawer-close" aria-label="Close menu" onClick={() => drawer.current?.close()}>
            <X size={20} />
          </button>
        </div>

        {onOpenPalette && (
          <button
            type="button"
            className="drawer-search-btn"
            onClick={() => { drawer.current?.close(); onOpenPalette() }}
          >
            <Search size={16} />
            <span>Search memes, URLs, tools…</span>
          </button>
        )}

        {authReady && (
          <div className="drawer-account">
            {user ? (
              <div className="drawer-user-stack">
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
                    onClick={() => { drawer.current?.close(); signOutUser() }}
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
                <div className="drawer-user-links">
                  <button
                    type="button"
                    className="drawer-signout"
                    onClick={() => { drawer.current?.close(); onEditProfile() }}
                  >
                    <UserPen size={14} /> Edit profile
                  </button>
                  <Link
                    to={myProfileUrl}
                    className="drawer-signout"
                    onClick={() => drawer.current?.close()}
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
                onClick={() => { drawer.current?.close(); signInWithGoogle() }}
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
            <NavLink to="/shared?tab=community" end><Share2 size={18} /><span>Community gallery</span></NavLink>
            <Link to="/shared?tab=memes" onClick={() => drawer.current?.close()}><Flame size={18} /><span>Popular memes</span></Link>
            <Link to="/shared?tab=creators" onClick={() => drawer.current?.close()}><Trophy size={18} /><span>Top creators</span></Link>
          </div>

          <div className="drawer-group">
            <span className="drawer-heading">Guides &amp; Support</span>
            <NavLink to={exportPath}><ArrowUpRight size={18} /><span>Export Telegram stickers</span></NavLink>
            <NavLink to={instagramPath}><ArrowUpRight size={18} /><span>Stickers for Instagram</span></NavLink>
            <Link to="/#how-it-works" onClick={() => drawer.current?.close()}><Compass size={18} /><span>How it works</span></Link>
            <NavLink to="/faq"><HelpCircle size={18} /><span>FAQ</span></NavLink>
            <NavLink to="/privacy"><ShieldCheck size={18} /><span>Privacy</span></NavLink>
          </div>
        </nav>

        <div className="drawer-footer">
          <div className="drawer-controls">
            <ThemeToggle showLabel />
          </div>
          {install && (
            <button type="button" className="secondary drawer-install" onClick={() => { drawer.current?.close(); install() }}>
              Install app
            </button>
          )}
        </div>
      </div>
    </dialog>
  </>
}

export default function SiteHeader({ install, notify, uiLang = 'en', onUiLangChange, onOpenPalette }) {
  const [editingProfile, setEditingProfile] = useState(false)
  const [shortcutLabel, setShortcutLabel] = useState('Ctrl K')
  const { authError } = useAuth()
  const shownAuthError = useRef('')
  useEffect(() => {
    try {
      const platform = navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || ''
      if (/mac|iphone|ipad|ipod/i.test(platform)) setShortcutLabel('⌘K')
    } catch { /* Default to Ctrl K */ }
  }, [])
  useEffect(() => {
    if (!authError) {
      shownAuthError.current = ''
      return
    }
    if (shownAuthError.current === authError) return
    shownAuthError.current = authError
    notify?.(authError, true)
  }, [authError, notify])

  return <>
    <Link className="skip-link" to="#main">Skip to content</Link>
    <header className="site-header">
      <div className="header-inner">
        <div className="header-left">
          <Brand compact />
        </div>

        <nav className="desktop-nav-rail" aria-label="Main">
          <NavLink className="nav-pill-item" to="/" end>Extractor</NavLink>
          <NavLink className="nav-pill-item" to="/studio" onPointerEnter={preloadStudio} onFocus={preloadStudio}>Studio</NavLink>
          <NavLink className="nav-pill-item" to="/my-stickers" onPointerEnter={preloadStudio} onFocus={preloadStudio}>My stickers</NavLink>
          <NavLink className="nav-pill-item" to="/shared">Community</NavLink>
          <GuideMenu />
          <NavLink className="nav-pill-item" to="/faq">FAQ</NavLink>
        </nav>

        <div className="header-right">
          <div className="desktop-actions">
            {onOpenPalette && (
              <button
                type="button"
                className="header-cmd-btn"
                onClick={onOpenPalette}
                aria-label="Open command palette"
                title={`Search & commands (${shortcutLabel})`}
              >
                <Search size={14} />
                <kbd>{shortcutLabel}</kbd>
              </button>
            )}
            {install && (
              <button type="button" className="header-install-btn" onClick={install}>
                Install
              </button>
            )}
            <ThemeToggle />
            <AccountControl onEditProfile={() => setEditingProfile(true)} />
          </div>
          <div className="mobile-actions">
            {onOpenPalette && (
              <button
                type="button"
                className="icon-button mobile-search-btn"
                onClick={onOpenPalette}
                aria-label="Search memes and tools"
              >
                <Search size={19} />
              </button>
            )}
            <MobileDrawer
              install={install}
              onEditProfile={() => setEditingProfile(true)}
              uiLang={uiLang}
              onUiLangChange={onUiLangChange}
              onOpenPalette={onOpenPalette}
            />
          </div>
        </div>
      </div>
    </header>
    {editingProfile && <ProfileDialog onClose={() => setEditingProfile(false)} notify={notify} />}
  </>
}

