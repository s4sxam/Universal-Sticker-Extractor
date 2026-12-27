import { Gift, ShieldCheck, Zap } from 'lucide-react'
import FlingSticker from '../fx/FlingSticker'

function StickerArt() {
  return <div className="art" aria-hidden="true">
    <FlingSticker className="decal happy" src="/happy.svg" />
    <FlingSticker className="decal ghost" src="/ghost.svg" />
    <FlingSticker className="decal plane" src="/plane.svg" />
    <FlingSticker className="decal heart" src="/heart.svg" />
    <svg className="flight" viewBox="0 0 160 100" fill="none">
      <path d="M3 89C55 95 115 55 83 39C62 29 54 76 103 64C124 59 139 41 154 5" stroke="currentColor" strokeWidth="2.4" strokeDasharray="6 8" strokeLinecap="round"/>
    </svg>
    <svg className="star left-star" viewBox="0 0 32 36" fill="none">
      <path d="M16 2Q17 17 30 18Q17 19 16 34Q15 19 2 18Q15 17 16 2Z" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round"/>
    </svg>
    <svg className="star right-star" viewBox="0 0 32 36">
      <path d="M16 1Q17 17 31 18Q17 19 16 35Q15 19 1 18Q15 17 16 1Z" fill="currentColor" />
    </svg>
    <svg className="rays" viewBox="0 0 53 49" stroke="currentColor" strokeWidth="4.3" strokeLinecap="round" fill="none">
      <path d="M7 23 5 6m15 20L31 8m-3 32 19-6"/>
    </svg>
    <svg className="loop" viewBox="0 0 94 46" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" fill="none">
      <path d="M4 14C5 37 27 39 40 21S36-3 29 11c-11 23 34 40 60 7" />
    </svg>
  </div>
}

export default function Hero() {
  return <>
    <StickerArt />
    <div className="hero">
      <h1>Universal Sticker <span>Extractor<svg aria-hidden="true" viewBox="0 0 235 15" preserveAspectRatio="none">
        <path d="M4 12C58 1 165-3 230 7Q237 10 228 11C157 6 81 8 5 15Q-3 15 4 12Z" fill="currentColor"/>
      </svg></span></h1>
      <p>Open a ZIP, find your favorites, and export stickers in the format you need.</p>
      <ul className="trust">
        <li><ShieldCheck /><span>Processed on <span className="trust-full">your </span>device</span></li>
        <li><Zap />Instant</li>
        <li><Gift />Free</li>
      </ul>
    </div>
  </>
}
