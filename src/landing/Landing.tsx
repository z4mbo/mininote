import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react'
import { ArrowDownToLine, ArrowUpRight, Cloud, HardDrive, Menu, Plus, Server } from 'lucide-react'
import { Library, OpenSource, GuideNav } from './Library'
import { Atmosphere } from './Atmosphere'
import { Features } from './Features'
import { tourArt } from './paintings'
import { Waitlist } from '../Waitlist'
import { Brand, Dialog, IconButton } from '../ui'
const Downloads = lazy(() => import('./Downloads'))
// Styles are bundled at the page entry for the browser.

const questions = [
  [
    'Where are my notes stored?',
    'You choose a vault, which is an ordinary folder of .md files. The desktop app starts in Documents/Mininote. In a browser, the first vault lives in local browser storage. Open a folder in Chrome or Edge to write directly to disk, or export a ZIP before clearing site data.',
  ],
  [
    'Can I use my existing Markdown files?',
    'Yes. Open your notes folder or import individual Markdown files. Mininote preserves nested folders and offers a source view for syntax that blocks can’t represent. Back up your vault before trying a new editor.',
  ],
  [
    'Can I write equations?',
    'Yes. Use $ for inline math and $$ for display equations in Markdown. For a whole paper, choose LaTeX article when you create a note. The optional 55 MB pdfLaTeX download lets you compile single-file documents and export a PDF offline.',
  ],
  [
    'Can I share just one note?',
    'Yes. In the web app, choose Share to review a copy. Give it a different title, take out personal details, then publish. Anyone with the link can read it until you revoke it. You decide which edits go public. For live editing, invite people to a separate shared workspace.',
  ],
  [
    'Do I need AI to use Mininote?',
    'No. Notes, links, search and the graph work without a model. You can also find keywords or make fill-in-the-blank quizzes locally. For AI tasks, choose the text and provider first. API usage is billed separately by your provider.',
  ],
  [
    'Can I write offline?',
    'Yes. The desktop app works offline. In a browser, open Settings while you’re online and wait for “Ready to use offline”. Mininote can then reopen without a connection. Your notes stay on your device until you connect a sync service.',
  ],
  [
    'Can I host my own vault?',
    'Yes. Run the Mininote server on your own machine and connect from the Sync panel. A private network such as Tailscale lets you reach it without exposing your vault to the public internet.',
  ],
  [
    'What happens if I stop using Mininote?',
    'Your Markdown files stay in the folder you chose. Open them with any text editor, or export your browser vault as a ZIP with its folder structure intact.',
  ],
]

function Pricing({ join }: { join: () => void }) {
  return (
    <section id="pricing" className="section pricing">
      <h2>Choose where your notes live.</h2>
      <div className="plans">
        <div>
          <HardDrive />
          <h3>On your device</h3>
          <strong>Free</strong>
          <p>Full editor, local folders and Markdown export. No account needed.</p>
          <a href="/app?new=1">Start writing</a>
        </div>
        <div>
          <Server />
          <h3>On your server</h3>
          <strong>Free</strong>
          <p>Sync through a server you control. You provide the storage and hosting.</p>
          <a href="/app?panel=sync">Connect a server</a>
        </div>
        <div>
          <Cloud />
          <h3>Mininote Cloud</h3>
          <strong>Early access</strong>
          <p>The same vault on every device. We run the sync server for you.</p>
          <button className="early" onClick={join}>
            Join the list
          </button>
        </div>
      </div>
    </section>
  )
}

// The first page of the tour before it has loaded, set to the same measures as in tour.css.
function TourPoster() {
  return (
    <div className="demo-border" aria-hidden="true">
      <div className="demo-load tour-poster">
        <img {...tourArt} alt="" />
        <div>
          <strong>Kyoto in spring</strong>
          <p>
            The city is quietest just before sunrise. The streets are still empty. Start along the
            canal with a pocket notebook.
          </p>
          <b>A slow morning</b>
          <ul>
            <li>Catch the first train to Fushimi Inari</li>
            <li>Walk the Philosopher’s Path</li>
            <li>Find a seat by the garden at Hōnen-in</li>
          </ul>
          <em>Leave a little room in the day for getting lost.</em>
        </div>
      </div>
    </div>
  )
}

export default function Landing() {
  const [modal, setModal] = useState<'download' | 'privacy' | 'menu' | 'waitlist' | null>(null)
  const [Tour, prepare] = useState<ComponentType>()
  const [near, approach] = useState(false)
  const tour = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.has('waitlist')) setModal('waitlist')
    if (params.has('download')) setModal('download')
    if (location.hash)
      requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView())
  }, [])
  useEffect(() => {
    if (near) {
      // The poster stays until the tour can take its place, or if it never comes.
      import('./Example').then((it) => prepare(() => it.default)).catch(() => {})
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) approach(true)
      },
      { rootMargin: '100px 0px' },
    )
    observer.observe(tour.current!)
    return () => observer.disconnect()
  }, [near])
  const download = () => setModal('download')
  const close = () => {
    setModal(null)
    // Once dismissed, a refresh does not bring it back. The rest of the address stays as it was.
    const { pathname, search, hash } = location
    const rest = search
      .slice(1)
      .split('&')
      .filter((part) => !/^(download|waitlist)(=|$)/.test(part))
      .join('&')
    if (rest !== search.slice(1))
      history.replaceState(history.state, '', pathname + (rest && '?' + rest) + hash)
  }
  const links = (
    <>
      <a href="#features" onClick={close}>
        Features
      </a>
      <a href="#templates" onClick={close}>
        Templates
      </a>
      <a href="#pricing" onClick={close}>
        Pricing
      </a>
      <a href="#faq" onClick={close}>
        FAQ
      </a>
    </>
  )
  return (
    <div className="landing">
      <main>
        {/* Its controls are there by the time the keyboard reaches them. */}
        <div className="intro" id="top" onFocus={() => approach(true)}>
          <Atmosphere />
          <header className="land-head">
            <a href="#top" aria-label="Mininote home">
              <Brand />
            </a>
            <nav aria-label="Website">{links}</nav>
            <div>
              <a href="/app" className="open-app">
                Open app
              </a>
              <IconButton
                className="mobile-menu"
                icon={Menu}
                label="Open navigation"
                onClick={() => setModal('menu')}
              />
            </div>
          </header>
          <div className="hero-copy">
            <h1>A quiet place to think.</h1>
            <p>
              Write and connect your notes in plain Markdown. <br />
              They stay on your device. No account needed.
            </p>
            <div className="hero-buttons">
              <a className="button primary" href="/app?new=1">
                Start writing
              </a>
              <button className="button download" onClick={download}>
                <ArrowDownToLine /> Download
              </button>
            </div>
          </div>
          <div className="demo-wrap" id="tour" ref={tour}>
            {Tour ? <Tour /> : <TourPoster />}
          </div>
        </div>
        <Library />
        <Features />
        <OpenSource />
        <Pricing join={() => setModal('waitlist')} />
        <section className="section faq" id="faq">
          <h2>A few questions.</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question} name="faq">
                <summary>
                  {question}
                  <Plus size={18} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="closing">
          <Atmosphere evening />
          <div className="closing-copy">
            <h2>Start with a blank page.</h2>
            <a href="/app?new=1" className="button primary">
              Start writing
            </a>
          </div>
        </section>
        <GuideNav />
      </main>
      <footer className="land-foot">
        <a href="#top">
          <Brand />
        </a>
        <nav aria-label="Footer">
          <a href="https://github.com/z4mbo/mininote" target="_blank" rel="noopener noreferrer">
            GitHub <ArrowUpRight size={13} />
          </a>
          <button onClick={download}>Download</button>
          <button onClick={() => setModal('privacy')}>Privacy</button>
          <a href="/app">Open app</a>
        </nav>
      </footer>
      {modal === 'waitlist' && (
        <Waitlist
          close={close}
          interest={new URLSearchParams(location.search).get('waitlist') === 'ai' ? 'ai' : 'sync'}
        />
      )}
      {modal === 'download' && (
        <Suspense fallback={null}>
          <Downloads close={close} />
        </Suspense>
      )}
      {modal === 'menu' && (
        <Dialog title="Menu" className="nav-overlay" close={close}>
          <nav aria-label="Website">{links}</nav>
        </Dialog>
      )}
      {modal === 'privacy' && (
        <Dialog title="Your notes and privacy" close={close}>
          <div className="form">
            <p>
              Local notes are stored in the folder you choose or in this browser’s IndexedDB.
              Mininote also keeps a local cache, preferences and recent versions. Clearing site data
              removes browser-only notes. Export a copy first.
            </p>
            <p>
              Sync is optional. Your sync server can read file names, notes, synced images and study
              progress. This device remembers the key for automatic sync until you disconnect. Keep
              it private.
            </p>
            <p>
              Sharing is optional. Public links show a copy of one note to anyone who has the link,
              including the text of any links inside it. Revoking a link stops future access. People
              may have saved copies. Shared workspaces store pages, collaborator names and live
              edits separately from your personal vault.
            </p>
            <p>
              AI runs only on request. Check the selected context before sending it to a provider.
              The Wallhaven tab sends search terms through a server and loads thumbnails from
              Wallhaven. Personal uploads stay here unless you enable sync.
            </p>
            <p>
              The optional LaTeX download fetches the engine and included packages from Siglum.
              Compiling a PDF happens on this device. Mininote sends no source text or file names to
              Siglum.
            </p>
            <p>
              The early access form saves your email and sign-up date for an invitation. Payments
              are off.
            </p>
            <p>
              The web host receives normal connection details such as IP addresses and the requested
              page. Mininote includes no third-party analytics or ad trackers.
            </p>
          </div>
        </Dialog>
      )}
    </div>
  )
}
