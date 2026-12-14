import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, Github, Upload } from 'lucide-react'
import FaqAccordion from '../components/content/FaqAccordion'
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
  return <Page title="Privacy" intro="Your ZIP and the stickers inside it stay on your device.">
    <section>
      <h2>What happens to my files?</h2>
      <p>Your browser reads your ZIP, creates previews, checks images and prepares downloads locally. Choosing New ZIP clears the current pack. Closing the tab clears previews but keeps locally saved projects.</p>
      <p>Downloads and copies on your clipboard remain available after you close a pack. If you share an export, the app you choose receives those files. Its own privacy policy applies.</p>
    </section>
    <section>
      <h2>What does this site remember?</h2>
      <p>Local storage remembers your theme, language, recent pack preference and whether you’ve seen the Instagram guide. If enabled, recent history saves up to six pack names, timestamps and small thumbnails in IndexedDB. Clear history from the home page.</p>
      <p>Studio can save projects and image layers in IndexedDB on this device. Use My stickers to back up or delete projects. Clearing browser data can erase your work. The standalone file uses session editing, so download backups before closing it.</p>
      <p>The website caches app files for offline use. Opening a ZIP from the system share menu can temporarily put it in local Cache Storage. The receiving page removes the copy on pickup. If opening fails, old transfers are removed on a later visit. Clear site data to remove all local caches.</p>
    </section>
    <section>
      <h2>Hosting and external links</h2>
      <p>The host receives normal page requests, including browser and network information. The sample ZIP, fonts and optional cutout model come from this site. Cutout processing runs locally. The site has no analytics or account system.</p>
      <p>On deployments with Telegram import enabled, importing a public pack sends its name to the import service and Telegram. A separate Telegram bot, if deployed, receives the sticker and chat identifier you send it. These services are optional. Sharing to Instagram hands the chosen export to Instagram. External services have their own privacy policies.</p>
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
    <h1>That page is missing</h1>
    <p>Try the extractor or find an answer in the <Link to="/faq">FAQ</Link>.</p>
    <ReturnLink />
  </div>
}
