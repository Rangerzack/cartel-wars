import { useEffect, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { isNative, openExternal, RESUME_EVENT } from '../lib/platform'
import { olderThan } from '../lib/version'

/**
 * The iPhone app and the web share one live database, so a database change can leave an old app version behind.
 * On launch the app asks the server for the oldest version still allowed in (app_text min_ios_version, set by hand on
 * the live project when a release needs it) and stops an older one with "Update required". Empty = everyone's in.
 * The web always runs the latest build, and a failed check never locks anyone out.
 */
export function VersionGate({ children }: { children: ReactNode }) {
  const [block, setBlock] = useState<{ url: string } | null>(null)
  useEffect(() => {
    if (!isNative) return
    let live = true
    const check = async () => {
      try {
        const [{ App }, gate] = await Promise.all([import('@capacitor/app'), api.clientGate()])
        if (!gate.min_ios_version) { if (live) setBlock(null); return }
        const info = await App.getInfo()
        if (live) setBlock(olderThan(info.version, gate.min_ios_version) ? { url: gate.ios_store_url || 'https://apps.apple.com/' } : null)
      } catch { /* offline or an old database: let them in */ }
    }
    check()
    const onResume = () => { check() }
    window.addEventListener(RESUME_EVENT, onResume)
    return () => { live = false; window.removeEventListener(RESUME_EVENT, onResume) }
  }, [])
  if (!block) return <>{children}</>
  return (
    <div className="auth">
      <div className="logo"><h1>Thug Empire</h1></div>
      <div className="card">
        <div className="hd"><span>Update required</span></div>
        <div className="bd stack">
          <div className="small muted">This version of Thug Empire is too old to play. Update it from the App Store to get back in the city.</div>
          <button className="btn gold block" onClick={() => { void openExternal(block.url) }}>Open the App Store</button>
        </div>
      </div>
    </div>
  )
}
