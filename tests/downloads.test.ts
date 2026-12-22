import { describe, expect, it, vi } from 'vitest'
import published from '../public/downloads/release.json'
import { desktopOS, validRelease, matchInstaller } from '../src/landing/releases'

describe('desktop releases', () => {
  it('only accepts correctly described packages from this version', () => {
    expect(validRelease(published)).toBe(true)
    const b = published.builds[0]
    for (const bad of [
      { ...b, file: '../' + b.file },
      { ...b, file: 'Mininote-4.0.0-macos-universal.dmg' },
      { ...b, os: 'toString' },
      { ...b, name: 'Other' },
      { ...b, sha256: 'not published' },
      { ...b, size: 0 },
      { ...b, size: 200 * 1024 * 1024 },
      { ...b, size: 0.1 },
      null,
    ]) {
      expect(validRelease({ ...published, builds: [bad] })).toBe(false)
    }
    expect(validRelease({ ...published, builds: [b, b] })).toBe(false)
    expect(validRelease({ ...published, builds: [] })).toBe(false)
    expect(validRelease({ ...published, version: '../../other' })).toBe(false)
  })
  it('avoids reading unknown file sizes', async () => {
    if (!validRelease(published)) throw Error('Missing fixture')
    const tiny = new Blob(['partial'])
    const read = vi.spyOn(tiny, 'arrayBuffer')
    expect(await matchInstaller(tiny, published)).toBeUndefined()
    expect(read).not.toHaveBeenCalled()
  })
  it('does not label phones or touch iPads as desktop machines', () => {
    expect(desktopOS('Macintosh', 5)).toBeNull()
    expect(desktopOS('Linux Android', 0)).toBeNull()
    expect(desktopOS('Macintosh Intel Mac OS X', 0)).toBe('macOS')
    expect(desktopOS('Windows NT 10.0', 10)).toBe('Windows')
    expect(desktopOS('X11 Linux x86_64', 0)).toBe('Linux')
  })
})
