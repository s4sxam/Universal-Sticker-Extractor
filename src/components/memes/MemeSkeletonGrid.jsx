const RATIOS = ['1 / 1', '4 / 3', '4 / 5', '5 / 4', '3 / 4', '1 / 1']

export default function MemeSkeletonGrid({ count = 12, label = 'Loading more memes…' }) {
  return (
    <div aria-busy="true">
      <span className="sr-only" role="status">{label}</span>
      <ul className="meme-feed-grid" aria-hidden="true">
        {Array.from({ length: count }).map((_, i) => (
          <li key={i} className="skel-card">
            <div
              className="skel skel-media"
              style={{ aspectRatio: RATIOS[i % RATIOS.length], '--skel-col': i % 4 }}
            />
            <div className="skel-body">
              <div className="skel skel-line-title" style={{ '--skel-col': i % 4 }} />
              <div className="skel skel-line-meta" style={{ '--skel-col': i % 4 }} />
              <div className="skel-actions">
                <div className="skel skel-pill" style={{ '--skel-col': i % 4 }} />
                <div className="skel skel-pill" style={{ '--skel-col': i % 4 }} />
                <div className="skel skel-pill" style={{ '--skel-col': i % 4 }} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
