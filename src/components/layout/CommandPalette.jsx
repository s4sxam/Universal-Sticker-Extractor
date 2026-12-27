import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Command } from 'cmdk'
import {
  Bookmark, Eye, Flame, Globe, Link2, Moon, PanelsTopLeft, Search,
  Share2, Sparkles, Trophy, Volume2, VolumeX, WandSparkles, Wind,
} from 'lucide-react'
import { useMotionPrefs } from '../../fx/useMotionPrefs'

export default function CommandPalette({
  open,
  onClose,
  onOpenUrlFetcher,
  onToggleTheme,
  uiLang,
  onToggleLang,
}) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const { calm, toggleCalm, mascotHidden, toggleMascot, soundOn, toggleSound } = useMotionPrefs()

  useEffect(() => {
    if (!open) return
    setQuery('')
    const onKey = e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const trimmed = query.trim()
  const isUrl = /^https?:\/\/\S+$/i.test(trimmed)

  const run = fn => {
    onClose()
    fn()
  }

  return (
    <div
      className="cmdk-overlay"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="cmdk-dialog" role="dialog" aria-modal="true" aria-label="Command palette">
        <Command label="Command palette" loop shouldFilter={!isUrl}>
          <div className="cmdk-input-wrap">
            <Search size={18} aria-hidden="true" />
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder="Search memes, describe one, paste a URL, or jump…"
              aria-label="Command search"
            />
            <kbd>ESC</kbd>
          </div>
          <Command.List className="cmdk-list">
            <Command.Empty className="cmdk-empty">No matching commands.</Command.Empty>

            {isUrl && (
              <Command.Group heading="Paste URL">
                <Command.Item
                  value="__url_fetch"
                  onSelect={() => run(() => onOpenUrlFetcher?.(trimmed))}
                >
                  <Link2 size={16} color="var(--accent)" />
                  <span>Fetch meme from pasted URL</span>
                  <span className="cmdk-item-hint">Enter</span>
                </Command.Item>
              </Command.Group>
            )}

            {trimmed && !isUrl && (
              <Command.Group heading="Search Memes">
                <Command.Item
                  value={`search-memes-${trimmed}`}
                  onSelect={() => run(() => navigate('/shared?tab=memes&q=' + encodeURIComponent(trimmed)))}
                >
                  <Globe size={16} color="var(--accent)" />
                  <span>Search / Describe “{trimmed}”</span>
                  <span className="cmdk-item-hint">Memes</span>
                </Command.Item>
              </Command.Group>
            )}

            <Command.Group heading="Browse & Saved">
              <Command.Item
                value="browse popular memes infinite library"
                onSelect={() => run(() => navigate('/shared?tab=memes'))}
              >
                <Flame size={16} />
                <span>Browse Popular Memes</span>
                <span className="cmdk-item-hint">/shared?tab=memes</span>
              </Command.Item>
              <Command.Item
                value="saved collections boards bookmarks"
                onSelect={() => run(() => navigate('/shared?tab=saved'))}
              >
                <Bookmark size={16} />
                <span>Saved Collections &amp; Boards</span>
                <span className="cmdk-item-hint">/shared?tab=saved</span>
              </Command.Item>
              <Command.Item
                value="paste download fetch meme url"
                onSelect={() => run(() => onOpenUrlFetcher?.(isUrl ? trimmed : ''))}
              >
                <Link2 size={16} />
                <span>Paste &amp; Download Meme from URL</span>
                <span className="cmdk-item-hint">Fetcher</span>
              </Command.Item>
              <Command.Item
                value="top creators leaderboard"
                onSelect={() => run(() => navigate('/shared?tab=creators'))}
              >
                <Trophy size={16} />
                <span>Top Creators Leaderboard</span>
                <span className="cmdk-item-hint">/shared?tab=creators</span>
              </Command.Item>
              <Command.Item
                value="community gallery"
                onSelect={() => run(() => navigate('/shared?tab=community'))}
              >
                <Share2 size={16} />
                <span>Community Gallery</span>
                <span className="cmdk-item-hint">/shared?tab=community</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Create & Studio">
              <Command.Item
                value="open sticker studio editor"
                onSelect={() => run(() => navigate('/studio'))}
              >
                <WandSparkles size={16} />
                <span>Open Sticker Studio</span>
                <span className="cmdk-item-hint">/studio</span>
              </Command.Item>
              <Command.Item
                value="meme maker templates"
                onSelect={() => run(() => navigate('/templates'))}
              >
                <PanelsTopLeft size={16} />
                <span>Open Meme Maker Templates</span>
                <span className="cmdk-item-hint">/templates</span>
              </Command.Item>
              <Command.Item
                value="story composer 1080 1920 instagram"
                onSelect={() => run(() => navigate('/story'))}
              >
                <Sparkles size={16} />
                <span>Story Composer (1080×1920)</span>
                <span className="cmdk-item-hint">/story</span>
              </Command.Item>
              <Command.Item
                value="my stickers backups local projects"
                onSelect={() => run(() => navigate('/my-stickers'))}
              >
                <Bookmark size={16} />
                <span>My Stickers &amp; Backups</span>
                <span className="cmdk-item-hint">/my-stickers</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Preferences">
              <Command.Item
                value="toggle dark light theme appearance"
                onSelect={() => run(() => onToggleTheme?.())}
              >
                <Moon size={16} />
                <span>Toggle Dark / Light Theme</span>
                <span className="cmdk-item-hint">Theme</span>
              </Command.Item>
              <Command.Item
                value="calm mode reduce motion effects animations"
                onSelect={() => run(() => toggleCalm())}
              >
                <Wind size={16} />
                <span>{calm ? 'Disable Calm Mode (enable effects)' : 'Enable Calm Mode (reduce effects)'}</span>
                <span className="cmdk-item-hint">{calm ? 'ON' : 'OFF'}</span>
              </Command.Item>
              <Command.Item
                value="mascot saturn buddy show hide"
                onSelect={() => run(() => toggleMascot())}
              >
                <Eye size={16} />
                <span>{mascotHidden ? 'Show Saturn Mascot' : 'Hide Saturn Mascot'}</span>
                <span className="cmdk-item-hint">{mascotHidden ? 'Hidden' : 'Shown'}</span>
              </Command.Item>
              <Command.Item
                value="sound effects audio kit mute unmute"
                onSelect={() => run(() => toggleSound())}
              >
                {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
                <span>{soundOn ? 'Mute Pocket Sound Kit' : 'Enable Pocket Sound Kit'}</span>
                <span className="cmdk-item-hint">{soundOn ? 'ON' : 'OFF'}</span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  )
}
