import { desktop } from '../core/disk'

export type ProviderId =
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'xai'
  | 'moonshot'
  | 'deepseek'
  | 'openrouter'
  | 'mistral'
  | 'ollama'
  | 'device'
  | 'codex'
  | 'chat'
type Protocol = 'responses' | 'anthropic' | 'chat' | 'gemini' | 'device' | 'codex' | 'handoff'
interface Provider {
  name: string
  model: string
  endpoint: string
  protocol: Protocol
  console?: string
  noKey?: boolean
}
export const providers: Record<ProviderId, Provider> = {
  openai: {
    name: 'OpenAI',
    model: 'gpt-5.4-mini',
    endpoint: 'https://api.openai.com/v1/responses',
    protocol: 'responses',
    console: 'https://platform.openai.com/api-keys',
  },
  anthropic: {
    name: 'Anthropic · Claude',
    model: 'claude-haiku-4-5',
    endpoint: 'https://api.anthropic.com/v1/messages',
    protocol: 'anthropic',
    console: 'https://platform.claude.com/settings/keys',
  },
  google: {
    name: 'Google · Gemini',
    model: 'gemini-3.5-flash',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    protocol: 'chat',
    console: 'https://aistudio.google.com/apikey',
  },
  xai: {
    name: 'xAI · Grok',
    model: 'grok-4.6',
    endpoint: 'https://api.x.ai/v1/responses',
    protocol: 'responses',
    console: 'https://console.x.ai/',
  },
  moonshot: {
    name: 'Moonshot · Kimi',
    model: 'kimi-k2.5',
    endpoint: 'https://api.moonshot.ai/v1/chat/completions',
    protocol: 'chat',
    console: 'https://platform.moonshot.ai/console/api-keys',
  },
  deepseek: {
    name: 'DeepSeek',
    model: 'deepseek-flash',
    endpoint: 'https://api.deepseek.com/chat/completions',
    protocol: 'chat',
    console: 'https://platform.deepseek.com/api_keys',
  },
  openrouter: {
    name: 'OpenRouter',
    model: 'openai/gpt-5.4-mini',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    protocol: 'chat',
    console: 'https://openrouter.ai/keys',
  },
  mistral: {
    name: 'Mistral',
    model: 'mistral-small-latest',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    protocol: 'chat',
    console: 'https://console.mistral.ai/api-keys',
  },
  ollama: {
    name: 'Ollama',
    model: 'llama3.2',
    endpoint: 'http://127.0.0.1:11434/v1/chat/completions',
    protocol: 'chat',
    noKey: true,
  },
  device: {
    name: 'Browser AI',
    model: 'On this device',
    endpoint: '',
    protocol: 'device',
    noKey: true,
  },
  codex: {
    name: 'ChatGPT · Codex',
    model: 'Desktop sign-in',
    endpoint: '',
    protocol: 'codex',
    noKey: true,
  },
  chat: {
    name: 'My chat app',
    model: 'Copy and paste',
    endpoint: '',
    protocol: 'handoff',
    noKey: true,
  },
}
export const chatApps = [
  ['ChatGPT', 'https://chatgpt.com/'],
  ['Claude', 'https://claude.ai/new'],
  ['Gemini', 'https://gemini.google.com/app'],
  ['Grok', 'https://grok.com/'],
  ['Kimi', 'https://www.kimi.com/'],
  ['DeepSeek', 'https://chat.deepseek.com/'],
] as const
export interface Connection {
  provider: ProviderId
  model: string
  key: string
}
let session: Connection | undefined
export function currentConnection() {
  return session
}
export function setConnection(config?: Connection) {
  session = config
}

export function requestFor(config: Connection, prompt: string) {
  const { provider, model, key } = config
  const p = providers[provider]
  if (!p || !p.endpoint) throw new Error('Choose a supported provider.')
  if (!model.trim() || model.length > 160) throw new Error('Enter a model ID.')
  if (!p.noKey && !key.trim()) throw new Error('Enter an API key to connect.')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (p.protocol === 'anthropic') {
    headers['x-api-key'] = key.trim()
    headers['anthropic-version'] = '2023-06-01'
    if (!desktop) headers['anthropic-dangerous-direct-browser-access'] = 'true'
  } else if (!p.noKey) headers.Authorization = 'Bearer ' + key.trim()
  const data =
    p.protocol === 'responses'
      ? { model, input: prompt, store: false, max_output_tokens: 6000 }
      : { model, messages: [{ role: 'user', content: prompt }], max_tokens: 6000, stream: false }
  return { url: p.endpoint, headers, body: JSON.stringify(data) }
}

interface Reply {
  output_text?: string
  output?: { content?: { type?: string; text?: string }[] }[]
  content?: { type?: string; text?: string }[]
  choices?: { message?: { content?: string } }[]
}
export function decodeReply(data: unknown) {
  if (!data || typeof data !== 'object') throw new Error('The model returned an empty response.')
  const obj = data as Reply
  const str =
    obj.output_text ??
    obj.output
      ?.flatMap((o) => o.content ?? [])
      .map((c) => c.text ?? '')
      .join('') ??
    obj.content
      ?.filter((c) => c.type === 'text')
      .map((c) => c.text ?? '')
      .join('') ??
    obj.choices?.[0]?.message?.content
  if (typeof str !== 'string' || !str.trim())
    throw new Error('No text was returned. Try another model or a shorter note.')
  return str.trim()
}
export function statusError(status: number) {
  if (status === 401 || status === 403)
    return 'The provider declined access. Check your API key and model permissions.'
  if (status === 404) return 'That model or endpoint is unavailable. Check the model ID.'
  if (status === 402 || status === 429)
    return 'The provider reported a limit. Check usage and credits or try again later.'
  if (status === 400)
    return 'The model rejected this request. Try a shorter note or a different model.'
  return 'The provider returned an error (' + status + '). No changes were made.'
}
interface BrowserModel {
  availability(): Promise<string>
  create(options: {
    signal: AbortSignal
  }): Promise<{
    prompt: (prompt: string, options: { signal: AbortSignal }) => Promise<string>
    destroy: () => void
  }>
}
export const builtIn =
  typeof window !== 'undefined'
    ? (window as unknown as { LanguageModel?: BrowserModel }).LanguageModel
    : undefined

export async function complete(
  config: Connection,
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
  if (prompt.length > 55000) throw new Error('Choose a shorter passage, up to 50,000 characters.')
  if (signal.aborted) throw new DOMException('Canceled', 'AbortError')
  if (config.provider === 'device') {
    if (!builtIn || (await builtIn.availability()) !== 'available')
      throw new Error(
        'No local language model is installed in this browser. Choose another connection.',
      )
    const model = await builtIn.create({ signal })
    try {
      return await model.prompt(prompt, { signal })
    } finally {
      model.destroy()
    }
  }
  if (config.provider === 'codex') {
    if (!desktop) throw new Error('Use the desktop app for Codex.')
    const { invoke } = await import('@tauri-apps/api/core')
    const requestId = crypto.randomUUID()
    const stop = () => void invoke('stop_codex', { requestId })
    signal.addEventListener('abort', stop, { once: true })
    try {
      return await invoke<string>('ask_codex', { prompt, requestId })
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
  const { url, headers, body } = requestFor(config, prompt)
  if (desktop) {
    const { invoke } = await import('@tauri-apps/api/core')
    const reply = await invoke<{ status: number; body: string }>('ask_provider', {
      url,
      headers,
      body,
    })
    if (reply.status < 200 || reply.status >= 300) throw new Error(statusError(reply.status))
    return decodeReply(JSON.parse(reply.body))
  }
  let response: Response
  try {
    response = await fetch(url, {
      headers,
      method: 'POST',
      body,
      signal,
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    })
  } catch (e) {
    if (signal.aborted) throw e
    throw new Error(
      'Cannot reach ' +
        providers[config.provider].name +
        '. Check the connection or use Mininote desktop if the provider blocks browser requests.',
    )
  }
  if (!response.ok) throw new Error(statusError(response.status))
  return decodeReply(await response.json())
}
