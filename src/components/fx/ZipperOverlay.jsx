import { isFxEnabled } from '../../fx/flags'
import { useMotionPrefs } from '../../fx/useMotionPrefs'

export default function ZipperOverlay({ open = false }) {
  const { effectiveReduced } = useMotionPrefs()
  if (!isFxEnabled('zipper') || effectiveReduced) return null

  return (
    <span
      className="zipper-overlay"
      aria-hidden="true"
      style={{ '--open': open ? 1 : 0 }}
    >
      <span className="zipper-glow" />
      <span className="zipper-flap is-left" />
      <span className="zipper-flap is-right" />
      <span className="zipper-teeth" />
      <span className="zipper-pull" />
    </span>
  )
}
