import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronDown, Download, FileArchive, Images, Instagram, LockKeyhole, PanelTop, Sparkles, Sticker } from 'lucide-react'
import { instagramPath } from '../../data/pages'
import FaqAccordion from './FaqAccordion'

const steps = [
  [FileArchive, 'Choose your ZIP', 'Open a ZIP containing sticker images or videos.'],
  [Images, 'Find a sticker', 'Search by name or filter by type. Open the info button to check dimensions and transparency.'],
  [Download, 'Save your favorites', 'Click a sticker to save it, or select several to rename, convert and download together.'],
  [Instagram, 'Add to Instagram', 'Choose Instagram to prepare PNGs, then use Cutouts in a Story.'],
]
const features = [
  [LockKeyhole, 'Private by default', 'Your browser opens the ZIP locally. Your files stay on your device.'],
  [Sparkles, 'Custom exports', 'Trim empty edges, add an outline or choose a background for JPG images.'],
  [PanelTop, 'Works in your browser', 'Use your phone or computer. No account, app install, or subscription needed.'],
]

export default function LandingSections() {
  return <div className="landing">
    <section id="how-it-works" className="wide section">
      <h2>How it works</h2>
      <ol className="steps">
        {steps.map(([Icon, title, text], i) => <li key={title} className="step">
          <div className="step-top">
            <span className="step-icon"><Icon size={23} /></span>
            <span className="step-num" aria-hidden="true">0{i + 1}</span>
          </div>
          <h3>{title}</h3>
          <p>{text}</p>
        </li>)}
      </ol>
    </section>
    <section className="wide features" aria-label="Features">
      {features.map(([Icon, title, text]) => <article key={title}>
        <Icon size={23} />
        <div><h3>{title}</h3><p>{text}</p></div>
      </article>)}
    </section>
    <section className="narrow section" id="guides">
      <h2>Sticker guides</h2>
      <details className="guide-fold">
        <summary>
          <span className="instagram-icon"><Instagram size={23} /></span>
          <h3>Use your stickers on Instagram</h3><ChevronDown size={21} />
        </summary>
        <div>
          <ol>
            <li>Download a sticker to your phone. If you saved a ZIP, unpack it first.</li>
            <li>Save the image to your photo library and start an Instagram Story.</li>
            <li>Tap the sticker icon, choose Cutouts, and pick your saved image. Position it on your Story.</li>
          </ol>
          <Link className="text-link" to={instagramPath}>Read the full guide <ArrowUpRight size={17} /></Link>
        </div>
      </details>
    </section>
    <section className="narrow section" id="faq">
      <h2>Frequently asked questions</h2>
      <FaqAccordion limit={5} />
      <Link to="/faq" className="text-link"><Sticker size={17} /> All questions <ArrowUpRight size={16} /></Link>
    </section>
  </div>
}
