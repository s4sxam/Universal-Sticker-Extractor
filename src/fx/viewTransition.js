import { flushSync } from 'react-dom'
import { isFxEnabled } from './flags'
import { prefersReducedMotion } from './useMotionPrefs'

export function navigateWithTransition(navigate, to, options) {
  if (
    !isFxEnabled('viewTransitions') ||
    typeof document === 'undefined' ||
    typeof document.startViewTransition !== 'function' ||
    prefersReducedMotion()
  ) {
    navigate(to, options)
    return
  }

  try {
    document.startViewTransition(() => {
      flushSync(() => {
        navigate(to, options)
      })
    })
  } catch {
    navigate(to, options)
  }
}
