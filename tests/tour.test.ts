import { expect, it } from 'vitest'
import { lines, printed, settled, stops } from '../src/landing/tour'

it('begins and ends the tour on the same quiet page', () => {
  expect(stops[0].slice(0, 2)).toEqual(['write', 0])
  expect(stops.at(-1)!.slice(0, 2)).toEqual(['write', 0])
})
it('shows a finished line at every stop the slider can reach', () => {
  for (const [scene, text] of Object.entries(lines))
    for (const [stop, [name, part]] of stops.entries())
      // The line is typed in the first part of a scene.
      if (name === scene && part === 0) {
        expect(printed(name, text, 0)).toBe('')
        expect(printed(name, text, settled(stop)), name).toBe(text)
      }
})
it('gives each stop words of its own, for those who only hear the tour', () => {
  expect(new Set(stops.map((stop) => stop[2])).size).toBe(stops.length)
})
it('keeps every scene of the tour, and each part of it in order', () => {
  const tour = stops.slice(0, -1)
  const scenes = [...new Set(tour.map((stop) => stop[0]))]
  expect(scenes.join()).toBe(
    'write,margin,blocks,links,passage,edit,scan,graph,study,card,quiz,template,together,sync',
  )
  expect(tour.map((stop) => stop[0] + stop[1])).toEqual(
    scenes.flatMap((scene) =>
      tour.filter((stop) => stop[0] === scene).map((_, part) => scene + part),
    ),
  )
})
