import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { CheckCircle2, CircleAlert } from 'lucide-react'
import SiteHeader from './components/layout/SiteHeader'
import SiteFooter from './components/layout/SiteFooter'
import CookieConsent from './components/layout/CookieConsent'
import HomePage from './routes/HomePage'
import { AboutPage, ContactPage, FaqPage, PrivacyPage, TermsPage, NotFound } from './routes/InfoPage'
import { getOrigin, pages, pageKey, exportPath, instagramPath, creativeRoutes } from './data/pages'
import CreativePage from './routes/CreativePage'
import useInstall from './pwa/useInstall'
import { preferredLanguage, setLanguage, translate } from './i18n/t'
import { metaTags, pageSchema } from './data/schema'
import useZipExtractor from './hooks/useZipExtractor'
import { FirebaseProvider } from './firebase/auth'
import ErrorBoundary from './components/ErrorBoundary'

const GuidePage = lazy(() => import('./routes/GuidePage'))
const SharedPage = lazy(() => import('./routes/SharedPage'))
const CreatorPage = lazy(() => import('./routes/CreatorPage'))

function usePageNavigation(language) {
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
  }, [key, location.pathname, language])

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
  }, [location])
}

export default function App() {
  const tool = useZipExtractor()
  const install = useInstall(tool)
  const [language, updateLanguage] = useState('en')
  useEffect(() => {
    let saved
    try { saved = localStorage.getItem('sticker-lang') } catch { /* Session only */ }
    const selected = preferredLanguage(saved, navigator.language)
    if (selected === 'hi') setLanguage(selected, updateLanguage, false).catch(() => {})
  }, [])
  usePageNavigation(language)

  const toggleLanguage = () => setLanguage(language === 'hi' ? 'en' : 'hi', updateLanguage)
    .catch(() => tool.notify('Language unavailable. Try again online.', true))

  return (
    <ErrorBoundary>
      <FirebaseProvider>
        <SiteHeader language={language} toggleLanguage={toggleLanguage} install={install} notify={tool.notify} />
        <main id="main" tabIndex={-1}>
          <Suspense fallback={<p className="route-loading" role="status">Loading…</p>}>
            <Routes>
              <Route path="/" element={<HomePage tool={tool} />} />
              {Object.entries(creativeRoutes).map(([path, mode]) =>
                <Route key={path} path={path} element={<CreativePage path={path} mode={mode} tool={tool} />} />)}
              <Route path="/shared" element={<SharedPage tool={tool} />} />
              <Route path="/share/:shareId" element={<SharedPage tool={tool} />} />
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
        <div role="status" aria-live="polite" aria-atomic="true">
          {tool.toast && <div className={'toast' + (tool.toast.error ? ' failed' : '')}>
            {tool.toast.error ? <CircleAlert size={19} /> : <CheckCircle2 size={19} />}
            {tool.toast.message}
          </div>}
        </div>
      </FirebaseProvider>
    </ErrorBoundary>
  )
}
