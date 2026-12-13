import { useEffect, useState, type ReactNode } from 'react'
import { registerPlugin } from '@capacitor/core'
import { isNative } from '../lib/platform'

type AgeStatus = 'adult' | 'minor' | 'declined' | 'unknown' | 'unavailable'
/** The app's own native plugin (AgeRangePlugin in ios/App/App/AppDelegate.swift): Apple's Declared Age Range API. */
const AgeRange = registerPlugin<{ check(o: { gate: number }): Promise<{ status: AgeStatus }> }>('AgeRange')
const KEY = 'te.age'

/**
 * Thug Empire is for players 18 and over. In the iPhone app, the first launch asks iOS for the person's age range
 * (Apple's Declared Age Range API, iOS 26+). A shared range under 18 stops the app here, and stays stopped on this
 * phone. Anything else (an adult, a decline, an older iOS, an error) goes on to sign-in, where new players also confirm
 * they're 18 or older. The web build skips this; there the sign-up confirmation is the check.
 */
export function AgeGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'ok' | 'minor'>(() => {
    if (!isNative) return 'ok'
    try {
      const v = localStorage.getItem(KEY)
      return v === 'minor' ? 'minor' : v ? 'ok' : 'checking'
    } catch { return 'checking' }
  })
  useEffect(() => {
    if (state !== 'checking') return
    let live = true
    AgeRange.check({ gate: 18 })
      .then(({ status }) => {
        try { localStorage.setItem(KEY, status === 'minor' ? 'minor' : 'checked') } catch { /* private mode */ }
        if (live) setState(status === 'minor' ? 'minor' : 'ok')
      })
      .catch(() => { if (live) setState('ok') })   // plugin missing (an older build): sign-up's confirmation still applies
    return () => { live = false }
  }, [state])
  if (state === 'ok') return <>{children}</>
  if (state === 'checking') return <div className="app"><div className="empty"><span className="spin" role="status" aria-label="Loading" /></div></div>
  return (
    <div className="auth">
      <div className="logo"><h1>Thug Empire</h1></div>
      <div className="card">
        <div className="hd"><span>18 and over only</span></div>
        <div className="bd stack">
          <div className="small muted">Thug Empire is a game for players 18 and over, and this iPhone's account shares an age under 18. The game isn't available on this device.</div>
        </div>
      </div>
    </div>
  )
}
