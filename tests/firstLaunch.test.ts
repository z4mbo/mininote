import { it, expect } from 'vitest'
import { Notebook } from '../src/core/store'
import { storage } from '../src/core/db'
it('creates only one initial notebook during a simultaneous first launch', async () => {
  const [a, b] = await Promise.all([Notebook.open(), Notebook.open()])
  expect(a.state().vault.id).toBe(b.state().vault.id)
  expect(a.state().active).toBe(b.state().active)
  expect((await storage.vaults()).length).toBe(1)
})
