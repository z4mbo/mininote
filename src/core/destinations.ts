import type { Disk, Vault } from './model'

// A separate download should never become an implicit upload of somebody's
// local notes. Compare both directions, including empty nested directories.
function directory(path: string) {
  return path.normalize('NFC').replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase() + '/'
}

export async function independentFolder(folder: Vault, vaults: Vault[]) {
  if (folder.kind === 'browser' || (!folder.handle && !folder.nativePath))
    throw Error('Choose a folder for this vault.')
  for (const prior of vaults) {
    if (prior.id === folder.id)
      throw Error('This folder is already a vault. Open it from Notes to connect it.')
    if (prior.nativePath && folder.nativePath) {
      const a = directory(prior.nativePath),
        b = directory(folder.nativePath)
      if (a.startsWith(b) || b.startsWith(a))
        throw Error('Choose a folder outside your other vaults.')
    }
    if (prior.handle && folder.handle) {
      if (await prior.handle.isSameEntry(folder.handle))
        throw Error('This folder is already a vault. Open it from Notes to connect it.')
      if (
        (await prior.handle.resolve(folder.handle)) !== null ||
        (await folder.handle.resolve(prior.handle)) !== null
      )
        throw Error('Choose a folder outside your other vaults.')
    }
  }
}

export async function emptyDestination(disk: Disk) {
  const { files, images, skipped } = await disk.scan()
  if (files.length || images?.length || skipped)
    throw Error(
      'Choose an empty folder. To sync existing files, open that folder as a local vault first.',
    )
}
