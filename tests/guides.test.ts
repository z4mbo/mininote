import { expect, it } from 'vitest'
import { starters } from '../src/core/starters'
import { guides } from '../src/landing/guides'

it('names each template as the Template menu does, which is there at every width', () => {
  for (const item of starters) {
    const guide = guides[item.slug]
    const text = [...guide.steps, guide.extra].flat().join(' ')
    expect(text, item.slug).toContain(item.label)
    // The narrowest screens show no such button.
    expect(text, item.slug).not.toContain('Browse templates')
  }
})
