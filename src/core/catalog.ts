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
  if (original.some((a) => a.id === id)) return '/' + (id === 'ink' ? 'hero' : id) + '.webp'
  if (prints.some((a) => a.id === id)) return '/art/' + id + (thumb ? '-small' : '') + '.webp'
}
