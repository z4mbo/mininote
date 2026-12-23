import { expect, it, vi } from 'vitest'
import { optional } from '../src/workspace/optional'

const View = () => null

it('shares a request on its way and asks again after a failure', async () => {
  const get = vi
    .fn<() => Promise<{ default: typeof View }>>()
    .mockRejectedValueOnce(Error('Unable to preload CSS for http://localhost/assets/Graph-a.css'))
    .mockResolvedValue({ default: View })
  const part = optional('Graph', 'Graph', get)
  const first = part.load()
  expect(part.load()).toBe(first)
  await expect(first).rejects.toThrow('Unable to preload CSS')
  expect(part.ready()).toBe(false)
  await part.load()
  expect(part.ready()).toBe(true)
  expect(get).toHaveBeenCalledTimes(2)
})

it('never opens a part without its stylesheet after its module failed once', async () => {
  const get = vi
    .fn<() => Promise<{ default: typeof View }>>()
    .mockRejectedValueOnce(TypeError('Failed to fetch: http://localhost/assets/Graph-a.js'))
    .mockRejectedValueOnce(Error('Unable to preload CSS for http://localhost/assets/Graph-a.css'))
  const part = optional('Graph', 'Graph', get)
  await expect(part.load()).rejects.toThrow('Failed to fetch')
  await expect(part.load()).rejects.toThrow('Unable to preload CSS')
  expect(part.ready()).toBe(false)
})

it('leaves the file of a shared dependency alone and asks for the part itself', async () => {
  const get = vi
    .fn<() => Promise<{ default: typeof View }>>()
    .mockRejectedValue(TypeError('Failed to fetch: http://localhost/assets/shared-a.js'))
  const part = optional('Graph', 'Graph', get)
  for (let i = 0; i < 3; i++) await expect(part.load()).rejects.toThrow('shared-a.js')
  expect(get).toHaveBeenCalledTimes(3)
  get.mockResolvedValue({ default: View })
  await part.load()
  expect(part.ready()).toBe(true)
})

it('counts a file without the part as a failure', async () => {
  const part = optional('Graph', 'Graph', async () => ({}))
  await expect(part.load()).rejects.toThrow('missing')
  expect(part.ready()).toBe(false)
})
