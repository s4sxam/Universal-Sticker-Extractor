import { useEffect, useRef, useState } from 'react'
import { Drawer } from 'vaul'
import { X } from 'lucide-react'
import '../../styles/panels.css'

function useIsMobile() {
  const [mobile, setMobile] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(max-width: 760px)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(max-width: 760px)')
    const onChange = e => setMobile(e.matches)
    setMobile(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  return mobile
}

export default function Panel({ title, children, onClose, side = false }) {
  const isMobile = useIsMobile()
  const ref = useRef(null)

  useEffect(() => {
    if (isMobile) return
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
    }
  }, [isMobile])

  if (isMobile) {
    return (
      <Drawer.Root open onOpenChange={open => { if (!open) onClose?.() }}>
        <Drawer.Portal>
          <Drawer.Overlay className="vaul-overlay" />
          <Drawer.Content className="vaul-content" aria-labelledby="panel-title">
            <div className="vaul-handle" aria-hidden="true" />
            <header className="vaul-header">
              <Drawer.Title asChild>
                <h2 id="panel-title">{title}</h2>
              </Drawer.Title>
              <button className="icon-button" onClick={onClose} aria-label="Close panel">
                <X size={21} />
              </button>
            </header>
            <div className="vaul-body">
              {children}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    )
  }

  return (
    <dialog
      className={'tool-panel' + (side ? ' sheet' : '')}
      ref={ref}
      aria-labelledby="panel-title"
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === ref.current) onClose() }}
    >
      <div className="panel-content">
        <header>
          <h2 id="panel-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close panel"><X size={21} /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
