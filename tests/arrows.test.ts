import { expect, it } from 'vitest'
import { arrows } from '../src/landing/arrows'

it('steps from the focused button, wraps at both ends and leaves the browser its shortcuts', () => {
  let picked = -1,
    focused = -1
  const all = [0, 1, 2].map((i) => ({ focus: () => (focused = i) }))
  function press(from: number, key: string, altKey = false) {
    picked = focused = -1
    let taken = false
    const e = {
      key,
      altKey,
      target: all[from],
      currentTarget: { querySelectorAll: () => all },
      preventDefault: () => (taken = true),
    }
    arrows(e as never, { ArrowLeft: -1, ArrowRight: 1 }, (i) => (picked = i))
    expect(focused).toBe(picked)
    expect(taken).toBe(picked >= 0)
    return picked
  }
  expect(press(1, 'ArrowRight')).toBe(2)
  expect(press(2, 'ArrowRight')).toBe(0)
  expect(press(0, 'ArrowLeft')).toBe(2)
  expect(press(1, 'ArrowDown')).toBe(-1)
  expect(press(1, 'ArrowLeft', true)).toBe(-1)
})
