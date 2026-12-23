import { Component, type ComponentType, type ReactNode } from 'react'

export type Part = { label: string; ready: () => boolean; load: () => Promise<void> }

// A part of the workspace with files of its own. It draws nothing until they are
// here, and then answers in the same render. React.lazy would keep a failure for good.
export function optional<Name extends string, Props extends object>(
  label: string,
  get: () => Promise<Record<Name, ComponentType<Props>>>,
  name: Name,
) {
  let View: ComponentType<Props> | undefined
  let coming: Promise<void> | undefined
  let refused = false
  let tries = 0
  async function fetched() {
    try {
      return await get()
    } catch (error) {
      // Only a module that failed is named here. A stylesheet is asked for again by Vite.
      const address = /\S+:\/\/\S+\.js\b/.exec(String(error))?.[0]
      if (!address || !refused) {
        refused ||= !!address
        throw error
      }
      // Some browsers never ask twice for a module that failed. A new address is a new module.
      return (await import(/* @vite-ignore */ `${address}?again=${++tries}`)) as Awaited<
        ReturnType<typeof get>
      >
    }
  }
  return Object.assign((props: Props) => View && <View {...props} />, {
    label,
    ready: () => !!View,
    load: () =>
      (coming ??= fetched()
        .then((module) => void (View = module[name]))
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
