import { lazy, Suspense, useState, type CSSProperties, type ReactNode } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CookingPot,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { MarkGithubIcon } from '@primer/octicons-react'
import { starters, type Starter } from '../core/starters'
import { coverUrl, prints } from '../core/catalog'
import { Brand } from '../ui'
import { Crane } from './Crane'
import { guides } from './guides'

import { pasta } from './pasta'
const Cooking = lazy(() => import('../cook/Cooking'))

export const repo = 'https://github.com/z4mbo/mininote'
const chapters = [
  'Follow an idea',
  'Learn by heart',
  'In the kitchen',
  'In the margins',
  'Dear diary',
  'Plan the day',
]
const serial = (i: number) => String(i + 1).padStart(2, '0')
const url = (item: Starter) => '/uses/' + item.slug
const launch = (item: Starter) => '/app?new=1&template=' + item.slug
export function Star() {
  return (
    <a
      className="github-star"
      href={repo}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Star on GitHub · Mininote"
    >
      <MarkGithubIcon size={17} />
      <span>Star on GitHub</span>
    </a>
  )
}

function Cover({ item, i, open = false }: { item: Starter; i: number; open?: boolean }) {
  return (
    <span aria-hidden="true" className="volume" style={{ '--cloth': item.tone } as CSSProperties}>
      <span className="binding">
        <span>{serial(i)}</span>
        <strong>{item.name}</strong>
        <i />
      </span>
      <span className="jacket">
        <img
          src={coverUrl(item.art, true)}
          srcSet={
            open ? coverUrl(item.art, true) + ' 400w, /site/' + item.art + '.webp 840w' : undefined
          }
          sizes="(max-width: 600px) 300px, 560px"
          loading="lazy"
          fetchPriority="low"
          alt=""
          decoding="async"
          draggable={false}
        />
        <span className="bookplate">
          <b>{item.name}</b>
          <small>mininote</small>
        </span>
      </span>
    </span>
  )
}

function StepLink({ children, href }: { children: ReactNode; href: string }) {
  return (
    <a className="page-link" href={href}>
      {children}
      <ArrowRight size={16} />
    </a>
  )
}

export function Library() {
  const [active, pick] = useState(0)
  const current = starters[active]
  function cycle(step: number) {
    pick((active + step + starters.length) % starters.length)
  }
  return (
    <section className="section library reveal" id="templates">
      <h2>
        For the things worth <em>keeping.</em>
      </h2>
      <div className="library-spread">
        <div
          className="shelf"
          role="group"
          aria-label="Explore templates"
          onKeyDown={(e) => {
            const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
            if (!delta) return
            e.preventDefault()
            const i = (active + delta + starters.length) % starters.length
            pick(i)
            e.currentTarget.querySelectorAll('button')[i].focus()
          }}
        >
          {starters.map((item, i) => (
            <button
              type="button"
              className="book"
              key={item.slug}
              aria-label={item.name}
              aria-pressed={i === active}
              onClick={() => pick(i)}
            >
              <Cover item={item} i={i} open={i === active} />
            </button>
          ))}
        </div>
        <div className="leaf">
          <div className="turner">
            <span>
              {serial(active)} <i /> {serial(starters.length - 1)}
            </span>
            <button aria-label="Previous template" onClick={() => cycle(-1)}>
              <ChevronLeft size={17} />
            </button>
            <button aria-label="Next template" onClick={() => cycle(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
          <div className="leaf-copy" key={current.slug} aria-live="polite">
            <h3>{chapters[active]}</h3>
            <p>{current.hint}</p>
            <div className="leaf-actions">
              <StepLink href={launch(current)}>Use template</StepLink>
              <a href={url(current)}>
                Read guide <ArrowUpRight size={15} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export function GuideNav({ active }: { active?: Starter }) {
  return (
    <nav className="guide-nav" aria-label="Mininote guides">
      {starters.map((item) => (
        <a key={item.slug} href={url(item)} aria-current={active === item ? 'page' : undefined}>
          {item.name}
        </a>
      ))}
    </nav>
  )
}

function ExamplePage({ item }: { item: Starter }) {
  const guide = guides[item.slug]
  const artist = prints.find((p) => p.id === item.art)!
  const [cooking, open] = useState(false)
  return (
    <figure className="sample-page">
      <div className="sample-cover">
        <img
          src={'/site/' + item.art + '.webp'}
          alt={artist.label + ' by ' + artist.artist}
          fetchPriority="high"
        />
      </div>
      <div className="sample-content">
        <h2>{guide.example}</h2>
        {guide.sample.map((line, i) => {
          if (line.startsWith('## ')) return <h3 key={i}>{line.slice(3)}</h3>
          const body = line.replace(/^- /, '').split(/\{\{(.+?)\}\}/g)
          return (
            <p key={i} className={line.startsWith('- ') ? 'sample-todo' : ''}>
              {body.map((text, k) => (k % 2 ? <span key={k}>{text}</span> : text))}
            </p>
          )
        })}
        {item.slug === 'recipe-book' && (
          <button className="try-cooking" onClick={() => open(true)}>
            <CookingPot size={17} />
            Try cooking mode
            <ArrowRight size={15} />
          </button>
        )}
        {cooking && (
          <Suspense fallback={<span role="status">Opening…</span>}>
            <Cooking name={guide.example} cover={item.art} text={pasta} close={() => open(false)} />
          </Suspense>
        )}
      </div>
      <figcaption>
        <a href={artist.source} target="_blank" rel="noreferrer">
          {artist.label} · {artist.artist}
          <ArrowUpRight size={12} />
        </a>
      </figcaption>
    </figure>
  )
}

export function Guide({ item }: { item: Starter }) {
  const guide = guides[item.slug]
  const index = starters.indexOf(item)
  const next = starters[(index + 1) % starters.length]
  return (
    <div className="landing handbook">
      <header className="land-head">
        <a href="/" aria-label="Mininote home">
          <Brand />
        </a>
        <div>
          <Star />
          <a className="open-app" href="/app">
            Open app <ArrowUpRight size={15} />
          </a>
        </div>
      </header>
      <main className="reading">
        <div className="guide-intro">
          <div className="guide-words">
            <a className="go-back" href="/#templates">
              <ArrowLeft size={14} />
              All templates
            </a>
            <h1>
              {guide.opening} <em>{guide.emphasis}</em>
            </h1>
            <p>{guide.intro}</p>
            <div className="guide-actions">
              <a className="button primary" href={launch(item)}>
                Use template <ArrowRight size={16} />
              </a>
              <a href={'/templates/' + item.slug + '.md'} download>
                <ArrowDownToLine size={16} />
                Markdown
              </a>
            </div>
          </div>
          <ExamplePage item={item} />
        </div>
        <article className="guide-body">
          <aside>
            <div className="chapter">
              <Cover item={item} i={index} open />
              <span>{item.label}</span>
              <StepLink href={launch(item)}>Open in Mininote</StepLink>
            </div>
          </aside>
          <div className="paragraphs">
            {guide.steps.map(([heading, text], i) => (
              <section key={heading}>
                <span>{serial(i)}</span>
                <h2>{heading}</h2>
                <p>{text}</p>
              </section>
            ))}
            <section className="extra">
              <h2>{guide.extra[0]}</h2>
              <p>{guide.extra[1]}</p>
            </section>
            <StepLink href={launch(item)}>Try the {item.label.toLowerCase()} template</StepLink>
          </div>
        </article>
        <a className="next-guide" href={url(next)}>
          <span>Next guide</span>
          <strong>
            {next.name}
            <ArrowRight strokeWidth={1.25} size={29} />
          </strong>
        </a>
        <GuideNav active={item} />
      </main>
      <footer className="land-foot">
        <a href="/">
          <Brand />
        </a>
        <nav aria-label="Footer">
          <a href={repo} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight size={14} />
          </a>
          <a href="/#pricing">Pricing</a>
          <a href="/#faq">FAQ</a>
          <a href="/app">
            Open app <ArrowUpRight size={14} />
          </a>
        </nav>
      </footer>
    </div>
  )
}

export function OpenSource() {
  return (
    <section className="section open-source reveal" id="source">
      <div className="source-words">
        <h2>
          Open by <em>design.</em>
        </h2>
        <p>
          Mininote is free and open source under the MIT license. Read the code, build the desktop
          app or run your own sync server.
        </p>
        <div className="open-links">
          <Star />
          <a href={repo + '/tree/main/server'} target="_blank" rel="noreferrer">
            Self-hosting guide <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
      <Crane />
    </section>
  )
}
