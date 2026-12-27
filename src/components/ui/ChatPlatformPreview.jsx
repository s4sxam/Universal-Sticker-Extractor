import { useState } from 'react'

const PLATFORMS = [
  { id: 'wa-dark', label: 'WhatsApp Dark', bg: '#0b141a', bubble: '#202c33', text: '#e9edef', time: '10:42 PM' },
  { id: 'wa-light', label: 'WhatsApp Light', bg: '#efeae2', bubble: '#ffffff', text: '#111b21', time: '10:42 PM' },
  { id: 'tg-dark', label: 'Telegram', bg: '#17212b', bubble: '#2b5278', text: '#f5f5f5', time: '10:42' },
  { id: 'discord', label: 'Discord', bg: '#313338', bubble: '#2b2d31', text: '#dbdee1', time: 'Today 22:42' },
  { id: 'story', label: 'IG Story', bg: 'linear-gradient(160deg,#3b1d5e,#c0295c 55%,#f5a623)', bubble: 'transparent', text: '#fff', time: 'Safe zone' },
]

export default function ChatPlatformPreview({ src, alt = 'Sticker preview' }) {
  const [active, setActive] = useState('wa-dark')
  const p = PLATFORMS.find(x => x.id === active) || PLATFORMS[0]
  const isStory = p.id === 'story'

  return (
    <div className="chat-preview-wrap">
      <div className="chat-preview-tabs" role="tablist" aria-label="Preview platform">
        {PLATFORMS.map(item => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active === item.id}
            onClick={() => setActive(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        className={`chat-preview-stage${isStory ? ' is-story' : ''}`}
        style={{ background: p.bg, color: p.text }}
      >
        {isStory && <div className="story-safe-guide top" aria-hidden="true">Header / profile area</div>}
        <div className="chat-preview-sticker-row">
          {!isStory && (
            <div className="chat-bubble-msg" style={{ background: p.bubble }}>
              <span>Send that sticker</span>
              <small>{p.time}</small>
            </div>
          )}
          <div className="chat-sticker-slot">
            <img src={src} alt={alt} />
            {!isStory && <span className="chat-sticker-time">{p.time}</span>}
          </div>
        </div>
        {isStory && <div className="story-safe-guide bottom" aria-hidden="true">Reply bar safe zone</div>}
      </div>
    </div>
  )
}
