import { Component, lazy, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { Mark } from './ui'
import { desktop } from './core/disk'
import './base.css'

const Landing = lazy(() => import('./landing/Landing'))
const Reader = lazy(() => import('./share/Reader'))
const Shared = lazy(() => import('./share/Shared'))
const App = lazy(() => import('./App'))

class Boundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="boot">
        <Mark size={50} />
        <h1>Couldn’t open Mininote</h1>
        <p>{this.state.error.message}</p>
        <button className="button primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    )
  }
}
const isApp = desktop || /^\/app(?:\/|$)/.test(location.pathname)
const published = !desktop && location.pathname.startsWith('/s/')
const sharing = !desktop && /^\/app\/(shared|join)(\/|$)/.test(location.pathname)
if (isApp || published) {
  const robots = document.createElement('meta')
  robots.name = 'robots'
  robots.content = 'noindex, nofollow, noarchive'
  document.head.append(robots)
}
createRoot(document.getElementById('root')!).render(
  <Boundary>
    <Suspense
      fallback={
        <div className="boot">
          <Mark size={46} />
        </div>
      }
    >
      {published ? <Reader /> : sharing ? <Shared /> : isApp ? <App /> : <Landing />}
    </Suspense>
  </Boundary>,
)
