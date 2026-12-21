import { openDB, type DBSchema } from 'idb'
import type { Note, Vault, Version } from './model'

interface Database extends DBSchema {
  vaults: { key: string; value: Vault }
  notes: { key: [string, string]; value: Note }
  versions: { key: string; value: Version; indexes: { note: string } }
  settings: { key: string; value: unknown }
}

const db = openDB<Database>('mininote', 1, {
  upgrade(database) {
    database.createObjectStore('vaults', { keyPath: 'id' })
    database.createObjectStore('notes')
    database.createObjectStore('versions', { keyPath: 'id' }).createIndex('note', 'note')
    database.createObjectStore('settings')
  },
})

function keys(id: string) {
  return IDBKeyRange.bound([id, ''], [id, '\uffff'])
}
export type Shelf = { vault: Vault; notes: Note[]; generation: number }
const versionKey = (id: string) => 'revision:' + id
export const storage = {
  async vaults() {
    return (await db).getAll('vaults')
  },
  // A second tab opening during first launch must see the same notebook.
  async initialize(vault: Vault, notes: Note[], first = false, extras?: Map<string, unknown>) {
    const tx = (await db).transaction(['vaults', 'notes', 'settings'], 'readwrite')
    const vaults = tx.objectStore('vaults')
    const existing = first ? (await vaults.getAll(undefined, 1))[0] : await vaults.get(vault.id)
    if (!existing) {
      await Promise.all([
        tx.done,
        vaults.add(vault),
        ...notes.map((note) => tx.objectStore('notes').add(note, [vault.id, note.id])),
        ...Array.from(extras ?? [], ([key, value]) => tx.objectStore('settings').put(value, key)),
      ])
    } else await tx.done
    return existing ?? vault
  },
  async shelf(id: string, known?: number): Promise<Shelf | undefined> {
    const tx = (await db).transaction(['vaults', 'notes', 'settings'], 'readonly')
    const generation = Number((await tx.objectStore('settings').get(versionKey(id))) ?? 0)
    if (generation === known) return
    const [vault, notes] = await Promise.all([
      tx.objectStore('vaults').get(id),
      tx.objectStore('notes').getAll(keys(id)),
    ])
    if (!vault) throw Error('This vault no longer exists.')
    await tx.done
    return { vault, notes, generation }
  },
  // Check and write in *one* IndexedDB transaction. Broadcast messages can
  // be delayed when a tab is asleep, so they are not the source of truth.
  async commit(expected: number, vault: Vault, changed: Note[], deleted: string[]) {
    const id = vault.id
    const tx = (await db).transaction(['vaults', 'notes', 'settings', 'versions'], 'readwrite')
    const settings = tx.objectStore('settings')
    const generation = Number((await settings.get(versionKey(id))) ?? 0)
    if (generation !== expected) {
      await tx.done
      return false
    }
    const notes = tx.objectStore('notes')
    const versions = tx.objectStore('versions')
    await Promise.all([
      tx.done,
      ...changed.map((n) => notes.put(n, [id, n.id])),
      ...deleted.map((key) => notes.delete([id, key])),
      ...deleted.map(async (key) => {
        const old = await versions.index('note').getAllKeys(key)
        await Promise.all(old.map((version) => versions.delete(version)))
      }),
      tx.objectStore('vaults').put(vault),
      settings.put(generation + 1, versionKey(id)),
    ])
    return true
  },
  // WebKit can reject Blob values in a private IndexedDB store. Persist the
  // underlying buffer and keep reading older vaults with Blob records.
  async image(key: string, type = 'image/webp') {
    const value = await storage.get<ArrayBuffer | Blob>(key)
    return value instanceof ArrayBuffer ? new Blob([value], { type }) : value
  },
  async get<T>(name: string) {
    return (await (await db).get('settings', name)) as T | undefined
  },
  async set(name: string, value: unknown) {
    await (await db).put('settings', value, name)
  },
  async remove(key: string) {
    await (await db).delete('settings', key)
  },
  async history(id: string) {
    return (await (await db).getAllFromIndex('versions', 'note', id)).sort(
      (a, b) => b.time - a.time,
    )
  },
  async checkpoint(n: Note, force = false) {
    if (!n.text) return
    const tx = (await db).transaction('versions', 'readwrite')
    const all = (await tx.store.index('note').getAll(n.id)).sort((a, b) => b.time - a.time)
    const time = Date.now()
    if (all[0]?.text !== n.text && (force || !all.length || time - all[0].time > 300000)) {
      await Promise.all([
        tx.done,
        tx.store.put({ id: crypto.randomUUID(), note: n.id, text: n.text, time, path: n.path }),
        ...all.slice(19).map((old) => tx.store.delete(old.id)),
      ])
    } else await tx.done
  },
}
