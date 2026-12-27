export const shortcuts = [
  ['Ctrl / ⌘ + A', 'Select all matching stickers'],
  ['Shift + click', 'Select a range in selection mode'],
  ['Esc', 'Close a panel or leave selection mode'],
  ['D', 'Download the selection or pack'],
  ['C', 'Copy the focused image as PNG'],
  ['I', 'Inspect the focused sticker'],
  ['/', 'Focus search'],
  ['?', 'Show keyboard shortcuts'],
]

export function shouldHandleKey(event) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey ||
    event.target?.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) return false
  if (event.metaKey || event.ctrlKey) return !event.shiftKey && event.key.toLowerCase() === 'a'
  return (!event.shiftKey || event.key === '?') && ['Escape', 'd', 'c', 'i', '/', '?'].includes(event.key)
}
