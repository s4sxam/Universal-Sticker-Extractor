import { Search, X } from 'lucide-react'

export default function DualSearchBar({ value, onChange, mode, onModeChange, detectedMode, onClear }) {
  return (
    <div className="discover-search">
      <Search size={18} aria-hidden="true" />
      <input type="search" value={value} dir="auto" aria-label="Search memes by name or description"
        onChange={event => onChange(event.target.value)}
        placeholder={mode === 'describe' ? 'Describe a scene…' : mode === 'name' ? 'Search by name…' : 'Search memes…'} />
      {value && <button type="button" onClick={onClear} aria-label="Clear search"><X size={16} /></button>}
      <select aria-label="Search mode" value={mode} onChange={event => onModeChange(event.target.value)}>
        <option value="auto">{value && detectedMode ? 'Auto · ' + (detectedMode === 'describe' ? 'Scene' : 'Name') : 'Auto'}</option>
        <option value="name">Name</option>
        <option value="describe">Scene</option>
      </select>
    </div>
  )
}
