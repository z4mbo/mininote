import { existsSync } from 'node:fs'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { expect, it } from 'vitest'
import missingAsset from '../api/missing-asset.mjs'
import host from '../vercel.json'
it('separates static app routes from response headers', () => {
  for (const rule of host.rewrites) {
    expect(rule).toHaveProperty('destination')
    expect(rule).not.toHaveProperty('headers')
  }
  for (const rule of host.headers) expect(rule.headers.length).toBeGreaterThan(0)
  expect(host.headers.find((r) => r.source === '/vault-worker.js')?.headers).toContainEqual({
    key: 'Cache-Control',
    value: expect.stringContaining('no-cache'),
  })
})
it('sends only missing assets to the uncached 404 and keeps real ones immutable', () => {
  // Vercel serves an existing file before it looks at rewrites.
  expect(host.rewrites.filter((r) => r.source.startsWith('/assets'))).toEqual([
    { source: '/assets/:path*', destination: '/api/missing-asset' },
  ])
  expect(existsSync('api/missing-asset.mjs')).toBe(true)
  // CDN-Cache-Control and its Vercel variant would win over the function's own header.
  const cached = host.headers.flatMap((rule) =>
    rule.headers
      .filter((h) => /cache-control$/i.test(h.key))
      .map((h) => [rule.source, h.key, h.value]),
  )
  expect(cached).toEqual([
    ['/assets/:path*', 'Cache-Control', 'public, max-age=31536000, immutable'],
    ['/vault-worker.js', 'Cache-Control', 'no-cache, must-revalidate'],
  ])
})
it.each(['GET', 'HEAD'])('answers %s for a missing asset with a bare 404', (method) => {
  const req = new IncomingMessage(new Socket())
  req.method = method
  req.url = '/api/missing-asset?path=App-gone.js'
  const res = new ServerResponse(req)
  // What the wildcard rule asks for must not survive.
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  missingAsset(req, res)
  expect(res.statusCode).toBe(404)
  expect(res.getHeaders()).toEqual({ 'cache-control': 'no-store' })
  expect(res.writableEnded).toBe(true)
})
