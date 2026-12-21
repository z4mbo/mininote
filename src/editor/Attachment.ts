import { Node } from '@tiptap/core'
import { basename } from '../core/paths'
import { picture } from '../core/assets'
export interface AssetOptions {
  read?: (path: string) => Promise<Blob | undefined>
  view?: (src: string, pos: number) => void
}

export function attachments(options: AssetOptions) {
  return Node.create({
    name: 'vaultImage',
    inline: true,
    group: 'inline',
    atom: true,
    draggable: true,
    addAttributes: () => ({
      path: { default: '' },
      caption: { default: '' },
      raw: { default: '' },
    }),
    parseHTML: () => [{ tag: 'span[data-vault-image]' }],
    renderHTML: ({ node }) => ['span', { 'data-vault-image': node.attrs.path }, node.attrs.raw],
    renderText: ({ node }) => node.attrs.raw,
    markdownTokenName: 'image',
    markdownTokenizer: {
      name: 'image',
      level: 'inline',
      start: (s: string) => s.indexOf('![['),
      tokenize: (s: string) => {
        const m = /^!\[\[([^\n|\]]+)(?:\|([^\]\n]*))?\]\]/.exec(s)
        if (m && picture.test(m[1]))
          return { type: 'image', raw: m[0], href: m[1], text: m[2] ?? '' }
      },
    },
    parseMarkdown: (token) => ({
      type: 'vaultImage',
      attrs: { path: token.href, caption: token.text, raw: token.raw },
    }),
    renderMarkdown: (node) => node.attrs?.raw || '',
    addNodeView() {
      return ({ node, getPos }) => {
        const wrap = document.createElement('span')
        const path = String(node.attrs.path ?? '')
        const caption = String(node.attrs.caption ?? '')
        wrap.className = 'embedded-picture'
        wrap.contentEditable = 'false'
        const size = /^(\d{1,4})(?:x\d{1,4})?$/.exec(caption)
        const description = caption && !size ? caption : basename(path)
        wrap.textContent = node.attrs.raw
        wrap.title = 'Open the containing folder to display local images.'
        let object: string | undefined
        let inactive = false
        const observe = new IntersectionObserver(
          ([entry]) => {
            if (!entry.isIntersecting || inactive) return
            observe.disconnect()
            if (!options.read || !picture.test(path) || /^[a-z][a-z\d+.-]*:|^\/\//i.test(path))
              return
            void options
              .read(path)
              .then((blob) => {
                if (inactive || !blob) return
                const img = new Image()
                img.decoding = 'async'
                img.alt = description
                img.onload = () => {
                  if (inactive) return
                  wrap.replaceChildren(img)
                  wrap.title = 'View ' + description
                  wrap.classList.add('loaded')
                  wrap.tabIndex = 0
                  wrap.setAttribute('role', 'button')
                  wrap.setAttribute('aria-label', 'View ' + description)
                  wrap.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      e.stopPropagation()
                      if (object) options.view?.(object, getPos() ?? 0)
                    }
                  })
                  if (size) img.style.width = size[1] + 'px'
                  wrap.addEventListener('click', (e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (object) options.view?.(object, getPos() ?? 0)
                  })
                }
                object = URL.createObjectURL(blob)
                img.src = object
              })
              .catch(() => {
                wrap.title = 'Unable to open this local image.'
              })
          },
          { rootMargin: '320px' },
        )
        observe.observe(wrap)
        return {
          dom: wrap,
          ignoreMutation: () => true,
          destroy: () => {
            inactive = true
            observe.disconnect()
            if (object) URL.revokeObjectURL(object)
          },
        }
      }
    },
  })
}
