import { expect, it } from 'vitest'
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
