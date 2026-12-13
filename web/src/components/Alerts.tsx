import { useEffect, useState } from 'react'
import { useGame } from '../lib/game'
import { isNative } from '../lib/platform'
import { ALERT_LABELS, dismissOffer, enableAlerts, getPrefs, permission, setPrefs, shouldOffer, type AlertPermission, type AlertPrefs } from '../lib/alerts'
import { Card } from './ui'
import { Icon } from './Icon'

/**
 * The one-time "Turn on alerts" card on Home, iPhone app only. iOS asks once, ever, so the game asks first in its own
 * words and only shows the system prompt to a player who tapped Turn On. Shown after a few actions, when the player
 * knows what stamina and grow houses are.
 */
export function AlertsOffer({ ready }: { ready: boolean }) {
  const { session, toast } = useGame()
  const [show, setShow] = useState(false)
  useEffect(() => { if (ready) shouldOffer().then(setShow).catch(() => {}) }, [ready])
  if (!show) return null
  const turnOn = async () => {
    const r = await enableAlerts(session?.user.id)
    setShow(false)
    if (r === 'granted') toast('Alerts are on. Change them in Profile → Alerts.', 'ok')
  }
  return (
    <Card title={<><Icon name="bell" size={18} />Get alerts</>} className="alerts-offer">
      <div className="bd stack">
        <div className="small">Know when your stamina is full, a grow house fills up, your hustlers get back, or someone hits you, even with the game closed.</div>
        <div className="grid2">
          <button className="btn gold" onClick={turnOn}>Turn On</button>
          <button className="btn ghost" onClick={() => { dismissOffer(); setShow(false) }}>Not Now</button>
        </div>
      </div>
    </Card>
  )
}

/** Profile → Alerts: the system permission, then a switch for each kind. iPhone app only. */
export function AlertsCard() {
  const { session, toast } = useGame()
  const [perm, setPerm] = useState<AlertPermission | null>(null)
  const [prefs, setP] = useState<AlertPrefs>(getPrefs)
  useEffect(() => { permission().then(setPerm).catch(() => setPerm('unsupported')) }, [])
  if (!isNative || perm === null || perm === 'unsupported') return null
  const flip = (k: keyof AlertPrefs) => { const next = { ...prefs, [k]: !prefs[k] }; setP(next); setPrefs(next).catch(() => {}) }
  return (
    <Card title={<><Icon name="bell" size={18} />Alerts</>}>
      <div className="bd stack">
        {perm === 'granted' && ALERT_LABELS.map(({ k, l }) => (
          <label key={k} className="toggle alert-row"><input type="checkbox" checked={prefs[k]} onChange={() => flip(k)} />{l}</label>
        ))}
        {perm === 'prompt' && <>
          <div className="small muted">Alerts are off. Turn them on to hear about stamina, grow houses, hustlers and attacks with the game closed.</div>
          <button className="btn gold block" onClick={async () => {
            const r = await enableAlerts(session?.user.id)
            setPerm(r)
            if (r === 'denied') toast('Alerts are off for Thug Empire in iPhone Settings', 'bad')
          }}>Turn On Alerts</button>
        </>}
        {perm === 'denied' && <div className="small muted">Alerts are turned off for Thug Empire. Turn them on in the iPhone's Settings → Thug Empire → Notifications, then come back here.</div>}
      </div>
    </Card>
  )
}
