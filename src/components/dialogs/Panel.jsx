import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function Panel({ title, children, onClose, side = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return <dialog className={'tool-panel' + (side ? ' sheet' : '')} ref={ref} aria-labelledby="panel-title"
    onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === ref.current) onClose() }}>
    <div className="panel-content">
      <header>
        <h2 id="panel-title">{title}</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close panel"><X size={21} /></button>
      </header>
      {children}
    </div>
  </dialog>
}
