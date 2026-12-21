import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, readdir, symlink, rm, mkdir } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { makeServer, generateKey } from '../server/index.mjs'
import { digest, validPath, normalize, authorize } from '../server/protocol.mjs'
import { once } from 'node:events'
import { validAddress } from '../api/waitlist.mjs'
import sharp from 'sharp'

test('rejects unsafe paths, duplicate names, and mismatched keys', () => {
  for (const name of [
    '../test.md',
    '/x.md',
    'z:bad.md',
    'a/../../w.md',
    'x/.config/x.md',
    '.env.md',
    'x/node_modules/y.md',
    'X/COM1.tex',
    '\\.md',
    'nul.md',
    'doc.html',
    '/folder/sub.md',
    'folder//double.md',
    'x\u0000y.md',
  ])
    assert.equal(validPath(name), false, name)
  assert.ok(validPath('Archive/Nested name.tex'))
  const f = { path: 'a.md', size: 0, hash: digest(''), modified: 12 }
  for (const files of [
    [f, { ...f, path: 'A.md' }],
    [f, { ...f, path: 'a.md/1.md' }],
    [{ ...f, size: -1 }],
    [{ ...f, hash: 'invalid' }],
  ])
    assert.throws(() => normalize({ schema: 1, files }))
  const daily = { folder: 'Journal', template: 'Templates/Journal.md', cover: true }
  assert.deepEqual(normalize({ schema: 1, files: [], daily }).daily, daily)
  for (const settings of [
    null,
    1,
    {},
    { ...daily, cover: 3 },
    { ...daily, folder: 'Templates' },
    { ...daily, folder: '../Private' },
    { ...daily, template: 'Templates/../../secret.md' },
  ]) {
    assert.throws(() => normalize({ schema: 1, files: [], daily: settings }))
  }
  const key = generateKey()
  assert.equal(authorize('Bearer ' + key, [digest(key)]), digest(key))
  assert.equal(authorize('Bearer ' + key, [digest('a')]), undefined)
  assert.equal(validAddress('bad.address'), null)
  assert.equal(validAddress(' TEST@example.invalid '), 'test@example.invalid')
})

test('disk sync protects private files, handles concurrent edits, metadata, assets and trash', async (t) => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'mininote-fixture-'))
  const folder = path.join(temp, 'vault')
  const token = generateKey()
  const origin = 'https://notes.example.invalid'
  const server = await makeServer({
    folder,
    hash: digest(token),
    origins: [origin],
    webRoot: path.join(temp, 'not-distributed'),
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await rm(temp, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const get = (url = '/api/vault', headers = {}) =>
    fetch(base + url, { headers: { Authorization: 'Bearer ' + token, Origin: origin, ...headers } })
  const upload = (content, h = digest(content)) =>
    fetch(base + '/api/content?hash=' + h, {
      method: 'PUT',
      body: content,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream' },
    })
  const commit = (etag, files, options = { portable: true }) =>
    fetch(base + '/api/vault', {
      method: 'PUT',
      body: JSON.stringify({ schema: 1, files, ...options }),
      headers: {
        Authorization: 'Bearer ' + token,
        'If-Match': etag,
        'Content-Type': 'application/json',
      },
    })
  assert.equal((await fetch(base + '/api/vault')).status, 401)
  assert.equal((await get('/api/vault', { Origin: 'https://unrelated.invalid' })).status, 403)
  assert.equal((await fetch(base + '/.mininote/index.json')).status, 404)
  const empty = await get()
  assert.equal(empty.headers.get('access-control-allow-origin'), origin)
  const v = empty.headers.get('etag')
  assert.deepEqual(await empty.json(), { schema: 1, files: [] })
  const doc = 'Hello, 世界\r\n\r\n$E = mc^2$\r\n'
  const note = {
    hash: digest(doc),
    size: Buffer.byteLength(doc),
    modified: 421,
    path: '日記/First.md',
    favorite: true,
    cover: 'great-wave',
    coverY: 0,
  }
  const tex = { hash: digest(''), size: 0, modified: 13, path: 'report.tex' }
  assert.equal((await commit(v, [note])).status, 409)
  assert.equal((await upload('bad', note.hash)).status, 400)
  assert.equal((await upload(Buffer.from([0, 2, 4]))).status, 400)
  assert.equal((await upload('')).status, 204)
  assert.equal((await upload(doc)).status, 204)
  assert.equal((await upload(doc)).status, 204)
  const competing = await Promise.all([commit(v, [note, tex]), commit(v, [note, tex])])
  assert.deepEqual(competing.map((r) => r.status).sort(), [204, 412])
  const etag = competing.find((r) => r.ok).headers.get('etag')
  const res = await get()
  assert.equal(res.headers.get('etag'), etag)
  assert.deepEqual((await res.json()).files, [tex, note])
  assert.equal((await get('/api/vault', { 'If-None-Match': etag })).status, 304)
  assert.equal(await readFile(path.join(folder, note.path), 'utf8'), doc)
  assert.equal(await (await get('/api/content?hash=' + note.hash)).text(), doc)
  const picture = await sharp({
    create: { width: 24, height: 30, channels: 3, background: '#78a' },
  })
    .webp()
    .toBuffer()
  assert.equal((await upload(picture)).status, 204)
  assert.equal(
    (await commit(etag, [{ ...note, hash: digest(picture), size: picture.length }])).status,
    400,
  )
  assert.equal((await commit(etag, [{ ...note, images: ['nope'] }])).status, 400)
  assert.equal((await commit(etag, [{ ...note, images: [note.hash] }])).status, 400)
  assert.equal((await commit(etag, [{ ...note, images: [digest('missing')] }])).status, 409)
  const attachment = path.join(folder, 'Attachments', 'mn-' + digest(picture) + '.webp')
  await mkdir(path.dirname(attachment))
  await writeFile(attachment, 'Do not overwrite')
  const payload = [{ ...note, cover: 'pic-' + digest(picture), images: [digest(picture)] }]
  assert.equal((await commit(etag, payload)).status, 409)
  assert.equal(await readFile(attachment, 'utf8'), 'Do not overwrite')
  await rm(attachment)
  const reviews = { [digest('q')]: { due: 864000001, last: 1, interval: 10, reps: 2 } }
  const changed = await commit(etag, [{ ...payload[0], reviews }], {
    portable: true,
    folders: ['Inbox'],
    defaultFolder: 'Inbox',
  })
  assert.deepEqual(await readFile(attachment), picture)
  assert.equal(changed.status, 204)
  assert.deepEqual(
    Buffer.from(await (await get('/api/content?hash=' + digest(picture))).arrayBuffer()),
    picture,
  )
  const older = await commit(changed.headers.get('etag'), [{ ...note, favorite: false }], {})
  assert.equal(older.status, 204)
  const preserved = await (await get()).json()
  assert.equal(preserved.defaultFolder, 'Inbox')
  assert.deepEqual(preserved.files[0].reviews, reviews)
  assert.deepEqual(preserved.files[0].images, [digest(picture)])
  assert.equal(
    (await commit(older.headers.get('etag'), [note], { defaultFolder: '../private' })).status,
    400,
  )
  await writeFile(path.join(folder, note.path), 'Changed externally')
  assert.equal((await commit(older.headers.get('etag'), [note])).status, 412)
  const updated = await get()
  assert.equal((await updated.json()).files[0].hash, digest('Changed externally'))
  assert.equal((await commit(updated.headers.get('etag'), [])).status, 204)
  assert.deepEqual(await readdir(path.join(folder, '日記')), [])
  const backups = await readdir(path.join(folder, '.mininote', 'trash'), { recursive: true })
  assert.equal(backups.filter((n) => /\.(md|tex)$/.test(n)).length, 2)
  const outside = path.join(temp, 'outside')
  await mkdir(outside)
  await writeFile(path.join(outside, 'Secret.md'), 'outside')
  await symlink(outside, path.join(folder, 'Shortcut'), 'junction')
  const latest = await get()
  assert.equal((await latest.json()).files.length, 0)
  assert.equal(
    (await commit(latest.headers.get('etag'), [{ ...note, path: 'Shortcut/Secret.md' }])).status,
    409,
  )
  assert.equal(await readFile(path.join(outside, 'Secret.md'), 'utf8'), 'outside')
})
