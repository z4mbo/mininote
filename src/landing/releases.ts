export type Build = {
  name: string
  detail: string
  file: string
  sha256: string
  size: number
  os: 'macOS' | 'Windows' | 'Linux'
}
export type Release = { version: string; builds: Build[] }

export function desktopOS(userAgent: string, touches: number) {
  if (/Android|Mobile|iPhone|iPad/.test(userAgent)) return null
  if (/Windows/.test(userAgent)) return 'Windows'
  if (/Macintosh/.test(userAgent) && touches < 2) return 'macOS'
  if (/Linux/.test(userAgent)) return 'Linux'
  return null
}

const suffixes: Record<Build['os'], string[]> = {
  macOS: ['macos-universal.dmg'],
  Windows: ['windows-x64.exe'],
  Linux: ['linux-x86_64.AppImage', 'linux-amd64.deb'],
}

export function validRelease(data: unknown): data is Release {
  if (!data || typeof data !== 'object') return false
  const { version, builds } = data as Partial<Release>
  if (
    typeof version !== 'string' ||
    !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version) ||
    !Array.isArray(builds) ||
    !builds.length ||
    builds.length > 4
  )
    return false
  const names = new Set()
  for (const build of builds) {
    if (
      !build ||
      typeof build !== 'object' ||
      !Object.hasOwn(suffixes, build.os) ||
      build.os !== build.name ||
      typeof build.detail !== 'string' ||
      build.detail.length > 60 ||
      names.has(build.file) ||
      !suffixes[build.os].some((ending) => build.file === 'Mininote-' + version + '-' + ending) ||
      typeof build.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(build.sha256) ||
      !Number.isSafeInteger(build.size) ||
      build.size <= 0 ||
      build.size > 160 * 1024 * 1024
    )
      return false
    names.add(build.file)
  }
  return true
}

export async function releases(signal?: AbortSignal): Promise<Release | undefined> {
  try {
    const response = await fetch('/downloads/release.json', { cache: 'no-cache', signal })
    if (!response.ok) return
    const release: unknown = await response.json()
    if (validRelease(release)) return release
  } catch {
    return
  }
}

// A different name is fine (e.g. the browser added "(1)"). Only read files
// with a known size. Web Crypto needs the complete input in memory.
export async function matchInstaller(file: Blob, release: Release) {
  const candidates = release.builds.filter((build) => build.size === file.size)
  if (!candidates.length) return undefined
  const bytes = await file.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return candidates.find((build) => build.sha256 === hex)
}
