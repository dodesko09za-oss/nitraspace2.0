export function parsePost(value) {
  let url
  try { url = new URL(value.trim()) } catch { return null }
  if (!['instagram.com', 'www.instagram.com'].includes(url.hostname) ||
      url.protocol !== 'https:' || url.username || url.password || url.port) return null
  const match = /^\/(?:[\w.]+\/)?(p|reel)\/([\w-]{1,64})\/?$/.exec(url.pathname)
  return match && { kind: match[1], post_code: match[2] }
}
export function postUrl(row) {
  return 'https://www.instagram.com/' + row.kind + '/' + row.post_code + '/'
}
