import { lazy, Suspense, useEffect, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Cloud,
  Download,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Heading2,
  Link2,
  ListTodo,
  Menu,
  Minus,
  Monitor,
  Plus,
  Quote,
  Server,
  Type,
  X,
} from 'lucide-react'
import { Star, Library, OpenSource, GuideNav } from './Library'
import { Atmosphere } from './Atmosphere'
import { tourArt } from './paintings'
import { Waitlist } from '../Waitlist'
import { Brand, Dialog, IconButton } from '../ui'
import { platform, releases, type Release } from './releases'
// Styles are bundled at the page entry for the browser.

const Example = lazy(() => import('./Example'))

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
    'Yes. In the web app, use Share to publish a read-only snapshot. Anyone with the link can read it until you revoke it. Updates are manual. For live editing, invite people into a separate shared workspace using a passkey. Your personal vault stays separate.',
  ],
  [
    'Do I need AI to use Mininote?',
    'No. Notes, links, search and the graph work without a model. You can also find keywords or make fill-in-the-blank quizzes locally. For AI tasks, choose the text and provider first. API usage is billed separately by your provider.',
  ],
  [
    'Can I write offline?',
    'Yes. Desktop works offline, and the web editor can work offline after it has loaded. Changes stay on your device until you connect a sync service.',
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

function Features() {
  const [active, setActive] = useState(0)
  const items = [
    [
      'Build with blocks',
      'Type / to add a heading, checklist, quote or table. Drag a block into place, or switch to Markdown and write directly.',
    ],
    [
      'Explore your graph',
      'Type [[ to link a note. Follow backlinks, trace connections in Graph or ask AI to turn key ideas into linked drafts. Review each word before you save.',
    ],
    [
      'Keep the files',
      'Choose a folder on your computer. Each note is a plain .md file you can open, move or back up with tools you already use.',
    ],
  ]
  return (
    <section id="features" className="section features reveal">
      <div>
        <h2>
          Make room for <em>ideas.</em>
        </h2>
        <div className="feature-rows">
          {items.map(([name, detail], i) => (
            <button key={name} onClick={() => setActive(i)} aria-expanded={i === active}>
              <span className="feature-name">
                <span>{name}</span>
                {i === active ? <Minus size={17} /> : <Plus size={17} />}
              </span>
              <span className="feature-detail">
                <span>{detail}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className={'feature-art art-' + active} aria-hidden="true">
        <picture>
          <source
            media="(max-width: 760px)"
            srcSet={['/site/lake.webp', '/site/moonrise.webp', '/site/spring.webp'][active]}
          />
          <img
            alt=""
            className="feature-background"
            loading="lazy"
            decoding="async"
            fetchPriority="low"
            src={['/hero.webp', '/site/moonrise.webp', '/site/spring-wide.webp'][active]}
          />
        </picture>
        <div className="feature-mini" key={active}>
          {active === 0 ? (
            <>
              <div className="mini-title">Sunday plans</div>
              <div className="mini-input">
                /<i />
              </div>
              <div className="mini-commands">
                <div>
                  <Type />
                  Text
                </div>
                <div>
                  <Heading2 />
                  Heading 2
                </div>
                <div className="chosen">
                  <ListTodo />
                  To-do list <Check />
                </div>
                <div>
                  <Quote />
                  Quote
                </div>
              </div>
            </>
          ) : active === 1 ? (
            <>
              <div className="mini-title">In the mountains</div>
              <p>
                Clear skies in the morning. A few new places for the <span>[[Travel journal]]</span>
                .
              </p>
              <div className="mini-link">
                <Link2 />
                Travel journal <ArrowUpRight />
              </div>
            </>
          ) : (
            <>
              <div className="mini-files">
                <div>
                  <FolderOpen />
                  Personal
                </div>
                <div>
                  <Folder />
                  Journal
                </div>
                <div>
                  <FolderOpen />
                  Travel
                </div>
                <div>
                  <FileText />
                  Kyoto in spring.md
                </div>
                <div>
                  <FileText />
                  Packing list.md
                </div>
                <div>
                  <FileText />
                  Ideas.md
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

function Pricing({ join }: { join: () => void }) {
  return (
    <section id="pricing" className="section pricing reveal">
      <h2>
        Choose where your notes <em>live.</em>
      </h2>
      <div className="plans">
        <div>
          <HardDrive />
          <h3>On your device</h3>
          <strong>Free</strong>
          <p>Full editor, local folders and Markdown export. No account needed.</p>
          <a href="/app">
            Start writing <ArrowRight />
          </a>
        </div>
        <div>
          <Server />
          <h3>On your server</h3>
          <strong>Free</strong>
          <p>Sync through a server you control. You provide the storage and hosting.</p>
          <a href="/app?panel=sync">
            Connect a server <ArrowRight />
          </a>
        </div>
        <div>
          <Cloud />
          <h3>Mininote Cloud</h3>
          <strong>Early access</strong>
          <p>The same vault on every device. We run the sync server for you.</p>
          <button className="early" onClick={join}>
            Join the list <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  )
}

function Downloads({ close, release }: { close: () => void; release?: Release }) {
  const builds = [...(release?.builds ?? [])].sort(
    (a, b) => Number(b.os === platform) - Number(a.os === platform),
  )
  return (
    <Dialog title="Download Mininote" close={close} className="downloads">
      <p className="explain">
        {builds.length
          ? 'Desktop preview ' +
            release?.version +
            ' · Unsigned builds. Check the file hash before installing.'
          : 'Desktop packages for Windows, macOS and Linux are being prepared. You can start writing in your browser now.'}
      </p>
      {builds.map((b) => (
        <div key={b.file} className="download-row">
          <a
            href={
              'https://github.com/z4mbo/mininote/releases/download/v' +
              release?.version +
              '/' +
              b.file
            }
            download
          >
            <Monitor size={20} />
            <span>
              <strong>{b.name}</strong>
              <small>
                {b.detail} · {(b.size / 1048576).toFixed(1)} MB
              </small>
            </span>
            <Download size={17} />
          </a>
          <details>
            <summary>SHA-256</summary>
            <code>{b.sha256}</code>
          </details>
        </div>
      ))}
      <a className="button primary" href="/app">
        Open web app <ArrowUpRight />
      </a>
    </Dialog>
  )
}

function TourPoster() {
  return (
    <div className="demo-border" aria-hidden="true">
      <div className="demo-load tour-poster">
        <img {...tourArt} alt="" />
        <span>Kyoto in spring</span>
        <p>
          The city is quietest just before sunrise. Start along the canal, when the only sound is
          water moving beneath the bridges.
        </p>
      </div>
    </div>
  )
}

export default function Landing() {
  const [modal, setModal] = useState<'download' | 'privacy' | 'menu' | 'waitlist' | null>(null)
  const [tour, prepare] = useState(false)
  const [release, setRelease] = useState<Release>()
  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (params.has('waitlist')) setModal('waitlist')
    if (params.has('download')) setModal('download')
    prepare(true)
    void releases().then(setRelease)
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting) {
            entry.target.classList.add('visible')
            observer.unobserve(entry.target)
          }
      },
      { rootMargin: '0px 0px -30px 0px' },
    )
    document.querySelector('.landing')?.classList.add('enhanced')
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el))
    if (location.hash)
      requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView())
    return () => observer.disconnect()
  }, [])
  const download = () => setModal('download')
  const close = () => setModal(null)
  const links = (
    <>
      <a href="#features" onClick={close}>
        Features
      </a>
      <a href="#templates" onClick={close}>
        Templates
      </a>
      <button onClick={download}>Download</button>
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
        <div className="intro" id="top">
          <Atmosphere />
          <header className="land-head">
            <a href="#top" aria-label="Mininote home">
              <Brand />
            </a>
            <nav aria-label="Website">{links}</nav>
            <div>
              <Star />
              <a href="/app" className="open-app">
                Open app <ArrowUpRight size={15} />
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
            <h1>
              A quiet place to <em>think.</em>
            </h1>
            <p>
              A second brain in plain Markdown.
              <br />
              Link your notes, study with AI and keep your files.
            </p>
            <div className="hero-buttons">
              <a className="button primary" href="/app">
                Start writing <ArrowRight />
              </a>
              <button className="button download" onClick={download}>
                <ArrowDownToLine /> Download <ChevronDown size={14} />
              </button>
            </div>
          </div>
          <div className="demo-wrap" id="tour">
            {tour ? (
              <Suspense fallback={<TourPoster />}>
                <Example />
              </Suspense>
            ) : (
              <TourPoster />
            )}
          </div>
        </div>
        <Library />
        <Features />
        <OpenSource />
        <Pricing join={() => setModal('waitlist')} />
        <section className="section faq reveal" id="faq">
          <h2>
            A few <em>questions.</em>
          </h2>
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
            <Brand />
            <h2>
              Start with a <em>blank page.</em>
            </h2>
            <a href="/app?new=1" className="button primary">
              Start writing <ArrowRight />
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
          <a href="/app">
            Open app <ArrowUpRight size={13} />
          </a>
        </nav>
      </footer>
      {modal === 'waitlist' && (
        <Waitlist
          close={close}
          interest={new URLSearchParams(location.search).get('waitlist') === 'ai' ? 'ai' : 'sync'}
        />
      )}
      {modal === 'download' && <Downloads close={close} release={release} />}
      {modal === 'menu' && (
        <div className="nav-overlay">
          <div>
            <Brand />
            <IconButton icon={X} label="Close navigation" onClick={close} />
          </div>
          <nav>{links}</nav>
          <a href="/app" className="button primary">
            Open app <ArrowRight />
          </a>
        </div>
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
