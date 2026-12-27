// These are suggestions for preparing a still image for Cutouts.
export const instagramRules = {
  transparency: {
    ok: 'Transparency detected.',
    warn: 'No transparency detected. Try Cutouts to isolate the subject.',
  },
  resolution: {
    minSide: 400,
    ok: 'Resolution looks good for a small sticker.',
    warn: 'This sticker may look blurry when enlarged.',
  },
  format: {
    convert: ['webp', 'tgs'],
    ok: 'No format change suggested.',
    warn: 'Export a still PNG for Cutouts.',
    fix: 'png',
  },
  weight: {
    maxBytes: 5 * 1024 * 1024,
    ok: 'File size looks good.',
    warn: 'Large file. Try exporting at a smaller size.',
    fix: 'resize',
  },
  padding: {
    minOpaqueRatio: 0.6,
    ok: 'Most pixels are opaque.',
    warn: 'Check for empty space around the subject before trimming.',
    fix: 'trim',
  },
}
