import { useLayoutEffect, useState } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { useAuth } from '../../firebase/auth'
import { beginVisit, linkEntry, scopeKey, visit, readSetting, writeSetting } from '../../services/feedVisit'
import { clearFeedCache } from '../../services/feedLoader'
import BrandLoader from '../community/BrandLoader'

// Only ready identities may own a preload. React's mount/cleanup probe reuses the same entry.
export default function VisitBoundary({children,notify}) {
  const {authReady,user}=useAuth()
  const viewer=user?.uid||'guest'
  const location=useLocation()
  const action=useNavigationType()
  const [session,setSession]=useState(null)
  useLayoutEffect(()=>{
    if(!authReady)return
    function start(reset=false) {
      if(reset || visit().viewer!==viewer)clearFeedCache()
      const v=beginVisit({viewer,entry:location.key,restore:!reset && action==='POP'})
      if(viewer==='guest'&&!readSetting(scopeKey('migrated'))){
        const hidden=readSetting('sticker-taste-profile')?.hiddenIds
        if(hidden?.length&&!readSetting(scopeKey('controls')))writeSetting(scopeKey('controls'),{hidden})
        writeSetting(scopeKey('migrated'),true)
      }
      setSession(v)
      window.dispatchEvent(new Event('feed-viewer-ready'))
    }
    start()
    const restart=()=>start(true)
    const notice=e=>notify?.(e.detail)
    const storage=e=>{
      if(e.key===scopeKey('epoch',viewer)||e.key==='sticker-cookie-consent')restart()
      if(e.key===scopeKey('controls',viewer))window.dispatchEvent(new Event('feed-controls'))
    }
    window.addEventListener('storage',storage)
    window.addEventListener('feed-scope',restart)
    window.addEventListener('feed-notice',notice)
    return ()=>{
      window.removeEventListener('storage',storage)
      window.removeEventListener('feed-scope',restart)
      window.removeEventListener('feed-notice',notice)
    }
  },[authReady,viewer])
  useLayoutEffect(()=>{ if(session)linkEntry(location.key) },[location.key,session])
  if(!authReady || session?.viewer!==viewer)return <BrandLoader label="Loading community…" />
  return children(session)
}
