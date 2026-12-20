import { useEffect, useRef } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { Extension, type Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import type { FunctionReturnType } from 'convex/server'

export type Space = NonNullable<FunctionReturnType<typeof api.spaces.view>>
export type Page = Space['pages'][number]
export type Person = Space['members'][number]
type Presence = FunctionReturnType<typeof api.live.active>[number]
export type Peer = Person & Presence & { color: string }
const inks = [
  '#ae4f32',
  '#277b71',
  '#5259a3',
  '#905085',
  '#426ba1',
  '#936721',
  '#456e31',
  '#a72d56',
]
export function ink(space: Space, member: Person) {
  return inks[space.members.findIndex((m) => m.id === member.id) % inks.length] ?? inks[0]
}

export function usePeople(space: Space) {
  const beat = useMutation(api.live.heartbeat)
  const disconnect = useMutation(api.live.disconnect)
  const active = useQuery(api.live.active, { space: space.id })
  const refresh = useRef(() => {})
  useEffect(() => {
    let running = true,
      token: string | undefined
    const session = crypto.randomUUID()
    const end = (sessionToken: string) => void disconnect({ sessionToken }).catch(() => {})
    async function ping() {
      if (!running) return
      try {
        const result = await beat({ space: space.id, session })
        if (!running) {
          end(result)
          return
        }
        if (token !== result) {
          token = result
          refresh.current()
        }
      } catch {
        /* Auth and transport state are shown by the parent. */
      }
    }
    void ping()
    const timer = setInterval(ping, 12000)
    function leave() {
      if (token) end(token)
      token = undefined
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', ping)
    return () => {
      running = false
      clearInterval(timer)
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', ping)
      leave()
    }
  }, [space.id, beat, disconnect])
  const people: Peer[] = space.members.flatMap((member) => {
    const live = active?.find((p) => p.id === member.id)
    return live ? [{ ...member, ...live, color: ink(space, member) }] : []
  })
  return { people, refresh }
}

const key = new PluginKey<DecorationSet>('mininote-peers')
export const Carets = Extension.create({
  name: 'mininoteCarets',
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const peers = tr.getMeta(key) as Peer[] | undefined
            if (!peers) return old.map(tr.mapping, tr.doc)
            const list: Decoration[] = []
            const clamp = (n: number) => Math.max(0, Math.min(tr.doc.content.size, n))
            for (const peer of peers) {
              if (!peer.point) continue
              const head = clamp(peer.point.head),
                anchor = clamp(peer.point.anchor)
              if (anchor !== head)
                list.push(
                  Decoration.inline(Math.min(anchor, head), Math.max(anchor, head), {
                    style: 'background-color:' + peer.color + '28',
                    class: 'co-selection',
                  }),
                )
              list.push(
                Decoration.widget(
                  head,
                  () => {
                    const cursor = document.createElement('span')
                    cursor.className = 'co-caret'
                    cursor.dataset.person = peer.id
                    cursor.style.setProperty('--peer', peer.color)
                    cursor.contentEditable = 'false'
                    cursor.setAttribute('aria-hidden', 'true')
                    const label = document.createElement('span')
                    label.dataset.name = peer.name
                    cursor.append(label)
                    return cursor
                  },
                  {
                    key: peer.id + ':' + head + ':' + anchor + ':' + peer.color,
                    side: -1,
                    ignoreSelection: true,
                  },
                ),
              )
            }
            return DecorationSet.create(tr.doc, list)
          },
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ]
  },
})

export function useCursors(
  editor: Editor | null,
  page: Id<'pages'>,
  others: Peer[],
  refresh: React.MutableRefObject<() => void>,
) {
  const point = useMutation(api.live.pointAt)
  const visible = others.filter((p) => p.point?.page === page)
  const signature = JSON.stringify(visible)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.view.dispatch(
      editor.state.tr.setMeta(key, JSON.parse(signature)).setMeta('addToHistory', false),
    )
    function fitLabels() {
      if (!editor || editor.isDestroyed) return
      const right =
        editor.view.dom.closest('.document-scroll')?.getBoundingClientRect().right ?? innerWidth
      const labels = Array.from(editor.view.dom.querySelectorAll<HTMLElement>('.co-caret'))
      const flip = labels.map(
        (el) =>
          el.getBoundingClientRect().left + (el.firstElementChild?.clientWidth ?? 0) > right - 12,
      )
      labels.forEach((el, i) => el.classList.toggle('flip', flip[i]))
    }
    const frame = requestAnimationFrame(fitLabels)
    window.addEventListener('resize', fitLabels)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', fitLabels)
    }
  }, [editor, signature])
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    let timer: ReturnType<typeof setTimeout> | undefined,
      last = ''
    function send() {
      timer = undefined
      if (!editor || editor.isDestroyed) return
      const { anchor, head } = editor.state.selection
      const value = anchor + ':' + head
      if (value === last) return
      last = value
      void point({ page, anchor, head }).catch(() => {
        last = ''
      })
    }
    function queue() {
      if (!timer) timer = setTimeout(send, 160)
    }
    function reset() {
      last = ''
      queue()
    }
    refresh.current = reset
    reset()
    editor.on('focus', reset).on('selectionUpdate', queue).on('update', queue)
    return () => {
      clearTimeout(timer)
      refresh.current = () => {}
      editor.off('focus', reset).off('selectionUpdate', queue).off('update', queue)
    }
  }, [editor, page, point, refresh])
}
