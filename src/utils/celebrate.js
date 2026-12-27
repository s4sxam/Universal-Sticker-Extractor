import confetti from 'canvas-confetti'

export function celebrateStickers() {
  if (typeof window === 'undefined') return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  confetti({
    particleCount: 55,
    spread: 65,
    origin: { y: 0.72 },
    colors: ['#ffcf48', '#bc9cff', '#ff88a7', '#5de1ac', '#73bcff'],
  })
}
