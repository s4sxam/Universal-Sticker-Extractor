import { useState } from 'react'

export function ColorField({ label, value, onChange }) {
  const [draft, setDraft] = useState(value)
  function change(color) {
    setDraft(color)
    if (/^#[0-9a-f]{6}$/i.test(color)) onChange(color)
  }
  return <div className="color-field">
    <span>{label}</span>
    <button className="swatch white" aria-label={label + ' white'} onClick={() => change('#ffffff')} />
    <button className="swatch black" aria-label={label + ' black'} onClick={() => change('#000000')} />
    <input type="color" aria-label={label} value={value} onChange={event => change(event.target.value)} />
    <input type="text" spellCheck="false" maxLength={7} aria-label={label + ' hex code'} value={draft}
      onChange={event => change(event.target.value)} onBlur={() => setDraft(value)} />
  </div>
}

export default function OutlineEditor({ outline, color, set }) {
  return <>
    <label className="slider-field">Outline
      <input type="range" min="0" max="24" value={outline} onChange={event => set({ outline: Number(event.target.value) })} />
      <span>{outline ? outline + ' px' : 'Off'}</span>
    </label>
    {outline > 0 && <ColorField value={color} label="Outline color" onChange={value => set({ color: value })} />}
  </>
}
