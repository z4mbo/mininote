import Landing from './Landing'
import { Guide } from './Library'
import { starterFor, starters } from '../core/starters'
import { guides } from './guides'

export const pages = [
  {
    path: '/',
    title: 'Mininote — A local-first Markdown editor',
    description:
      'Write and connect notes in plain Markdown that stays on your device. Open source, with no account needed. For the web, Windows, macOS and Linux.',
  },
  ...starters.map((item) => ({
    path: '/uses/' + item.slug,
    title: guides[item.slug].title + ' · Mininote',
    description: guides[item.slug].description,
  })),
]
export { starters }

export default function Site({ path = location.pathname }: { path?: string }) {
  const item = starterFor(path.match(/^\/uses\/([a-z-]+)\/?$/)?.[1])
  return item ? <Guide item={item} /> : <Landing />
}
