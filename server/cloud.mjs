import { get, put, BlobPreconditionFailedError } from '@vercel/blob'
import {
  authorize,
  checkObject,
  digest,
  fail,
  hashPattern,
  normalize,
  references,
  vaultHandler,
} from './protocol.mjs'

const readOptions = { access: 'private', useCache: false }
const writeOptions = { access: 'private', addRandomSuffix: false, allowOverwrite: false }
const collision = (e) =>
  e instanceof BlobPreconditionFailedError ||
  /already exists|overwrite.*not allowed|precondition failed/i.test(String(e?.message))
const version = (etag) => (etag.startsWith('"') ? etag : '"' + etag + '"')
export function cloudStore(scope) {
  if (!hashPattern.test(scope)) throw fail(403)
  const base = 'vaults/' + digest('mininote-v1:' + scope) + '/'
  const index = base + 'index.json'
  async function bytes(hash) {
    if (!hashPattern.test(hash)) throw fail(400)
    const result = await get(base + 'objects/' + hash, readOptions)
    if (!result || result.statusCode !== 200) return
    return Buffer.from(await new Response(result.stream).arrayBuffer())
  }
  async function read(known) {
    const result = await get(index, {
      ...readOptions,
      ...(known && known !== '"empty"' ? { ifNoneMatch: known } : {}),
    })
    if (!result) return { data: { schema: 1, files: [] }, etag: '"empty"' }
    const raw = result.blob.etag
    if (result.statusCode === 304) return { etag: version(raw) }
    const data = normalize(await new Response(result.stream).json())
    return { data, etag: version(raw), raw }
  }
  async function commit(expected, next) {
    const current = await read()
    if (current.etag !== expected) throw fail(412)
    const existing = references(current.data)
    const pending = [...references(next)].filter(([hash, ref]) => {
      const old = existing.get(hash)
      return !old || old.image !== ref.image || old.size !== ref.size
    })
    for (let i = 0; i < pending.length; i += 8) {
      await Promise.all(
        pending
          .slice(i, i + 8)
          .map(async ([hash, ref]) => checkObject(await bytes(hash), hash, ref)),
      )
    }
    try {
      const data = await put(index, JSON.stringify(next), {
        ...writeOptions,
        contentType: 'application/json',
        ...(current.raw ? { allowOverwrite: true, ifMatch: current.raw } : {}),
      })
      return version(data.etag)
    } catch (error) {
      if (collision(error)) throw fail(412)
      throw error
    }
  }
  return {
    read,
    get: bytes,
    commit,
    async put(hash, blob) {
      if (!hashPattern.test(hash) || digest(blob) !== hash) throw fail(400)
      try {
        await put(base + 'objects/' + hash, blob, {
          ...writeOptions,
          contentType: 'application/octet-stream',
        })
      } catch (e) {
        if (!collision(e)) throw e
      }
    },
  }
}

export default vaultHandler((auth) => {
  const id = authorize(
    auth,
    (process.env.MININOTE_INVITES ?? '').split(',').map((s) => s.trim()),
  )
  if (id) return cloudStore(id)
})
