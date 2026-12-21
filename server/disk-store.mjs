import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import {
  mkdir,
  lstat,
  open,
  readFile,
  link,
  rename,
  unlink,
  readdir,
  realpath,
} from 'node:fs/promises'
import path from 'node:path'
import {
  checkObject,
  digest,
  fail,
  hashPattern,
  keyFor,
  maxBytes,
  maxList,
  normalize,
  references,
  textBytes,
  validPath,
} from './protocol.mjs'

const missing = (e) => {
  if (e.code !== 'ENOENT') throw e
}
async function inspect(target) {
  const info = await lstat(target).catch(missing)
  if (info?.isSymbolicLink()) throw fail(409)
  return info
}
async function directory(parent, part) {
  const target = path.join(parent, part)
  try {
    await mkdir(target, { mode: 0o700 })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  }
  if (!(await inspect(target))?.isDirectory() || (await realpath(target)) !== target)
    throw fail(409)
  return target
}
async function readRegular(target, limit) {
  const info = await inspect(target)
  if (!info) return
  if (!info.isFile() || info.nlink > 1 || info.size > limit) throw fail(409)
  const file = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > limit || stat.ino !== info.ino || stat.dev !== info.dev)
      throw fail(409)
    const bytes = await file.readFile()
    if (bytes.length > limit) throw fail(409)
    return bytes
  } finally {
    await file.close()
  }
}
async function write(target, bytes) {
  const file = await open(target, 'wx', 0o600)
  try {
    await file.writeFile(bytes)
    await file.sync()
  } finally {
    await file.close()
  }
}
async function publishNew(temp, target) {
  // link() is exclusive even if a different editor created the target after inspection.
  await link(temp, target)
  await unlink(temp)
}
export async function diskStore(location) {
  const base = path.resolve(location)
  if (base === path.parse(base).root) throw new Error('Choose a dedicated folder for the vault.')
  await mkdir(base, { recursive: true, mode: 0o700 })
  if (!(await inspect(base)).isDirectory()) throw fail(409)
  const root = await realpath(base)
  const config = await directory(root, '.mininote')
  const objects = await directory(config, 'objects')
  const trash = await directory(config, 'trash')
  const manifest = path.join(config, 'index.json')
  let pending = Promise.resolve()
  const serial = (fn) => {
    const current = pending.then(fn, fn)
    pending = current.catch(() => {})
    return current
  }
  async function get(hash) {
    if (!hashPattern.test(hash)) throw fail(400)
    const bytes = await readRegular(path.join(objects, hash), maxBytes)
    if (bytes && digest(bytes) !== hash) throw fail(409)
    return bytes
  }
  async function put(hash, bytes) {
    if (!hashPattern.test(hash) || digest(bytes) !== hash || bytes.length > maxBytes)
      throw fail(400)
    const file = path.join(objects, hash)
    if (await inspect(file)) return
    const temp = path.join(objects, randomUUID() + '.part')
    await write(temp, bytes)
    try {
      await publishNew(temp, file)
    } catch (e) {
      await unlink(temp).catch(missing)
      if (e.code !== 'EEXIST') throw e
    }
  }

  let cache = new Map()
  async function scan() {
    const prior = await readRegular(manifest, maxList)
    const saved = prior ? normalize(JSON.parse(prior.toString('utf8'))) : { files: [] }
    const metadata = new Map(saved.files.map((f) => [f.path, f]))
    const files = []
    const nextCache = new Map()
    let bytes = 0
    async function walk(folder, prefix) {
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.name.toLowerCase() === 'node_modules') continue
        const local = prefix + entry.name
        const full = path.join(folder, entry.name)
        if (entry.isSymbolicLink()) continue
        if (entry.isDirectory()) {
          if (local.split('/').length < 24) await walk(full, local + '/')
          continue
        }
        if (!entry.isFile() || !/\.(?:md|tex)$/i.test(local)) continue
        if (!validPath(local)) throw fail(409)
        const stat = await inspect(full)
        if (!stat || stat.nlink > 1 || stat.size > maxBytes) throw fail(409)
        bytes += stat.size
        if (files.length >= 4000 || bytes > 64 * 1024 * 1024) throw fail(413)
        const stamp = [stat.ino, stat.ctimeMs, stat.mtimeMs, stat.size].join(':')
        let record = cache.get(local)
        if (!record || record.stamp !== stamp) {
          const content = await readRegular(full, maxBytes)
          if (!content) throw fail(412)
          const hash = digest(textBytes(content))
          await put(hash, content)
          record = { stamp, hash }
        }
        nextCache.set(local, record)
        const previous = metadata.get(local)
        const modified =
          previous?.hash === record.hash ? previous.modified : Math.max(0, Math.floor(stat.mtimeMs))
        files.push({ ...previous, path: local, hash: record.hash, size: stat.size, modified })
      }
    }
    await walk(root, '')
    const data = normalize({ ...saved, schema: 1, files })
    cache = nextCache
    return { data, etag: '"' + digest(JSON.stringify(data)) + '"' }
  }

  async function targetFor(local) {
    if (!validPath(local) && !/^Attachments\/mn-[a-f0-9]{64}\.webp$/.test(local)) throw fail(400)
    const parts = local.split('/')
    const name = parts.pop()
    let parent = root
    for (const part of parts) parent = await directory(parent, part)
    return path.join(parent, name)
  }

  async function commit(expected, input) {
    const data = normalize(input)
    const { etag, data: current } = await scan()
    if (etag !== expected) throw fail(412)
    const old = new Map(current.files.map((n) => [keyFor(n.path), n]))
    const next = new Map(data.files.map((n) => [keyFor(n.path), n]))
    const existing = references(current)
    const changed = new Map()
    for (const [hash, ref] of references(data)) {
      const known = existing.get(hash)
      if (!known || ref.image !== known.image || ref.size !== known.size) {
        const bytes = checkObject(await get(hash), hash, ref)
        if (!ref.image) changed.set(hash, bytes)
      }
    }
    const writes = []
    const removals = []
    for (const [key, f] of old) {
      const replacement = next.get(key)
      if (!replacement || replacement.hash !== f.hash || replacement.path !== f.path)
        removals.push(f)
    }
    // Stage separate copies so editors cannot modify immutable stored objects.
    const tx = await directory(trash, Date.now() + '-' + randomUUID())
    for (const [key, f] of next) {
      const prior = old.get(key)
      if (prior?.hash === f.hash && prior.path === f.path) continue
      const bytes =
        changed.get(f.hash) ??
        checkObject(await get(f.hash), f.hash, { size: f.size, image: false })
      const temp = path.join(tx, randomUUID() + '.part')
      await write(temp, bytes)
      writes.push({ temp, local: f.path, hash: f.hash })
    }
    // Materialize only managed raster images in the vault folder.
    // Previously written files are never removed or replaced by image sync.
    const existingImages = new Set(current.files.flatMap((f) => f.images ?? []))
    for (const hash of new Set(data.files.flatMap((f) => f.images ?? []))) {
      if (existingImages.has(hash)) continue
      const local = 'Attachments/mn-' + hash + '.webp'
      const previous = await readRegular(await targetFor(local), maxBytes)
      if (previous) {
        if (digest(previous) !== hash) throw fail(409)
        continue
      }
      const temp = path.join(tx, randomUUID() + '.part')
      await write(temp, checkObject(await get(hash), hash, { image: true }))
      writes.push({ temp, local, hash })
    }
    const prepared = path.join(tx, 'index.next')
    await write(prepared, JSON.stringify(data))
    const backups = removals.map((f, i) => ({
      local: f.path,
      hash: f.hash,
      backup: i + path.extname(f.path),
    }))
    await write(
      path.join(tx, 'changes.json'),
      JSON.stringify({ backups, created: writes.map((f) => f.local) }),
    )
    const moved = []
    const installed = []
    try {
      for (const f of backups) {
        const target = await targetFor(f.local)
        const before = await readRegular(target, maxBytes)
        if (!before || digest(before) !== f.hash) throw fail(412)
        const backup = path.join(tx, f.backup)
        await rename(target, backup)
        moved.push({ target, backup })
        if (digest(await readRegular(backup, maxBytes)) !== f.hash) throw fail(412)
      }
      for (const f of writes) {
        const target = await targetFor(f.local)
        if (await inspect(target)) throw fail(409)
        await publishNew(f.temp, target)
        installed.push({ target, hash: f.hash })
      }
      await rename(prepared, manifest)
    } catch (error) {
      // Never discard an independent write during a rollback. Every displaced
      // version remains recoverable from this transaction's trash directory.
      for (const f of installed.reverse()) {
        try {
          const bytes = await readRegular(f.target, maxBytes)
          if (bytes && digest(bytes) === f.hash)
            await rename(f.target, path.join(tx, randomUUID() + '.rolled-back'))
        } catch {}
      }
      for (const f of moved.reverse()) {
        try {
          await publishNew(f.backup, f.target)
        } catch {}
      }
      if (error.code === 'EEXIST' || error.code === 'ENOENT') throw fail(412)
      throw error
    }
    return '"' + digest(JSON.stringify(data)) + '"'
  }
  return {
    read: () => serial(scan),
    get: (hash) => serial(() => get(hash)),
    put: (hash, bytes) => serial(() => put(hash, bytes)),
    commit: (expected, data) => serial(() => commit(expected, data)),
  }
}
