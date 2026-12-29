import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { MotionConfig } from 'motion/react'
import SiteHeader from './components/layout/SiteHeader'
import SiteFooter from './components/layout/SiteFooter'
import CookieConsent from './components/layout/CookieConsent'
import CommandPalette from './components/layout/CommandPalette'
import GlobalUrlPasteToast from './components/memes/GlobalUrlPasteToast'
import MemeUrlFetcher from './components/memes/MemeUrlFetcher'
import AppToaster from './components/ui/AppToaster'
import HomePage from './routes/HomePage'
import { AboutPage, ContactPage, FaqPage, PrivacyPage, TermsPage, NotFound } from './routes/InfoPage'
import { getOrigin, pages, pageKey, exportPath, instagramPath, creativeRoutes } from './data/pages'
import CreativePage from './routes/CreativePage'
import useInstall from './pwa/useInstall'
import { preferredLanguage, setLanguage, translate } from './i18n/t'
import { metaTags, pageSchema } from './data/schema'
import useZipExtractor from './hooks/useZipExtractor'
import { CommunityProvider } from './firebase/auth'
import ErrorBoundary from './components/ErrorBoundary'
import useBottomBarsOffset from './fx/useBottomBarsOffset'
import { emit } from './fx/fxBus'
import AmbientCursorGlow from './components/fx/AmbientCursorGlow'
import PullCordTheme from './components/fx/PullCordTheme'
import BrandLoader from './components/community/BrandLoader'

function RouteFallback() {
  const { pathname } = useLocation()
  const isCommunity = pathname === '/shared' || pathname.startsWith('/share/') || pathname.startsWith('/creator/')
  return isCommunity ? <BrandLoader label="Loading community…" /> : <p className="route-loading" role="status">Loading…</p>
}

const GuidePage = lazy(() => import('./routes/GuidePage'))
const SharedPage = lazy(() => import('./routes/SharedPage'))
const CreatorPage = lazy(() => import('./routes/CreatorPage'))
const MascotBuddy = lazy(() => import('./components/mascot/MascotBuddy'))

function usePageNavigation() {
  const location = useLocation()
  const key = pageKey(location.pathname)
  const first = useRef(true)
  useEffect(() => {
    const siteOrigin = getOrigin()
    const canonicalPath = (key === '/share' || key === '/creator') ? location.pathname : key
    document.title = translate(pages[key].title)
    const head = document.head
    const canonical = head.querySelector('link[rel="canonical"]') || document.createElement('link')
    canonical.rel = 'canonical'
    canonical.href = siteOrigin + canonicalPath
    if (!canonical.isConnected) head.append(canonical)
    for (const tag of metaTags(key, siteOrigin, canonicalPath)) {
      const attr = tag.name ? 'name' : 'property'
      const selector = 'meta[' + attr + '="' + tag[attr] + '"]'
      const node = head.querySelector(selector) || document.createElement('meta')
      node.setAttribute(attr, tag[attr])
      node.content = tag.content
      if (!node.isConnected) head.append(node)
    }
    const previous = head.querySelector('script[data-schema]')
    if (previous?.dataset.schema === canonicalPath) return
    previous?.remove()
    let current = true
    pageSchema(key, siteOrigin).then(schema => {
      if (!current || !schema) return
      const script = document.createElement('script')
      script.type = 'application/ld+json'
      script.dataset.schema = canonicalPath
      script.textContent = JSON.stringify(schema)
      head.append(script)
    })
    return () => { current = false }
  }, [key, location.pathname])

  useEffect(() => {
    const { hash } = location
    if (hash) {
      const target = document.getElementById(hash.slice(1))
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (target) {
        if (target.tagName === 'DETAILS') target.open = true
        target.tabIndex = -1
        target.focus({ preventScroll: true })
        target.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant' })
      }
    } else if (!first.current) {
      document.getElementById('main').focus({ preventScroll: true })
      window.scrollTo(0, 0)
    }
    first.current = false
  }, [location.pathname, location.hash])
}

export default function App() {
  const tool = useZipExtractor()
  const install = useInstall(tool)
  const [uiLang, setUiLang] = useState('en')
  const [cmdOpen, setCmdOpen] = useState(false)
  const [globalUrl, setGlobalUrl] = useState(null)

  useEffect(() => {
    setLanguage('en', setUiLang, false)
    try { localStorage.setItem('sticker-lang', 'en') } catch { /* Session only */ }
  }, [])

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen(prev => !prev)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function changeUiLang(code) {
    setLanguage(code, setUiLang, true)
    tool.notify(code === 'hi' ? 'App language set to हिन्दी.' : 'App language set to English.')
  }

  function toggleTheme() {
    const root = document.documentElement
    const next = root.dataset.theme === 'light' ? 'dark' : 'light'
    root.dataset.theme = next
    try { localStorage.setItem('sticker-theme', next) } catch { /* Private browsing */ }
    emit('theme:changed', next)
  }

  useBottomBarsOffset()
  usePageNavigation()

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <CommunityProvider>
        <SiteHeader
          install={install}
          notify={tool.notify}
          uiLang={uiLang}
          onUiLangChange={changeUiLang}
          onOpenPalette={() => setCmdOpen(true)}
        />
        <main id="main" tabIndex={-1}>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<HomePage tool={tool} />} />
              {Object.entries(creativeRoutes).map(([path, mode]) =>
                <Route key={path} path={path} element={<CreativePage path={path} mode={mode} tool={tool} />} />)}
              <Route path="/shared" element={<SharedPage tool={tool} uiLang={uiLang} onUiLangChange={changeUiLang} />} />
              <Route path="/share/:shareId" element={<SharedPage tool={tool} uiLang={uiLang} onUiLangChange={changeUiLang} />} />
              <Route path="/creator/:creatorId" element={<CreatorPage tool={tool} />} />
              <Route path={exportPath} element={<GuidePage guide="export" />} />
              <Route path={instagramPath} element={<GuidePage guide="instagram" />} />
              <Route path="/faq" element={<FaqPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </main>
        <SiteFooter />
        <CookieConsent />
        <CommandPalette
          open={cmdOpen}
          onClose={() => setCmdOpen(false)}
          onOpenUrlFetcher={url => setGlobalUrl(url || '')}
          onToggleTheme={toggleTheme}
          uiLang={uiLang}
          onToggleLang={() => changeUiLang(uiLang === 'hi' ? 'en' : 'hi')}
        />
        <GlobalUrlPasteToast onFetch={url => setGlobalUrl(url)} />
        {globalUrl !== null && (
          <MemeUrlFetcher
            initialUrl={globalUrl}
            onClose={() => setGlobalUrl(null)}
            notify={tool.notify}
          />
        )}
        <AppToaster />
        <AmbientCursorGlow />
        <PullCordTheme onToggleTheme={toggleTheme} />
        <Suspense fallback={null}>
          <MascotBuddy tool={tool} />
        </Suspense>
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {tool.toast?.message || ''}
        </div>
        </CommunityProvider>
      </MotionConfig>
    </ErrorBoundary>
  )
}
