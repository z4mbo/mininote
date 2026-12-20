import { createHash } from 'node:crypto'
import { put } from '@vercel/blob'

const requests = new Map()
function limited(address, now) {
  if (requests.size > 2000) for (const [ip, r] of requests) if (now > r.expires) requests.delete(ip)
  const bucket = requests.get(address)
  if (bucket && now < bucket.expires) return ++bucket.count > 8
  if (requests.size >= 5000) return true
  requests.set(address, { count: 1, expires: now + 60000 })
  return false
}

export function validAddress(input) {
  if (typeof input !== 'string') return null
  const email = input.trim().toLowerCase()
  if (email.length > 254 || !/^[^@\s<>]+@[^@\s<>.]+(?:\.[^@\s<>.]+)+$/.test(email)) return null
  return email
}

export default async function waitlist(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).end()
  }
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''))
    return res.status(415).end()
  if (req.headers.origin && req.headers.origin !== 'https://' + req.headers.host)
    return res.status(403).end()
  if (Number(req.headers['content-length'] ?? 0) > 2048) return res.status(413).end()
  const address = String(
    req.headers['x-vercel-forwarded-for'] ?? req.headers['x-real-ip'] ?? req.socket.remoteAddress,
  )
  if (limited(address, Date.now()))
    return res.status(429).json({ error: 'Please try again in a minute.' })
  const email = validAddress(req.body?.email)
  if (!email || req.body?.consent !== true)
    return res.status(400).json({ error: 'Enter an email address to join.' })
  if (req.body.website) return res.status(200).json({ ok: true })
  const id = createHash('sha256').update(email).digest('hex')
  try {
    await put(
      'early-access/' + id + '.json',
      JSON.stringify({
        email,
        requestedAt: new Date().toISOString(),
        interest: req.body.interest === 'ai' ? 'ai' : 'sync',
      }),
      {
        access: 'private',
        addRandomSuffix: false,
        allowOverwrite: false,
        contentType: 'application/json',
      },
    )
  } catch (e) {
    if (!/already exists|overwrite.*not allowed/i.test(String(e?.message)))
      return res
        .status(503)
        .json({ error: 'The list is temporarily unavailable. Please try again later.' })
  }
  return res.status(200).json({ ok: true })
}
