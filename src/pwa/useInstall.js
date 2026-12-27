import { useEffect, useRef, useState } from 'react'

export default function useInstall(tool) {
  const [prompt, setPrompt] = useState(null)
  const handled = useRef(false)
  useEffect(() => {
    if (import.meta.env.MODE === 'standalone' || !import.meta.env.PROD || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(() => {})
    function ready(event) {
      event.preventDefault()
      setPrompt(event)
    }
    function hide() { setPrompt(null) }
    window.addEventListener('beforeinstallprompt', ready)
    window.addEventListener('appinstalled', hide)
    const url = new URL(location.href)
    const token = url.searchParams.get('shared')
    const time = Number(url.searchParams.get('t'))
    if (token && !handled.current) {
      handled.current = true
      url.searchParams.delete('shared')
      url.searchParams.delete('t')
      history.replaceState(history.state, '', url)
      receive(token, time).then(tool.openZip).catch(() => {
        tool.notify('Couldn’t open the shared ZIP. Choose a ZIP of 256 MB or less.', true)
      })
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', ready)
      window.removeEventListener('appinstalled', hide)
    }
  }, [])

  return prompt && (async () => {
    setPrompt(null)
    try { await prompt.prompt() } catch { tool.notify('Use your browser menu to install this app.', true) }
  })
}

async function receive(token, time) {
  if (!/^[a-f0-9-]{36}$/i.test(token) || !time) throw new Error()
  const cache = await caches.open('sticker-inbox-v1')
  const key = '/__sticker-inbox/' + token + '?t=' + time
  const response = await cache.match(key)
  await cache.delete(key)
  if (!response || Date.now() - time > 120000) throw new Error()
  return new File([await response.blob()], decodeURIComponent(response.headers.get('X-Name')), { type: 'application/zip' })
}
