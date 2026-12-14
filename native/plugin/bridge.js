import { Capacitor, registerPlugin } from './capacitor-core.js'

if (Capacitor.isNativePlatform()) {
  window.StickerStoryHost = registerPlugin('StickerStory')
}
