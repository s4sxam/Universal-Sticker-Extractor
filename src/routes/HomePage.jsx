import { lazy, Suspense, useEffect } from 'react'
import Hero from '../components/upload/Hero'
import DropZone from '../components/upload/DropZone'
import LandingSections from '../components/content/LandingSections'
import { Link } from 'react-router-dom'
import { WandSparkles, GalleryVerticalEnd, PanelsTopLeft } from 'lucide-react'
import PackImport from '../components/upload/PackImport'
import RecentPacks from '../components/upload/RecentPacks'
import CommunitySpotlight from '../components/content/CommunitySpotlight'
import { preloadStudio } from './CreativePage'

const Preview = lazy(() => import('../components/preview/Preview'))

export default function HomePage({ tool }) {
  useEffect(() => {
    if (tool.pack || !tool.focusNext.current) return
    tool.focusNext.current = false
    document.getElementById('choose-zip')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [tool.pack, tool.focusNext])

  useEffect(() => {
    const id = typeof requestIdleCallback === 'function'
      ? requestIdleCallback(() => preloadStudio(), { timeout: 2000 })
      : setTimeout(preloadStudio, 1200)
    return () => typeof cancelIdleCallback === 'function' ? cancelIdleCallback(id) : clearTimeout(id)
  }, [])

  return <>
    {tool.pack ? <Suspense fallback={<p className="route-loading" role="status">Opening stickers…</p>}>
      <Preview tool={tool} />
    </Suspense> : (
      <div className="upload-stage">
        <Hero />
        <DropZone tool={tool} />
        <PackImport tool={tool} />
        <nav className="creative-links narrow" aria-label="Create">
          <Link to="/studio?start=photo" onPointerEnter={preloadStudio} onFocus={preloadStudio}><WandSparkles size={18} />Make a sticker</Link>
          <Link to="/templates" onPointerEnter={preloadStudio} onFocus={preloadStudio}><PanelsTopLeft size={18} />Meme Maker</Link>
          <Link to="/story" onPointerEnter={preloadStudio} onFocus={preloadStudio}><GalleryVerticalEnd size={18} />Story Composer</Link>
        </nav>
        {import.meta.env.MODE !== 'standalone' && <RecentPacks tool={tool} />}
      </div>
    )}
    {!tool.pack && import.meta.env.MODE !== 'standalone' && <CommunitySpotlight tool={tool} />}
    <LandingSections />
  </>
}
