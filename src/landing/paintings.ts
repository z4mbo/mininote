import { starters } from '../core/starters.ts'

// Only the website requests these sizes. The editor keeps the full paintings.
export const siteImages = [
  { path: '/site/moonrise.webp', from: '/dusk.webp', width: 1240 },
  { path: '/site/lake.webp', from: '/hero.webp', width: 1080 },
  { path: '/site/spring.webp', from: '/kyoto.webp', width: 840 },
  { path: '/site/spring-wide.webp', from: '/kyoto.webp', width: 1584 },
  ...starters.map(({ art }) => ({
    path: '/site/' + art + '.webp',
    from: '/art/' + art + '.webp',
    width: 840,
  })),
]

export const tourArt = {
  src: '/site/spring-wide.webp',
  srcSet: '/site/spring.webp 840w, /site/spring-wide.webp 1584w',
  sizes: '(max-width: 720px) calc(100vw - 32px), (max-width: 1250px) 84vw, 1060px',
  fetchPriority: 'low',
  decoding: 'async',
  width: 1584,
  height: 528,
} as const
