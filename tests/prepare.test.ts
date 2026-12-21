import { describe, it, expect } from 'vitest'
import { sharedCopy } from '../src/share/prepare'
describe('outgoing copies', () => {
  it('omits properties and comments while retaining readable text and natural line breaks', () => {
    const raw =
      '\uFEFF---\r\nkey: personal\r\n---\r\nA walk %%in\nprivate%% by <!-- also personal --> the river.\n\n## Morning\n%%unclosed'
    const { markdown, omitted } = sharedCopy(raw, 'md')
    expect(markdown).toContain('## Morning')
    expect(markdown).not.toMatch(/personal|key|private|unclosed|%%|<!--|---/)
    expect(omitted).toEqual(['properties', 'comments'])
  })
  it('replaces internal and relative links with their labels and leaves the original alone', () => {
    const raw =
      '[[Private/Hidden.md#Section|Visible]] and [[/Private/River]] then [take a photo](../../Private/camera.md#today "caption") and [links](<../Private/New York (1).md>)'
    const { markdown } = sharedCopy(raw, 'md')
    expect(markdown).toBe('Visible and River then take a photo and links')
    expect(raw).toContain('Private')
  })
  it('omits attachment text and file paths from a handoff, including nested image targets', () => {
    const raw =
      '![[Private/Office.png|500]] ![Photo](private/location_(1).jpg "Secret") ![Alt](data:image/png;base64,private) ![Hidden][source]\n[source]: secret.png\n\nNo file:///private/photos or obsidian://open?file=secret'
    expect(sharedCopy(raw, 'md').markdown.trim()).toBe('No  or')
  })
  it('keeps web links, formatted labels, code, math and headings', () => {
    const raw =
      '## By the lake\n\nSee [\x60read()\x60](https://example.com) and *\x60write()\x60*. $x^2$ and [mail](mailto:user@example.com) or [there](#here)'
    expect(sharedCopy(raw, 'md')).toEqual({ markdown: raw, omitted: [] })
  })
  it('removes TeX comments and common file includes while preserving escaped percentages', () => {
    const raw =
      '\\chapter{Light} % private\n\\includegraphics[width=3cm]{private.jpg}\n\\input{notes.tex}\n75\\% full\\\\% secret\nVisible'
    const { markdown } = sharedCopy(raw, 'tex')
    expect(markdown).not.toMatch(/private|notes\.tex|secret/)
    expect(markdown).toContain('75\\% full\\\\%')
    expect(markdown).toContain('Visible')
  })
})
