import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Github, Upload } from 'lucide-react'
import FaqAccordion from '../components/content/FaqAccordion'
import Falling404 from '../components/fx/Falling404'
import { exportPath, repository } from '../data/pages'

export function ReturnLink() {
  return <Link className="primary" to="/"><Upload size={18} /> Back to extractor</Link>
}

export function Page({ title, intro, children }) {
  return <article className="info-page narrow">
    <Link to="/" className="back-link"><ArrowLeft size={16} /> Universal Sticker Extractor</Link>
    <h1>{title}</h1>
    {intro && <p className="lead">{intro}</p>}
    {children}
  </article>
}

export function FaqPage() {
  return <Page title="Frequently asked questions">
    <FaqAccordion />
    <section>
      <h2>Need more help?</h2>
      <p>See <Link to={exportPath}>how to export a sticker pack</Link> or <Link to="/contact">contact the project</Link>.</p>
    </section>
    <ReturnLink />
  </Page>
}

export function PrivacyPage() {
  return <Page title="Privacy" intro="Your ZIP and the stickers inside it stay on your device unless you choose to share them online.">
    <section>
      <h2>What happens to my files?</h2>
      <p>Your browser reads your ZIP, creates previews, checks images and prepares downloads locally. Choosing New ZIP clears the current pack. Closing the tab clears previews while keeping locally saved projects and collections.</p>
      <p>Downloads and copies on your clipboard remain available after you close a pack. If you share an export or open Instagram, the app you choose receives those files under its own privacy policy.</p>
    </section>
    <section>
      <h2>What does this site remember?</h2>
      <p>Local storage remembers your theme, language, meme region/language mix, liked feed memes, taste weights, Studio tip dismissals, and whether you’ve seen the Instagram guide. Your cookie choice is stored in a first-party <code>sticker_consent</code> cookie.</p>
      <p>Recent pack history (up to six packs), Studio projects, and saved meme collections stay locally in IndexedDB on this device. Clear site data or use the in-app controls to delete them anytime. The standalone file uses session editing, so download backups before closing it.</p>
      <p>The website caches app files for offline use. Opening a ZIP from the system share menu can temporarily place it in local Cache Storage until pickup completes.</p>
    </section>
    <section>
      <h2>Optional accounts, sharing and recommendations</h2>
      <p>Core ZIP extraction and Studio editing require no account. If you sign in with Google, this site stores your account, creator profile, shared stickers, likes, and follows with its configured community provider (Supabase or Firebase). You can edit visibility or delete your shared stickers at any time.</p>
      <p>Community sends your selected filters and searches to the feed service. Shared feeds use a first-party session cookie for guests. A server can keep a page order for up to a day to prevent repeats. Hidden items and blocked creators stay in your browser and their IDs are used to exclude results.</p>
      <p>If you turn on device personalization, the app remembers the previous opening for a day, recent views for seven days and interest weights until you reset them. Limited IDs and weights are sent with feed requests. Eligible signed-in users can opt into account sync separately. It sends views and actions to the account service. Use recommendation settings to reset or disable it.</p>
      <p>Approved third-party previews load from their source. The optional KLIPY browser sends searches, a temporary identifier, shares and reports directly to KLIPY. Opening the link import tool sends the URL you provide to this site's fetch service.</p>
      <p>On deployments with Telegram import enabled, importing a public pack sends its name to the import service and Telegram. External services have their own privacy policies.</p>
    </section>
    <ReturnLink />
  </Page>
}

export function TermsPage() {
  return <Page title="Terms of use" intro="Use Universal Sticker Extractor with files you have permission to open and use.">
    <section>
      <h2>Respect creators</h2>
      <p>Stickers belong to their respective creators or rights holders. Downloading or converting a sticker gives you no additional rights to share, modify, or sell it. Check the creator’s terms and any rules of the platform where you share it.</p>
    </section>
    <section>
      <h2>Keep your originals</h2>
      <p>Universal Sticker Extractor is provided as is. Browser support and available device memory can affect previews and downloads. Keep your original ZIP and check the files you save.</p>
    </section>
    <section>
      <h2>Independent project</h2>
      <p>This tool is independent of Telegram and Instagram. Their names and trademarks belong to their respective owners.</p>
    </section>
    <ReturnLink />
  </Page>
}

export function AboutPage() {
  return <Page title="About Universal Sticker Extractor" intro="A small browser tool for finding that one sticker in a big ZIP file.">
    <p>Start with a ZIP of your stickers. Preview the images and clips together, pick your favorites, and save them individually or in one archive. Your files stay on your device.</p>
    <section>
      <h2>Behind the project</h2>
      <p>Universal Sticker Extractor is a community project by <a href="https://github.com/s4sxam">s4sxam</a> and contributors. It uses React and JSZip to do the work in your browser.</p>
      <a className="text-link" href={repository}><Github size={17} /> View the project on GitHub <ArrowUpRight size={15} /></a>
    </section>
    <ReturnLink />
  </Page>
}

export function ContactPage() {
  return <Page title="Contact and support" intro="Report a problem or request a feature through the project’s GitHub issues.">
    <p>For a quick answer, check the <Link to="/faq">frequently asked questions</Link> first.</p>
    <section>
      <h2>Reporting an issue</h2>
      <p>Include your browser and device, the file formats in your ZIP, what you tried, and any error message. GitHub issues are public. Leave out private files, chats, and personal information.</p>
      <a className="primary" href={repository + '/issues'}><Github size={18} /> Open GitHub issues <ArrowUpRight size={16} /></a>
    </section>
  </Page>
}

export function NotFound() {
  return <div className="not-found narrow">
    <img src="/ghost.svg" alt="" width="138" height="132" />
    <span>404</span>
    <Falling404 />
    <p>Try the extractor or find an answer in the <Link to="/faq">FAQ</Link>.</p>
    <ReturnLink />
  </div>
}
