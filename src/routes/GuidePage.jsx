import { Link } from 'react-router-dom'
import { ArrowUpRight, Info } from 'lucide-react'
import { guides, references } from '../data/guides'
import { Page, ReturnLink } from './InfoPage'

export default function GuidePage({ guide }) {
  const { title, intro, sections } = guides[guide]
  const isExport = guide === 'export'
  return <Page title={title} intro={intro}>
    {isExport && <nav aria-label="Jump to device" className="device-links">
      {sections.map(({ title }) => <Link key={title} to={'#' + title.toLowerCase()}>{title}</Link>)}
    </nav>}
    {sections.map((section, index) => <section key={section.title} id={section.title.toLowerCase().split(' ')[0]}>
      <h2>{section.title}</h2>
      <ol className="guide-steps">
        {section.steps.map(({ title, text }) => <li key={title}>
          <h3>{title}</h3><p>{text}</p>
        </li>)}
      </ol>
      {section.note && <aside className="note"><Info size={18} />{section.note}</aside>}
      {index === 0 && <figure>
        <img src={isExport ? '/select-stickers.png' : '/save-sticker.png'}
          alt={isExport
            ? 'Universal Sticker Extractor in selection mode with two stickers checked and the Download selected button.'
            : 'Sticker preview with a download icon next to each filename.'}
          loading="lazy" />
        <figcaption>{isExport
          ? 'Select stickers to save a smaller ZIP, or use Download all for the full pack.'
          : 'Tap a preview to download a single sticker. A WebP file saves as a PNG.'}</figcaption>
      </figure>}
    </section>)}
    <ReturnLink />
    <section className="references">
      <h2>More help</h2>
      {references[guide].map(({ name, url }) => <a className="text-link" key={url} href={url}>{name} <ArrowUpRight size={16} /></a>)}
    </section>
  </Page>
}
