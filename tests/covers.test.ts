import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import { collection, coverUrl } from '../src/core/catalog'

it('ships a small file for every painting shown as a thumbnail', () => {
  const urls = collection.flatMap((item) => coverUrl(item.id, true) ?? [])
  expect(urls).toContain('/art/kyoto-small.webp')
  for (const url of urls) {
    expect(url).toMatch(/-small\.webp$/)
    expect(existsSync('public' + url), url).toBe(true)
  }
})
