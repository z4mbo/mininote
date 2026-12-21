import { checkWebp, checksum } from './bytes'
import { imageMime, picture, pictureLimit, managedPath } from './assets'
import type { Disk, FileRecord, Vault } from './model'
import {
  MAX_FILES,
  MAX_NOTE_BYTES,
  MAX_VAULT_BYTES,
  assertText,
  basename,
  dirname,
  join,
  validatePath,
  validPart,
} from './paths'

export const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
export const canPick = desktop || (typeof window !== 'undefined' && 'showDirectoryPicker' in window)
const conflict = 'This note changed outside Mininote. Refresh the folder to keep both versions.'

async function call<T>(command: string, payload: Record<string, unknown> = {}) {
  const { invoke } = await import('@tauri-apps/api/core')
  try {
    return await invoke<T>(command, payload)
  } catch (e) {
    throw new Error(String(e))
  }
}

export async function chooseFolder(defaultFolder = false): Promise<Vault | null> {
  const base = { folders: [], id: crypto.randomUUID() }
  if (desktop) {
    const chosen = await call<{ path: string; name: string; id: string } | null>('choose_vault', {
      defaultFolder,
    })
    return chosen
      ? { ...base, kind: 'desktop', name: chosen.name, nativePath: chosen.path, id: chosen.id }
      : null
  }
  if (!canPick)
    throw new Error('Use the desktop app or a browser with folder access, such as Chrome or Edge.')
  const handle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'mininote' })
  return { ...base, kind: 'folder', name: handle.name, handle }
}

export async function openDisk(vault: Vault, prompt = false): Promise<Disk | undefined> {
  if (vault.kind === 'browser') return
  if (vault.kind === 'desktop') {
    const id = vault.id
    return {
      scan: () => call('scan_vault', { id }),
      image: async (path) =>
        new Blob([await call<ArrayBuffer>('read_image', { id, path })], { type: imageMime(path) }),
      async writeImage(bytes) {
        const { invoke } = await import('@tauri-apps/api/core')
        return invoke<string>('store_image', bytes, { headers: { 'x-vault-id': id } })
      },
      write: (path, text, expected) => call('write_note', { id, path, text, expected }),
      trash: (path, expected) => call('trash_note', { id, path, expected }),
      mkdir: (path) => call('make_directory', { id, path }),
    }
  }
  const root = vault.handle
  if (!root) throw new Error('Choose your vault folder again.')
  const permission = await (prompt
    ? root.requestPermission({ mode: 'readwrite' })
    : root.queryPermission({ mode: 'readwrite' }))
  if (permission !== 'granted') return
  return browserDisk(root)
}

async function readFile(file: File) {
  if (file.size > MAX_NOTE_BYTES) throw new Error('The file is larger than 2 MB.')
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
    await file.arrayBuffer(),
  )
  assertText(text)
  return text
}

export function browserDisk(root: FileSystemDirectoryHandle): Disk {
  async function dir(path: string, create = false) {
    let current = root
    for (const part of path.split('/').filter(Boolean))
      current = await current.getDirectoryHandle(part, { create })
    return current
  }
  async function read(path: string) {
    try {
      const handle = await (await dir(dirname(path))).getFileHandle(basename(path))
      return await readFile(await handle.getFile())
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotFoundError') return null
      throw e
    }
  }
  async function save(folder: FileSystemDirectoryHandle, file: string, text: string | ArrayBuffer) {
    const handle = await folder.getFileHandle(file, { create: true })
    const stream = await handle.createWritable()
    try {
      await stream.write(text)
      await stream.close()
    } catch (e) {
      await stream.abort().catch(() => {})
      throw e
    }
  }

  return {
    async writeImage(bytes) {
      checkWebp(bytes)
      const hash = await checksum(bytes)
      const path = managedPath(hash)
      const directory = await dir('Attachments', true)
      const file = basename(path)
      try {
        const handle = await directory.getFileHandle(file)
        const current = await handle.getFile()
        if (
          current.size !== bytes.byteLength ||
          (await checksum(await current.arrayBuffer())) !== hash
        )
          throw Error('A different file already occupies the image path. No files were replaced.')
        return path
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e
      }
      await save(directory, file, bytes)
      return path
    },
    async image(path) {
      const file = await (await (await dir(dirname(path))).getFileHandle(basename(path))).getFile()
      if (file.size > pictureLimit) throw new Error('Image exceeds 12 MB.')
      return file.slice(0, file.size, imageMime(path))
    },
    async scan() {
      const images: string[] = []
      const files: FileRecord[] = []
      let size = 0,
        skipped = 0,
        entries = 0
      async function walk(directory: FileSystemDirectoryHandle, prefix: string) {
        for await (const [name, handle] of directory.entries()) {
          if (name.startsWith('.') || name === 'node_modules') continue
          if (++entries > 30000)
            throw new Error('This folder contains too many files. Choose a smaller vault.')
          const path = join(prefix, name)
          if (!validPart(name) || path.length > 720 || path.split('/').length > 24) {
            skipped++
            continue
          }
          if (handle.kind === 'directory') {
            await walk(handle, path)
            continue
          }
          if (picture.test(name)) {
            images.push(path)
            continue
          }
          if (!/\.(md|tex)$/i.test(name)) continue
          const file = await handle.getFile()
          if (file.size > MAX_NOTE_BYTES) {
            skipped++
            continue
          }
          size += file.size
          if (files.length >= MAX_FILES || size > MAX_VAULT_BYTES)
            throw new Error('Choose a smaller folder, up to 4,000 notes and 64 MB of Markdown.')
          try {
            files.push({ path, modified: file.lastModified, text: await readFile(file) })
          } catch (e) {
            if (e instanceof DOMException) throw e
            skipped++
          }
        }
      }
      await walk(root, '')
      return { files, skipped, images }
    },
    async write(path, text, expected) {
      validatePath(path)
      assertText(text)
      const current = await read(path)
      if (current === text) return
      if (current !== expected) throw new Error(conflict)
      await save(await dir(dirname(path), true), basename(path), text)
    },
    async trash(path, expected) {
      validatePath(path)
      const current = await read(path)
      if (current === null) return
      if (current !== expected) throw new Error(conflict)
      await save(await dir('.mininote/trash/' + crypto.randomUUID(), true), basename(path), current)
      if ((await read(path)) !== expected) throw new Error(conflict)
      await (await dir(dirname(path))).removeEntry(basename(path))
    },
    async mkdir(path) {
      await dir(validatePath(path, true), true)
    },
  }
}
