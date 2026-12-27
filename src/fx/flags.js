export const FX_FLAGS = {
  mascot: true,
  zipper: true,
  pullCord: true,
  flingHero: true,
  holoTilt: true,
  burstBeam: true,
  cursorGlow: true,
  stickerPeel: true,
  loupe: true,
  falling404: true,
  scratchCard: true,
  memeDeck: true,
  mascotEatsZip: true,
  foilPack: true,
  gacha: true,
  fridgeWall: true,
  viewTransitions: true,
  soundKit: true,
}

export function isFxEnabled(key) {
  return Boolean(FX_FLAGS[key])
}
