import { describe, it, expect } from 'vitest'
import type { Vault, Disk } from '../src/core/model'
import { independentFolder, emptyDestination } from '../src/core/destinations'

const desktop = (path: string, id = crypto.randomUUID()): Vault => ({
  name: 'Folder',
  id,
  kind: 'desktop',
  folders: [],
  nativePath: path,
})
describe('sync downloads into a separate folder', () => {
  it('excludes existing folders, nested roots, parents and mixed separators', async () => {
    const earlier = desktop('C:\\Personal\\New')
    for (const name of [
      'C:/Personal/New',
      'c:/Personal/New/Day',
      'c:\\Personal',
      'C:/PERSONAL/NEW////',
    ]) {
      await expect(independentFolder(desktop(name), [earlier])).rejects.toThrow('outside')
    }
    await expect(
      independentFolder({ ...earlier, nativePath: 'D:\\Docs' }, [earlier]),
    ).rejects.toThrow('already')
    await expect(
      independentFolder(desktop('C:/Personal/New work'), [earlier]),
    ).resolves.toBeUndefined()
    await expect(
      independentFolder(desktop('/home/luna/New'), [desktop('/home/luna/New/more')]),
    ).rejects.toThrow()
  })
  it('rejects browser handles pointing into another vault', async () => {
    const h = (parts: string[] | null) =>
      ({
        isSameEntry: async () => false,
        resolve: async () => parts,
      }) as unknown as FileSystemDirectoryHandle
    const dir = (parts: string[] | null): Vault => ({
      id: crypto.randomUUID(),
      kind: 'folder',
      handle: h(parts),
      folders: [],
      name: 'Office',
    })
    await expect(independentFolder(dir(null), [dir(['Office'])])).rejects.toThrow('outside')
    await expect(independentFolder(dir(['Events']), [dir(null)])).rejects.toThrow('outside')
    await expect(independentFolder(dir(null), [dir(null)])).resolves.toBeUndefined()
  })
  it('rejects skipped or nonempty folders before any upload', async () => {
    for (const result of [
      { skipped: 1 },
      { images: ['cover.png'] },
      { files: [{ path: 'Untouched.md', text: 'Hi', modified: 1 }] },
    ]) {
      const scan = async () => ({ files: [], skipped: 0, ...result })
      await expect(emptyDestination({ scan } as Disk)).rejects.toThrow('empty folder')
    }
    await expect(
      emptyDestination({ scan: async () => ({ files: [], skipped: 0 }) } as unknown as Disk),
    ).resolves.toBeUndefined()
  })
})
