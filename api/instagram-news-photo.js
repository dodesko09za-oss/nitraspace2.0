const cdnHost = /(?:^|\.)(?:cdninstagram\.com|fbcdn\.net)$/
const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
const maxBytes = 10 * 1024 * 1024

async function fetchPhoto(kind, code) {
  const post = 'https://www.instagram.com/' + kind + '/' + code + '/'
  let url = new URL(post + 'media/?size=l')
  const signal = AbortSignal.timeout(10000)
  for (let hop = 0; hop < 5; hop++) {
    const response = await fetch(url, {redirect:'manual', signal})
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location')
      await response.body?.cancel()
      if (!location) break
      const next = new URL(location, url)
      if (next.protocol !== 'https:' || next.port || next.username || next.password || !cdnHost.test(next.hostname)) break
      url = next
      continue
    }
    const type = response.headers.get('content-type')?.split(';')[0]
    if (!response.ok || !imageTypes.has(type) || Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel()
      break
    }
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > maxBytes) throw Error('Image too large')
      chunks.push(chunk)
    }
    if (size) return {type, bytes:Buffer.concat(chunks)}
    break
  }
  throw Error('Photo unavailable')
}

export default async function newsPhoto(req, res) {
  if (req.method !== 'GET') {res.writeHead(405, {Allow:'GET'});return res.end()}
  const params = new URL(req.url, 'http://localhost').searchParams
  const kind = params.get('kind'), code = params.get('post')
  if (!['p','reel'].includes(kind) || !/^[\w-]{1,64}$/.test(code || '')) {res.writeHead(400);return res.end()}
  try {
    const {type, bytes} = await fetchPhoto(kind, code)
    res.writeHead(200, {'Content-Type':type, 'X-Content-Type-Options':'nosniff', 'Cache-Control':'public, max-age=900, s-maxage=3600'})
    res.end(bytes)
  } catch {
    res.writeHead(502, {'Cache-Control':'no-store'})
    res.end()
  }
}
