export default function info(_req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({ mode: 'cloud', billing: 'off', access: 'invite', version: 1 })
}
