import { Component, type ComponentType, type ReactNode } from 'react'

export type Part = { label: string; ready: () => boolean; load: () => Promise<void> }

// A part of the workspace with files of its own. It draws nothing until they are
// here, and then answers in the same render. React.lazy would keep a failure for good.
// The part is the default export of its file, or the one named like the file.
export function optional<File extends string, Props extends object>(
  label: string,
  file: File,
  get: () => Promise<{ [name in File | 'default']?: ComponentType<Props> }>,
) {
  // Its own built file. A failure may name one that it shares with others instead.
  const built = new RegExp(`/assets/${file}-[\\w-]+\\.js(?=\\s|$)`)
  let View: ComponentType<Props> | undefined
  let coming: Promise<void> | undefined
  let refused = false
  let tries = 0
  async function fetched(): ReturnType<typeof get> {
    try {
      return await get()
    } catch (error) {
      const path = built.exec(String(error))?.[0]
      if (!path || !refused) {
        refused ||= !!path
        throw error
      }
      // Some browsers never ask twice for a module that failed. A new address is a new module.
      return await import(/* @vite-ignore */ `${path}?again=${++tries}`)
    }
  }
  return Object.assign((props: Props) => View && <View {...props} />, {
    label,
    ready: () => !!View,
    load: () =>
      (coming ??= fetched()
        .then((module) => {
          View = module.default ?? module[file]
          if (!View) throw Error(`${file} is missing from its file`)
        })
        .finally(() => (coming = undefined))),
  })
}

// A part that breaks while it is open closes, and leaves the page as it is.
export class Guard extends Component<{ close: () => void; children: ReactNode }> {
  state = { broken: false }
  static getDerivedStateFromError() {
    return { broken: true }
  }
  componentDidCatch() {
    this.props.close()
  }
  render() {
    return this.state.broken ? null : this.props.children
  }
}
