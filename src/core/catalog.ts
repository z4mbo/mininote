import museum from './collection.json'
export interface Painting {
  id: string
  label: string
  artist?: string
  name?: string
  source?: string
  date?: string
}
export const prints: Painting[] = museum
export const original: Painting[] = [
  { id: 'kyoto', label: 'Spring in Kyoto' },
  { id: 'ink', label: 'Ink mountains' },
  { id: 'dusk', label: 'Moonrise' },
]
export const washes = [
  { id: 'aurora', label: 'Aurora' },
  { id: 'afterglow', label: 'Afterglow' },
  { id: 'dune', label: 'Dune' },
  { id: 'indigo', label: 'Indigo' },
  { id: 'orchard', label: 'Orchard' },
  { id: 'rose', label: 'Rose quartz' },
]
export const collection: Painting[] = [...original, ...washes, ...prints]
export function coverUrl(id: string, thumb = false) {
  const own = original.some((a) => a.id === id)
  if (!own && !prints.some((a) => a.id === id)) return
  if (thumb) return '/art/' + id + '-small.webp'
  return own ? '/' + (id === 'ink' ? 'hero' : id) + '.webp' : '/art/' + id + '.webp'
}
