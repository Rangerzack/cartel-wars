import { isNative } from './platform'
import { api } from './api'
import type { Catalog, Me } from './types'
import { money } from './format'

/**
 * Alerts on the iPhone: notifications that reach the player with the app closed. iOS app only; the web build never
 * loads either plugin.
 *
 *  - Local alerts are planned on the phone from the last `me` the app saw: stamina full, a grow house full, hustlers
 *    back, out of jail or the hospital. Every new `me` re-plans them, so a refill or a collect moves or drops them.
 *  - Push alerts come from the server (push_devices, the push-send edge function, 20261213000030_app_store_prep) for
 *    things other players do while you're away: an attack, your crew's turf hit, a sale, a direct message.
 *
 * One iOS permission covers both. The player turns each kind on or off in Profile → Alerts; push kinds are saved with
 * the device on the server, which reads them before it sends anything.
 */
export type LocalKind = 'stamina' | 'grow' | 'hustlers' | 'release'
export type PushKind = 'attacks' | 'crew' | 'market' | 'dms'
export type AlertKind = LocalKind | PushKind
export type AlertPrefs = Record<AlertKind, boolean>

export const ALERT_LABELS: { k: AlertKind; l: string }[] = [
  { k: 'stamina', l: 'Stamina is full' },
  { k: 'grow', l: 'A grow house is full' },
  { k: 'hustlers', l: 'Hustlers are back' },
  { k: 'release', l: 'Out of jail or the hospital' },
  { k: 'attacks', l: 'Someone hit you' },
  { k: 'crew', l: 'Crew news: turf hits, crew fights, applications' },
  { k: 'market', l: 'Someone bought your product' },
  { k: 'dms', l: 'New direct messages' },
]
const PUSH_KINDS: PushKind[] = ['attacks', 'crew', 'market', 'dms']
const DEFAULTS: AlertPrefs = { stamina: true, grow: true, hustlers: true, release: true, attacks: true, crew: true, market: true, dms: true }

const PREFS_KEY = 'te.alerts'
const ASKED_KEY = 'te.alerts.asked'
const TOKEN_KEY = 'te.alerts.token'

const read = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v) } catch { /* private mode */ } }

export function getPrefs(): AlertPrefs {
  try { return { ...DEFAULTS, ...JSON.parse(read(PREFS_KEY) ?? '{}') } } catch { return { ...DEFAULTS } }
}
export async function setPrefs(p: AlertPrefs) {
  write(PREFS_KEY, JSON.stringify(p))
  const tok = read(TOKEN_KEY)
  if (tok) await api.registerPush(tok, pushEnv, pushPrefs(p)).catch(() => {})
  lastPlan = null   // re-plan with the new switches on the next `me`
}
const pushPrefs = (p: AlertPrefs) => Object.fromEntries(PUSH_KINDS.map(k => [k, p[k]])) as Record<PushKind, boolean>

/** TestFlight and App Store builds talk to Apple's production push service; a debug build from Xcode, to the sandbox. */
const pushEnv: 'production' | 'sandbox' = import.meta.env.DEV ? 'sandbox' : 'production'

export type AlertPermission = 'granted' | 'denied' | 'prompt' | 'unsupported'

type Local = typeof import('@capacitor/local-notifications')
type Push = typeof import('@capacitor/push-notifications')
let localP: Promise<Local> | null = null
let pushP: Promise<Push> | null = null
const local = () => (localP ??= import('@capacitor/local-notifications'))
const push = () => (pushP ??= import('@capacitor/push-notifications'))

export async function permission(): Promise<AlertPermission> {
  if (!isNative) return 'unsupported'
  try {
    const { LocalNotifications } = await local()
    const r = await LocalNotifications.checkPermissions()
    return r.display === 'granted' ? 'granted' : r.display === 'denied' ? 'denied' : 'prompt'
  } catch { return 'unsupported' }
}

/** Ask iOS (the one system prompt), then register for push. Resolves to what the player chose. */
export async function enableAlerts(uid: string | undefined): Promise<AlertPermission> {
  if (!isNative) return 'unsupported'
  write(ASKED_KEY, '1')
  try {
    const { PushNotifications } = await push()
    const r = await PushNotifications.requestPermissions()
    if (r.receive !== 'granted') return r.receive === 'denied' ? 'denied' : 'prompt'
    if (uid) await startPush(uid)
    lastPlan = null
    return 'granted'
  } catch { return 'unsupported' }
}

/** Whether to show the one-time "Turn on alerts" card: iOS, never asked, and the system hasn't been asked either. */
export async function shouldOffer(): Promise<boolean> {
  if (!isNative || read(ASKED_KEY)) return false
  return (await permission()) === 'prompt'
}
export const dismissOffer = () => write(ASKED_KEY, '1')

/** Where a tapped alert should land; App listens and routes there. */
export const OPEN_EVENT = 'te:open'
const openUrl = (url: unknown) => { if (typeof url === 'string' && url.startsWith('/')) window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: url })) }

let listening = false
/** Listeners for taps on either kind of alert, once per launch. */
export async function listenForTaps() {
  if (!isNative || listening) return
  listening = true
  try {
    const [{ LocalNotifications }, { PushNotifications }] = await Promise.all([local(), push()])
    await LocalNotifications.addListener('localNotificationActionPerformed', a => openUrl(a.notification.extra?.url))
    await PushNotifications.addListener('pushNotificationActionPerformed', a => openUrl((a.notification.data as { url?: string } | undefined)?.url))
  } catch { /* plugin missing: taps just open the app */ }
}

let pushUid: string | null = null
/** Register this phone for push under the signed-in player. Does nothing until the player has said yes to alerts. */
export async function startPush(uid: string) {
  if (!isNative || (await permission()) !== 'granted') return
  pushUid = uid
  try {
    const { PushNotifications } = await push()
    await PushNotifications.removeAllListeners()
    await PushNotifications.addListener('registration', t => {
      write(TOKEN_KEY, t.value)
      if (pushUid) api.registerPush(t.value, pushEnv, pushPrefs(getPrefs())).catch(() => {})
    })
    await PushNotifications.addListener('pushNotificationActionPerformed', a => openUrl((a.notification.data as { url?: string } | undefined)?.url))
    await PushNotifications.register()
  } catch { /* no push this launch; local alerts still work */ }
}

/** Signing out: this phone stops getting that player's pushes, and the planned local alerts go. */
export async function stopAlerts() {
  if (!isNative) return
  pushUid = null
  const tok = read(TOKEN_KEY)
  if (tok) await api.unregisterPush(tok).catch(() => {})
  write(TOKEN_KEY, null)
  lastPlan = null
  try {
    const { LocalNotifications } = await local()
    const pending = await LocalNotifications.getPending()
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) })
  } catch { /* nothing planned */ }
}

// ---------------------------------------------------------------------------------------------------------------
// Planning the local alerts
// ---------------------------------------------------------------------------------------------------------------
export interface Planned { id: number; kind: LocalKind; at: number; title: string; body: string; url: string }

/** Ids 101–120 are ours; every plan replaces them all. */
const ID = { stamina: 101, release: 102, hospital: 103, hustlers: 104, grow: 110 } as const

/**
 * The local alerts `me` calls for, in phone time. Server deadlines become phone time by measuring from server_time and
 * when `me` arrived (meAt), so a phone clock that's off doesn't move them. Pure: tested without a phone.
 */
export function planAlerts(me: Me, meAt: number, cfg: Catalog['config'], prefs: AlertPrefs, now = Date.now()): Planned[] {
  const server = Date.parse(me.server_time)
  if (!Number.isFinite(server)) return []
  const local = (t: number) => meAt + (t - server)
  const out: Planned[] = []
  const add = (p: Planned) => { if (prefs[p.kind] && Number.isFinite(p.at) && p.at > now + 30_000) out.push(p) }
  const minutes = (k: string, d: number) => (cfg[k] ?? d) * 60_000

  if (me.stamina < me.stamina_max && !me.jailed) {
    const amt = Math.max(1, cfg.stamina_regen_amount ?? 2)
    const ticks = Math.ceil((me.stamina_max - me.stamina) / amt)
    const at = local(Date.parse(me.next_tick) + (ticks - 1) * minutes('stamina_regen_minutes', 10))
    add({ id: ID.stamina, kind: 'stamina', at, title: 'Stamina is full', body: `${me.stamina_max} stamina ready. Time to put it to work.`, url: '/actions' })
  }
  if (me.jailed && me.jail_until) {
    add({ id: ID.release, kind: 'release', at: local(Date.parse(me.jail_until)), title: "You're out of jail", body: 'Back on the street. Watch your heat.', url: '/' })
  }
  if (me.hospital) {
    const outAt = me.hospital_out_at ?? 20
    const amt = Math.max(1, cfg.health_regen_amount ?? 10)
    const ticks = Math.max(1, Math.ceil((outAt - me.health) / amt))
    const at = local(Date.parse(me.health_next) + (ticks - 1) * minutes('health_regen_minutes', 5))
    add({ id: ID.hospital, kind: 'release', at, title: "You're out of the hospital", body: 'Patched up and back in the game.', url: '/fight' })
  }
  const trips = me.hustlers.filter(h => !h.back)
  if (trips.length) {
    const last = Math.max(...trips.map(h => Date.parse(h.returns_at)))
    const cash = trips.reduce((s, h) => s + h.cash_due, 0)
    add({ id: ID.hustlers, kind: 'hustlers', at: local(last), title: 'Your hustlers are back', body: `They're holding ${money(cash)}. Collect it.`, url: '/economy' })
  }
  me.grow_houses.forEach((g, i) => {
    if (!g.running || g.rate <= 0 || g.produced >= g.cap || i > 9) return
    const at = meAt + ((g.cap - g.produced) / g.rate) * 3_600_000
    const name = g.commodity.charAt(0).toUpperCase() + g.commodity.slice(1)
    add({ id: ID.grow + i, kind: 'grow', at, title: `${name} house is full`, body: "It's stopped producing. Collect it so it keeps going.", url: '/economy' })
  })
  return out
}

let lastPlan: string | null = null
/** Replace the planned local alerts with what this `me` calls for. Skips the plugin when nothing changed. */
export async function scheduleAlerts(me: Me, meAt: number, cfg: Catalog['config']) {
  if (!isNative) return
  const plan = planAlerts(me, meAt, cfg, getPrefs())
  // alerts a minute apart are the same alert: don't churn the plugin on every poll
  const key = JSON.stringify(plan.map(p => [p.id, Math.round(p.at / 60_000)]))
  if (key === lastPlan) return
  if ((await permission()) !== 'granted') return
  lastPlan = key
  try {
    const { LocalNotifications } = await local()
    const ids = Array.from({ length: 20 }, (_, i) => ({ id: 101 + i }))
    await LocalNotifications.cancel({ notifications: ids })
    if (plan.length) await LocalNotifications.schedule({
      notifications: plan.map(p => ({ id: p.id, title: p.title, body: p.body, schedule: { at: new Date(p.at), allowWhileIdle: true }, extra: { url: p.url } })),
    })
  } catch { lastPlan = null }
}
