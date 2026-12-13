// push-send: delivers one alert to a player's iPhones through Apple's push service (APNs). The _push() function in
// 20261213000030_app_store_prep calls it through pg_net with a shared secret in x-push-secret instead of a user JWT,
// so it's deployed with --no-verify-jwt. Body: { title, body, url, kind, tokens: [{ token, env }] }.
// Tokens Apple says are dead (uninstalled app, wrong app) are deleted from push_devices.
//
// The shared secret is app_text push_secret, which the function reads itself with the service key (so nobody has to
// copy it anywhere). Secrets to set (Dashboard → Edge Functions → Secrets; steps in docs/ops.md → Push alerts):
//   APNS_KEY_ID    the Key ID of the APNs key (developer.apple.com → Keys)
//   APNS_TEAM_ID   your Apple Developer Team ID
//   APNS_KEY_P8    the AuthKey_XXXX.p8 file's text, or that text base64 on one line
//   APNS_TOPIC     optional; the bundle id, io.github.rangerzack.thugempire by default
import { createClient } from 'jsr:@supabase/supabase-js@2'

type Target = { token: string; env: 'production' | 'sandbox' }
type Payload = { title?: string; body?: string; url?: string; kind?: string; tokens?: Target[] }

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// Compares every byte, so the response time doesn't give away how much of a guess was right.
function sameSecret(given: string, want: string): boolean {
  const a = new TextEncoder().encode(given), b = new TextEncoder().encode(want)
  let diff = a.length ^ b.length
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0)
  return diff === 0
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const b64urlText = (s: string) => b64url(new TextEncoder().encode(s))

function pemBody(raw: string): Uint8Array {
  let text = raw.trim()
  if (!text.includes('BEGIN')) text = atob(text.replace(/\s+/g, ''))     // stored base64 of the whole file
  const body = text.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '')
  return Uint8Array.from(atob(body), c => c.charCodeAt(0))
}

// APNs accepts a provider token for up to an hour and refuses one refreshed more than every 20 minutes; reuse it 40.
let cached: { jwt: string; at: number } | null = null
async function providerToken(): Promise<string> {
  if (cached && Date.now() - cached.at < 40 * 60_000) return cached.jwt
  const keyId = Deno.env.get('APNS_KEY_ID') ?? '', team = Deno.env.get('APNS_TEAM_ID') ?? '', p8 = Deno.env.get('APNS_KEY_P8') ?? ''
  if (!keyId || !team || !p8) throw new Error('APNS_KEY_ID, APNS_TEAM_ID or APNS_KEY_P8 is not set')
  const key = await crypto.subtle.importKey('pkcs8', pemBody(p8), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
  const head = b64urlText(JSON.stringify({ alg: 'ES256', kid: keyId }))
  const claims = b64urlText(JSON.stringify({ iss: team, iat: Math.floor(Date.now() / 1000) }))
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${claims}`)))
  cached = { jwt: `${head}.${claims}.${b64url(sig)}`, at: Date.now() }
  return cached.jwt
}

const db = () => createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false } })

// app_text push_secret, read once per instance (a wrong guess re-reads it, so a changed secret is picked up)
let secret: string | null = null
async function pushSecret(fresh = false): Promise<string> {
  if (secret && !fresh) return secret
  const { data } = await db().from('app_text').select('value').eq('key', 'push_secret').maybeSingle()
  secret = (data?.value as string | undefined) ?? ''
  return secret
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  const given = req.headers.get('x-push-secret') ?? ''
  let want = await pushSecret()
  if (want && !sameSecret(given, want)) want = await pushSecret(true)
  if (!want || !sameSecret(given, want)) return json(401, { error: 'bad secret' })

  let p: Payload
  try { p = await req.json() } catch { return json(400, { error: 'bad json' }) }
  const targets = (p.tokens ?? []).filter(t => typeof t?.token === 'string' && /^[0-9a-f]{32,200}$/.test(t.token)).slice(0, 5)
  if (!targets.length) return json(200, { sent: 0 })

  let jwt: string
  try { jwt = await providerToken() } catch (e) { return json(500, { error: e instanceof Error ? e.message : String(e) }) }
  const topic = Deno.env.get('APNS_TOPIC') || 'io.github.rangerzack.thugempire'
  const payload = JSON.stringify({
    aps: { alert: { title: String(p.title ?? 'Thug Empire').slice(0, 80), body: String(p.body ?? '').slice(0, 180) }, sound: 'default' },
    url: typeof p.url === 'string' && p.url.startsWith('/') ? p.url : '/',
    kind: p.kind ?? '',
  })

  const dead: string[] = []
  const results = await Promise.all(targets.map(async t => {
    const host = t.env === 'sandbox' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'
    try {
      const res = await fetch(`https://${host}/3/device/${t.token}`, {
        method: 'POST',
        headers: { authorization: `bearer ${jwt}`, 'apns-topic': topic, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json' },
        body: payload,
      })
      if (res.ok) return { ok: true }
      const why = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? String(res.status)
      if (res.status === 410 || why === 'BadDeviceToken' || why === 'DeviceTokenNotForTopic' || why === 'Unregistered') dead.push(t.token)
      if (why === 'ExpiredProviderToken' || why === 'InvalidProviderToken') cached = null
      return { ok: false, why }
    } catch (e) {
      return { ok: false, why: e instanceof Error ? e.message : String(e) }
    }
  }))

  if (dead.length) {
    await db().from('push_devices').delete().in('token', dead)
  }
  return json(200, { sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).map(r => r.why), removed: dead.length })
})
