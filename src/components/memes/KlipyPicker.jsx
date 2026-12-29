import {useEffect,useRef,useState} from 'react'
import {Images,X} from 'lucide-react'
import {uuid} from '../../services/feedVisit'
import {klipyAction,klipySearch} from '../../services/klipy'
import BrandLoader from '../community/BrandLoader'
import './klipy.css'

const key=import.meta.env.VITE_KLIPY_APP_KEY
export default function KlipyPicker(){
  const dialog=useRef(null),controller=useRef(null)
  const [customer]=useState(uuid)
  const [query,setQuery]=useState('')
  const [kind,setKind]=useState('static-memes')
  const [page,setPage]=useState(null)
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>()=>controller.current?.abort(),[])
  function clear(){
    controller.current?.abort()
    setPage(null)
    setNotice('')
    setBusy(false)
  }
  async function browse(next=1){
    clear()
    const {signal}=controller.current=new AbortController()
    setBusy(true)
    try{
      const config=await fetch('/api/feed-providers',{cache:'no-store',signal})
      if(!config.ok||!(await config.json()).klipy)throw Error()
      const result=await klipySearch({key,customer,query,kind,page:next,signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])})
      if(signal.aborted)return
      setPage(result)
      if(!result.rows.length)setNotice('No matches. Try another phrase.')
      dialog.current.scrollTop=0
    }catch{if(!signal.aborted)setNotice('KLIPY is unavailable. Try again later.')}
    finally{if(!signal.aborted)setBusy(false)}
  }
  async function act(row,action){
    const signal=controller.current.signal
    let shared=false
    try{
      if(action==='share'){
        if(navigator.share)await navigator.share({url:row.url,title:row.title})
        else await navigator.clipboard.writeText(row.url)
        shared=true
      }
      if(signal.aborted)return
      await klipyAction({key,customer,kind:page.kind,query:page.query,action,slug:row.slug,signal})
      if(!signal.aborted)setNotice(shared?(navigator.share?'Shared.':'Link copied.'):'Reported to KLIPY.')
    }catch(error){
      if(!signal.aborted&&error.name!=='AbortError')setNotice(shared?'Link shared. KLIPY could not confirm the event.':'Action failed. Please try again.')
    }
  }
  return <>
    <button type="button" onClick={()=>dialog.current.showModal()}><Images size={16}/> Browse KLIPY</button>
    <dialog className="feed-dialog klipy-picker" aria-labelledby="klipy-name" ref={dialog} onClose={()=>{clear();setQuery('')}}>
      <section>
        <header><h3 id="klipy-name">Powered by KLIPY</h3>
          <button type="button" aria-label="Close KLIPY" onClick={()=>dialog.current.close()}><X size={18}/></button>
        </header>
        <p>Search sends your phrase and a temporary ID directly to KLIPY. Leave the field empty for trending results.</p>
        <form onSubmit={e=>{e.preventDefault();browse()}}>
          <select aria-label="Collection" value={kind} onChange={e=>{clear();setKind(e.target.value)}}>
            <option value="static-memes">Memes</option><option value="clips">Clips</option><option value="gifs">GIFs</option><option value="stickers">Stickers</option>
          </select>
          <input aria-label="Search KLIPY" maxLength={100} value={query} placeholder="Search KLIPY" onChange={e=>{clear();setQuery(e.target.value)}}/>
          <button className="primary" disabled={busy}>{query.trim()?'Search':'Trending'}</button>
        </form>
        {busy ? <BrandLoader compact label="Loading KLIPY…" /> : <div role="status">{notice}</div>}
        {page&&<><div className="klipy-results">
          {page.rows.map((row,i)=><article key={i}>
            {row.video?<video playsInline controls controlsList="nodownload" preload="none" src={row.url} aria-label={row.title}
              onPlay={e=>dialog.current.querySelectorAll('video').forEach(v=>{if(v!==e.currentTarget)v.pause()})}/>:
              <img loading="lazy" referrerPolicy="no-referrer" src={row.url} alt={row.title}/>}
            <footer>
              <button type="button" onClick={()=>act(row,'share')}>{navigator.share?'Share':'Copy link'}</button>
              <button type="button" onClick={()=>act(row,'report')}>Report offensive</button>
            </footer>
          </article>)}
        </div><footer>
          {page.page>1&&<button type="button" onClick={()=>browse(page.page-1)}>Previous</button>}
          {page.more&&<button type="button" className="secondary" onClick={()=>browse(page.page+1)}>Next page</button>}
        </footer></>}
      </section>
    </dialog>
  </>
}
