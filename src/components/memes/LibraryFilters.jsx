import { Languages, SlidersHorizontal, Smile } from 'lucide-react'
import { LANGUAGES, MOODS } from '../../data/library'

export default function LibraryFilters({
  language,
  mood,
  onFilter,
  category,
  onCategory,
  topics,
  counts,
  moodCounts,
}) {
  const shortLanguage =
    LANGUAGES[language]?.[1] ||
    (language === 'in' ? 'India' : language === 'global' ? 'International' : 'All languages')
  return (
    <div className="library-filters" role="group" aria-label="Library filters">
      <label
        className={'library-filter' + (language ? ' selected' : '')}
        data-short={shortLanguage}
        data-language={language}
      >
        <Languages size={16} aria-hidden="true" />
        <select
          aria-label="Language or region"
          value={language}
          onChange={(e) => onFilter('language', e.target.value)}
        >
          <option value="">All languages</option>
          <option value="in">India</option>
          <option value="global">International</option>
          {Object.entries(LANGUAGES).map(([id, [name, native]]) => (
            <option key={id} value={id}>
              {name}
              {name !== native ? ' · ' + native : ''}
            </option>
          ))}
        </select>
      </label>
      <label className={'library-filter' + (mood ? ' selected' : '')} data-short={MOODS[mood]?.[0] || 'All moods'}>
        <Smile size={16} aria-hidden="true" />
        <select aria-label="Mood" value={mood} onChange={(e) => onFilter('mood', e.target.value)}>
          <option value="">All moods</option>
          {Object.entries(MOODS).map(([id, [name]]) => (
            <option key={id} value={id} disabled={Boolean(moodCounts && !moodCounts[id] && mood !== id)}>
              {name}
              {moodCounts?.[id] ? ' (' + moodCounts[id] + ')' : ''}
            </option>
          ))}
        </select>
      </label>
      <label className={'library-filter' + (category !== 'all' ? ' selected' : '')}>
        <SlidersHorizontal size={15} aria-hidden="true" />
        <select aria-label="Topic" value={category} onChange={(e) => onCategory(e.target.value)}>
          <option value="all">All topics</option>
          {topics
            .filter(([id]) => id !== 'all' && (!Object.keys(counts).length || counts[id] || id === category))
            .map(([id, label]) => (
              <option value={id} key={id}>
                {label}
                {counts[id] ? ' (' + counts[id] + ')' : ''}
              </option>
            ))}
        </select>
      </label>
      {(language || mood || category !== 'all') && (
        <button
          className="clear-library"
          onClick={() => {
            onFilter('clear')
          }}
          type="button"
        >
          Clear filters
        </button>
      )}
    </div>
  )
}
