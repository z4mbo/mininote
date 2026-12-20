export type Build = {
  name: string
  detail: string
  file: string
  sha256: string
  size: number
  os: 'macOS' | 'Windows' | 'Linux'
}
export type Release = { version: string; builds: Build[] }
export const platform = /Windows/.test(navigator.userAgent)
  ? 'Windows'
  : /Macintosh/.test(navigator.userAgent)
    ? 'macOS'
    : /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
      ? 'Linux'
      : null
export async function releases(): Promise<Release | undefined> {
  try {
    const response = await fetch('/downloads/release.json', { cache: 'no-cache' })
    if (!response.ok) return
    const release: Release = await response.json()
    if (
      !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(release.version) ||
      release.builds.some((b) => !/^[\w.-]+$/.test(b.file))
    )
      return
    return release
  } catch {
    return
  }
}
