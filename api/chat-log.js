const events = new Map([
  ['preference_girl', ['INFO', 9]], ['preference_guy', ['INFO', 9]],
  ['preference_random', ['INFO', 9]], ['match_connected', ['INFO', 9]],
  ['pairing_failed', ['WARN', 13]], ['message_delivery_failed', ['WARN', 13]]
])
const origins = new Set(['https://www.nitraspace.sk', 'https://nitraspace.sk'])

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end()
  if (!origins.has(req.headers.origin)) return res.status(403).end()
  const event = req.body?.event
  const severity = events.get(event)
  if (!severity) return res.status(400).end()
  try {
    const response = await fetch('https://eu.i.posthog.com/i/v1/logs', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + (process.env.POSTHOG_PROJECT_TOKEN || 'phc_xZkSEo9MuroG9vn9GYaXdit2sXUjNkGL98BPi5TdyWuZ'),
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({resourceLogs: [{
        resource: {attributes: [{key:'service.name', value:{stringValue:'nitra-space-chat'}}]},
        scopeLogs: [{scope:{name:'nitra-space'}, logRecords:[{
          timeUnixNano: String(BigInt(Date.now()) * 1000000n),
          severityText: severity[0],
          severityNumber: severity[1],
          body: {stringValue:event}
        }]}]
      }]})
    })
    return res.status(response.ok ? 204 : 502).end()
  } catch {
    return res.status(502).end()
  }
}
