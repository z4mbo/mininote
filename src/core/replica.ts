import { sameDaily } from './days'
import { mergeReviews, sameReviews } from '../study/reviews'
import type { Shelf } from './db'
import type { Note, Snapshot, Vault } from './model'
import { availablePath, dirname, extension, keyForPath, title } from './paths'

function same(a?: Note, b?: Note) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.id === b.id &&
      a.text === b.text &&
      a.path === b.path &&
      !!a.trashed === !!b.trashed &&
      !!a.favorite === !!b.favorite &&
      sameReviews(a.reviews, b.reviews) &&
      a.cover === b.cover &&
      a.coverY === b.coverY &&
      a.disk?.path === b.disk?.path &&
      a.disk?.text === b.disk?.text)
  )
}

function settings(base: Vault, local: Vault, saved: Vault): Vault {
  if (base === local) return saved
  const prefs: Partial<Vault> = {}
  for (const key of ['selected', 'defaultFolder', 'updateLinks'] as const) {
    if (local[key] !== base[key] && local[key] !== saved[key])
      Object.assign(prefs, { [key]: local[key] })
  }
  if (!sameDaily(local.daily, base.daily) && !sameDaily(local.daily, saved.daily))
    prefs.daily = local.daily
  // An unrelated focus or selection change can never reconnect a device
  // after a disconnect in another window.
  if (local.connection?.id !== base.connection?.id && saved.connection?.id === base.connection?.id)
    prefs.connection = local.connection
  const added = local.folders.filter((p) => !base.folders.includes(p) && !saved.folders.includes(p))
  if (added.length) prefs.folders = [...saved.folders, ...added]
  if (local.assets !== base.assets) {
    const assets = new Set(saved.assets)
    for (const path of local.assets ?? []) assets.add(path)
    if (assets.size !== (saved.assets?.length ?? 0)) prefs.assets = [...assets]
  }
  return Object.keys(prefs).length ? { ...saved, ...prefs } : saved
}

function changedBody(a: Note, b: Note) {
  return a.text !== b.text || a.path !== b.path
}

// Rebase one window on the committed IndexedDB version. Files are immutable.
// A tab with no unsaved changes can adopt the new snapshot without writing it
// back. Separate edits to metadata and text combine without a conflict copy.
export function rebase(base: Shelf, local: Snapshot, latest: Shelf) {
  const prior = new Map(base.notes.map((n) => [n.id, n]))
  const working = new Map(local.notes.map((n) => [n.id, n]))
  const saved = new Map(
    latest.notes.map((n) => [n.id, same(n, working.get(n.id)) ? working.get(n.id)! : n]),
  )
  const accepted: Shelf = { ...latest, notes: [...saved.values()] }
  const paths = new Set(
    [...local.notes, ...latest.notes].filter((n) => !n.trashed).map((n) => keyForPath(n.path)),
  )
  const resolved = new Map<string, Note>()
  const recoveries: Note[] = []
  let conflicts = 0
  let active = local.active
  const previous = active ? working.get(active) : undefined
  function recover(n: Note, duplicate: boolean) {
    const path = availablePath(
      dirname(n.path),
      title(n.path).slice(0, 120) + ' (local copy)',
      paths,
      extension(n.path),
    )
    const id = duplicate ? crypto.randomUUID() : n.id
    recoveries.push({ ...n, id, path, disk: duplicate ? undefined : n.disk })
    paths.add(keyForPath(path))
    if (n.id === active) active = id
    conflicts++
  }
  for (const id of new Set([...working.keys(), ...saved.keys()])) {
    const before = prior.get(id),
      here = working.get(id),
      there = saved.get(id)
    let result: Note | undefined
    if (same(here, there) || same(here, before)) result = there
    else if (same(there, before)) result = here
    else if (!there || !here) {
      // A restore or edit concurrent with permanent deletion wins over a
      // purge of an older trash entry. A deleted, unchanged entry stays gone.
      const remaining = there ?? here
      if (remaining && !remaining.trashed) result = remaining
    } else if (here.trashed || there.trashed) {
      const live = here.trashed ? there : here
      if (!live.trashed && before && (changedBody(live, before) || before.trashed))
        result = { ...live, disk: there.disk }
      else result = here.trashed ? here : there
    } else if (
      !before ||
      (here.text !== there.text && here.text !== before.text && there.text !== before.text) ||
      (here.path !== there.path && here.path !== before.path && there.path !== before.path)
    ) {
      result = there
      recover(here, true)
    } else {
      const changedArt = here.cover !== before.cover || here.coverY !== before.coverY
      const diskChanged =
        here.disk?.path !== before.disk?.path || here.disk?.text !== before.disk?.text
      const candidate: Note = {
        ...there,
        path: here.path === before.path ? there.path : here.path,
        text: here.text === before.text ? there.text : here.text,
        reviews: mergeReviews(here.reviews, there.reviews),
        favorite: !!here.favorite === !!before.favorite ? there.favorite : here.favorite,
        cover: changedArt ? here.cover : there.cover,
        coverY: changedArt ? here.coverY : there.coverY,
        disk: diskChanged ? here.disk : there.disk,
        modified: Math.max(here.modified, there.modified),
      }
      result = same(candidate, there) ? there : same(candidate, here) ? here : candidate
    }
    if (result) resolved.set(result.id, result)
  }
  // Different IDs can claim the same filename when two windows create or
  // move notes simultaneously. Keep the saved spelling and both bodies.
  const occupied = new Map<string, Note>()
  for (const n of resolved.values()) {
    if (n.trashed) continue
    const key = keyForPath(n.path)
    const other = occupied.get(key)
    if (!other) {
      occupied.set(key, n)
      continue
    }
    const keep = saved.get(n.id)?.path === n.path ? n : other
    const displaced = n === keep ? other : n
    resolved.delete(displaced.id)
    recover(displaced, false)
    occupied.set(key, keep)
  }
  const combined = [...recoveries, ...resolved.values()]
  const notes =
    local.notes.length === combined.length && local.notes.every((n, i) => combined[i] === n)
      ? local.notes
      : combined
  if (!notes.some((n) => n.id === active && !n.trashed))
    active = notes.find((n) => !n.trashed)?.id ?? null
  const current = notes.find((n) => n.id === active)
  let vault = settings(base.vault, local.vault, latest.vault)
  if (active !== local.active) vault = { ...vault, selected: active ?? undefined }
  return {
    accepted,
    conflicts,
    update: {
      vault,
      notes,
      active,
      vaults: local.vaults.map((v) => (v.id === vault.id ? vault : v)),
      rev: local.rev + Number(current?.text !== previous?.text || active !== local.active),
      ...(conflicts
        ? { warning: 'Another tab edited this note. Your version is saved as a local copy.' }
        : {}),
    },
  }
}

export function delta(base: Shelf, snapshot: Snapshot) {
  const before = new Map(base.notes.map((n) => [n.id, n]))
  const changed: Note[] = []
  for (const note of snapshot.notes) {
    if (before.get(note.id) !== note) changed.push(note)
    before.delete(note.id)
  }
  const deleted = [...before.keys()]
  return changed.length || deleted.length || snapshot.vault !== base.vault
    ? { changed, deleted }
    : null
}
