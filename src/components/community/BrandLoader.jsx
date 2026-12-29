export default function BrandLoader({ label = 'Loading community…', compact = false }) {
  return (
    <div
      className={compact ? 'brand-loader brand-loader--compact' : 'route-loading brand-loader'}
      role="status"
      aria-live="polite"
    >
      <div className="brand-loader-stage" aria-hidden="true">
        <span className="brand-loader-aura" />
        <span className="brand-loader-ring" />
        <span className="brand-loader-orbit">
          <span className="brand-loader-spark" />
        </span>
        <span className="brand-loader-badge">
          <img src="/mark.svg" alt="" width={compact ? 48 : 68} height={compact ? 48 : 68} decoding="async" />
        </span>
      </div>
      <div className="brand-loader-meta">
        <span className="brand-loader-label">{label}</span>
        <span className="brand-loader-bar" aria-hidden="true">
          <span className="brand-loader-bar-fill" />
        </span>
      </div>
    </div>
  )
}
