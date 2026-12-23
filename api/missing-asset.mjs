// vercel.json marks everything under /assets/ immutable, so a missing file has to say no-store.
export default function missingAsset(_req, res) {
  res.statusCode = 404
  res.setHeader('Cache-Control', 'no-store')
  res.end()
}
