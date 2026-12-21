import { lazy, Suspense, useEffect, useState } from 'react'
import { asRecipe } from '../cook/recipe'
import { ConvexProvider, ConvexReactClient, useQuery } from 'convex/react'
import { EditorContent, useEditor } from '@tiptap/react'
import { CookingPot, ArrowUpRight, Download } from 'lucide-react'
import { api } from '../../convex/_generated/api'
import { editorExtensions, sourceRecommended } from '../editor/extensions'
import { PageArt } from './PageArt'
import { collection } from '../core/catalog'
import { cleanTitle } from '../core/paths'
import { save } from '../core/transfer'
import { Brand, external } from '../ui'
import { Absent, endpoint, Loader, ShareBoundary, usePageTheme } from './session'
import '../editor/editor.css'
import '../workspace/workspace.css'
import '../workspace/writing.css'
import '../workspace/covers.css'

const Cooking = lazy(() => import('../cook/Cooking'))
export default function Reader() {
  usePageTheme()
  const [client] = useState(() => (endpoint ? new ConvexReactClient(endpoint) : null))
  useEffect(
    () => () => {
      void client?.close()
    },
    [client],
  )
  if (!client) return <Absent title="Publishing is unavailable here." />
  return (
    <ShareBoundary>
      <ConvexProvider client={client}>
        <Published />
      </ConvexProvider>
    </ShareBoundary>
  )
}
function Published() {
  const [cooking, open] = useState(false)
  const slug = location.pathname.split('/')[2]
  const snapshot = useQuery(api.publications.read, { slug: slug ?? '' })
  useEffect(() => {
    document.title = snapshot ? snapshot.title + ' · Mininote' : 'Shared note · Mininote'
  }, [snapshot])
  if (snapshot === undefined)
    return (
      <main className="boot">
        <Loader label="Opening page…" />
      </main>
    )
  if (!snapshot)
    return (
      <Absent title="This page isn’t available.">
        <p>Check the link. The author may have made this page private.</p>
      </Absent>
    )
  const { title, markdown, format, updated, coverY } = snapshot
  const cover = collection.find((c) => c.id === snapshot.cover)?.id
  const raw = format === 'tex' || sourceRecommended(markdown)
  return (
    <main className="workspace public-page">
      <div className="document-scroll">
        {cover && <PageArt id={cover} y={coverY} />}
        <article className={'paper ' + (cover ? 'has-cover' : '')}>
          <h1 className="note-title">{title}</h1>
          {format === 'md' && asRecipe(markdown) && (
            <button
              type="button"
              className="button quiet published-cook"
              onClick={() => open(true)}
            >
              <CookingPot />
              Cook this recipe
            </button>
          )}
          {cooking && (
            <Suspense fallback={null}>
              <Cooking
                name={title}
                text={markdown}
                cover={cover}
                coverY={coverY}
                close={() => open(false)}
              />
            </Suspense>
          )}
          {raw ? (
            <pre className="shared-source">{markdown}</pre>
          ) : (
            <Body key={updated} text={markdown} />
          )}
          <footer className="reader-foot">
            <div>
              <a href="/">
                <Brand />
              </a>
              <span>
                Published{' '}
                {new Date(updated).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </div>
            <button
              className="button quiet"
              onClick={() =>
                void save(
                  cleanTitle(title) + '.' + format,
                  new TextEncoder().encode(markdown),
                  format === 'md' ? 'text/markdown' : 'application/x-tex',
                )
              }
            >
              <Download /> {format === 'tex' ? 'LaTeX' : 'Markdown'}
            </button>
            <a href="/app" className="button">
              Open Mininote <ArrowUpRight />
            </a>
          </footer>
        </article>
      </div>
    </main>
  )
}
function Body({ text }: { text: string }) {
  const editor = useEditor({
    editable: false,
    content: text,
    contentType: 'markdown',
    extensions: editorExtensions().filter((e) => e.name !== 'placeholder'),
    editorProps: {
      attributes: { class: 'prose', role: 'document', 'aria-label': 'Published note' },
      handleClick: (_, __, event) => {
        const anchor = (event.target as HTMLElement).closest('a')
        if (!anchor) return false
        event.preventDefault()
        if (/^(https?:|mailto:)/i.test(anchor.getAttribute('href') ?? ''))
          void external(anchor.href)
        return true
      },
    },
    onCreate: ({ editor }) => {
      editor.view.dom.querySelectorAll('input').forEach((el) => {
        el.disabled = true
      })
    },
  })
  return (
    <div className="blocks">
      <EditorContent editor={editor} />
    </div>
  )
}
