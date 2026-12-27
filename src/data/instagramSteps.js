export const instagramSteps = {
  title: 'Add to Instagram',
  open: 'Open Instagram',
  ios: 'Use the share sheet to save images to Photos, or download and save them from Files.',
  android: 'Pick a photo app from the share sheet or open the images from Downloads.',
  desktop: 'Transfer the PNGs to your phone and save them to your photo library.',
  steps: [
    'If you downloaded a ZIP, extract the PNGs first.',
    'Open Instagram and start a Story with a background.',
    'Tap the sticker icon and choose Cutouts.',
    'Choose your saved PNG. Check the outline, or select the subject manually.',
    'Tap Use sticker. You can reuse it from the sticker tray.',
  ],
}

export function detectOs({ userAgent = '', maxTouchPoints = 0 } = {}) {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  return /Android/.test(userAgent) ? 'android' : 'desktop'
}
