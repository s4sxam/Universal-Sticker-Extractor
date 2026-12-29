import { serverMode, sendFeed } from '../../services/feedV3'
import { useState, useRef, useEffect } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { allowedHere, canonical, changeControl, controls, visit, resetLearning, readSavedConsent } from '../../services/feedVisit'
import { recordEvent } from '../../services/feedEvents'

const reasons = {selected_language:'Matches the language or collection you selected.',
  matched_topic:'Matches a topic you chose or interacted with.', discovery:'A different pick from the available collection.',
  following:'From a creator you follow.', search:'Matches your search.', earlier:'From your earlier picks.',
  new_release:'Recently published.'}

export function WhyCard({item}) {
  const dialog=useRef(null)
  const [message,setMessage]=useState('')
  const creator=item.creatorId||item.ownerId
  async function hide(kind) {
    if(!allowedHere(item))return
    if(kind==='less')recordEvent(item,'dismiss')
    if(kind==='report') {
      try {
        if(!item.chainId)throw Error()
        await sendFeed({reason:'review',id:item.id,exposureId:item.exposureId,chainId:item.chainId},undefined,'feed-reports')
        window.dispatchEvent(new CustomEvent('feed-notice',{detail:'Report received. Item hidden.'}))
      } catch { window.dispatchEvent(new CustomEvent('feed-notice',{detail:'Item hidden locally. Report could not be sent.'})) }
    }
    dialog.current?.close()
    changeControl(kind==='block'?'blocked':'hidden',kind==='block'?creator:canonical(item))
  }
  return <>
    <button className="feed-why" type="button" aria-label="Why this?" title="Why this?" onClick={()=>dialog.current?.showModal()}><MoreHorizontal size={18}/></button>
    <dialog ref={dialog} className="feed-dialog" onClick={e=>{if(e.target===dialog.current)dialog.current.close()}}>
      <section><h3>Why this?</h3>
        <p>{reasons[item.reason] || 'Part of your selected collection.'}</p>
        <p dir="auto">{item.title}</p>
        <div className="feed-buttons">
          <button className="secondary" type="button" onClick={()=>hide('less')}>Show less</button>
          <button className="secondary" type="button" onClick={()=>hide('hide')}>Hide</button>
          {creator && <button className="secondary" type="button" onClick={()=>hide('block')}>Block creator</button>}
          <button className="secondary" type="button" disabled={!!message} onClick={()=>{setMessage('Sending…');hide('report')}}>{message||'Report'}</button>
          <button className="primary" type="button" onClick={()=>dialog.current.close()}>Close</button>
        </div>
      </section>
    </dialog>
  </>
}

function AccountHistory({v}){
  const [status,setStatus]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    sendFeed({action:'status'},controller.signal,'feed-controls',v).then(setStatus).catch(()=>{})
    return ()=>controller.abort()
  },[v])
  async function change(action){
    setBusy(true)
    try{
      await sendFeed({action,consent:action==='enable_sync'},undefined,'feed-controls',v)
      resetLearning(v.viewer)
    }catch{setError('The account change could not be saved. Try again.')}
    finally{setBusy(false)}
  }
  if(!status?.sync&&(!status?.available||!v.personalized))return null
  return <div>
    <p>Account sync sends views and actions for new recommendations across your devices. Changing sync clears learned history. Hidden items stay on this device.</p>
    <label><input type="checkbox" disabled={busy} checked={status.sync}
      onChange={e=>change(e.target.checked?'enable_sync':'disable_sync')}/> Sync my recommendations with my account</label>
    {status.sync&&<button type="button" className="text-link" disabled={busy} onClick={()=>change('reset')}>Reset account recommendations</button>}
    {error&&<p role="alert">{error}</p>}
  </div>
}

export function HistoryOptions(){
  const [state,set]=useState(controls)
  const v=visit()
  const permitted=readSavedConsent()?.preferences
  return <section className="history-options">
    <h3>Personalized recommendations</h3>
    <p>Keep viewed items on this device for seven days and remember the last opening for a day.
      Limited item IDs and interest weights go to this site's feed service. With history off, picks may repeat after a reload.</p>
    {permitted ? <label><input type="checkbox" checked={v.personalized}
      onChange={e=>resetLearning(v.viewer,e.target.checked)}/> I am 18 or older and want personalized picks on this device</label> :
      <button type="button" className="text-link" onClick={()=>window.dispatchEvent(new Event('sticker-open-cookies'))}>Allow preference storage in cookie settings</button>}
    {serverMode&&v.viewer!=='guest'&&<AccountHistory v={v}/>}
    <details><summary>Manage hidden items and blocked creators</summary>
      {Object.entries(state).flatMap(([kind,ids])=>ids.map(id=><p key={kind+id}>{id} <button type="button" className="text-link"
        onClick={()=>{changeControl(kind,id,true);set(controls())}}>Restore</button></p>))}
      {!state.hidden.length&&!state.blocked.length&&!state.muted.length&&<p>Nothing hidden.</p>}
    </details>
  </section>
}
export function FeedEnd({state,onClear}){
  if(!state || (!state.earlier && !state.paused && !state.caughtUp && !state.idle))return null
  return <div className="feed-end">
    {state.idle && <button type="button" className="secondary" onClick={state.refresh}>New picks available</button>}
    {state.earlier && <span>Earlier picks</span>}
    {state.paused && <button type="button" className="secondary" onClick={state.more}>Continue</button>}
    {state.caughtUp && <><strong>You're caught up</strong>
      {state.available && <button type="button" className="secondary" onClick={state.replay}>See earlier picks</button>}
      <button type="button" className="text-link" onClick={onClear}>Change filters</button></>}
  </div>
}
