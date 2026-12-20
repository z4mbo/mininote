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
export const storage = {
  async vaults() {
    return (await db).getAll('vaults')
  },
  async vault(vault: Vault) {
    await (await db).put('vaults', vault)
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
  async entries(id: string) {
    return (await db).getAll('notes', keys(id))
  },
  async save(id: string, notes: Note[]) {
    if (!notes.length) return
    const tx = (await db).transaction('notes', 'readwrite')
    for (const n of notes) void tx.store.put(n, [id, n.id])
    await tx.done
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
      void tx.store.put({ id: crypto.randomUUID(), note: n.id, text: n.text, time, path: n.path })
      for (const old of all.slice(19)) void tx.store.delete(old.id)
    }
    await tx.done
  },
  async forgetNote(vault: string, note: string) {
    const tx = (await db).transaction(['notes', 'versions'], 'readwrite')
    void tx.objectStore('notes').delete([vault, note])
    const versions = tx.objectStore('versions')
    for (const key of await versions.index('note').getAllKeys(note)) void versions.delete(key)
    await tx.done
  },
}
