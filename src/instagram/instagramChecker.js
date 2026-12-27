import { instagramRules } from '../data/instagramRules.js'

export function checkForInstagram(info) {
  if (info.unavailable) return []
  const rules = instagramRules
  const { mime = '', ext = mime.split('/')[1] } = info
  const warnings = {
    transparency: info.hasAlpha === false,
    resolution: Math.max(info.width, info.height) < rules.resolution.minSide,
    format: mime.startsWith('video/') || rules.format.convert.includes(ext),
    weight: info.bytes > rules.weight.maxBytes,
    padding: info.opaqueRatio < rules.padding.minOpaqueRatio,
  }
  return Object.entries(warnings).map(([id, warn]) => {
    const rule = rules[id]
    const level = warn ? 'warn' : 'ok'
    const result = { id, level, message: rule[level], messageKey: `instagram.${id}.${level}` }
    if (warn && rule.fix) result.fix = rule.fix
    return result
  })
}
