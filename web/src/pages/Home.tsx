import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Glyph, Icon } from '../components/Icon'
import { api } from '../lib/api'
import type { ActivityItem, FightLog } from '../lib/types'
import { useGame, useMe } from '../lib/game'
import { ago, money, num } from '../lib/format'
import { Card, RowLink, Stat } from '../components/ui'
import { Ribbons } from '../components/Ribbons'
import { GettingStarted } from '../components/GettingStarted'
import { features } from '../lib/features'
import { ActivityRow } from '../components/Activity'
import { HomePath } from '../components/Path'
import { DailyDrop } from '../components/DailyDrop'
import { NextUp } from '../components/NextUp'
import { Marcus } from '../components/Marcus'
import { gateOf, isLocked, LOCK_LINE } from '../lib/gate'
import { AlertsOffer } from '../components/Alerts'

type Tile = { to: string; ic: ReactNode; l: string; cls?: string; badge?: { n: number; tone: 'red' | 'gold'; label: string } }
const T = 26   // a quick tile's icon size

export default function Home() {
  const me = useMe()
  const off = me.power.offense, def = me.power.defense
  const { refresh, catalog, toast } = useGame()
  const heatRed = me.heat_red ?? catalog?.config.heat_red ?? 75
  const [fights, setFights] = useState<FightLog[]>([])
  useEffect(() => { api.fights(3).then(setFights).catch(() => {}) }, [me.fights_won, me.fights_lost])
  // "While you were away": unseen activity, until the player clears it or opens the Activity page
  const unread = me.unread_activity ?? 0
  const [fetched, setAway] = useState<ActivityItem[]>([])
  useEffect(() => {
    if (unread) api.activity(20).then(l => setAway(l.filter(a => !a.seen))).catch(() => setAway([]))
  }, [unread])
  const away = unread ? fetched : []
  const clearAway = () => { setAway([]); api.activitySeen().then(() => refresh()).catch(() => {}) }

  // The places with no tab, one tap from Home (P2-4). The counts the old rows spelled out ride along as badges.
  const crewWaiting = (me.crew?.applications ?? 0) + (me.crew?.invites ?? 0)
  const stripes = me.ribbons.length
  const hoodReady = me.home?.ready_cash ?? 0
  const tiles: Tile[] = [
    // Season 1: your hood first, with what's waiting in it
    ...(me.season && me.home ? [{ to: '/territory?focus=hood', ic: <Icon name="hood" size={T} />, l: 'Your Hood', cls: 'gold',
      badge: hoodReady ? { n: Math.min(99, Math.round(hoodReady / 1000)) || 1, tone: 'gold' as const, label: `${money(hoodReady)} waiting` } : undefined } as Tile] : []),
    { to: '/items', ic: <Icon name="pack" size={T} />, l: 'Items' },
    { to: me.crew ? `/crew/${me.crew.id}` : '/crew', ic: me.crew ? <Glyph e={me.crew.emblem} size={T} /> : <Icon name="flag" size={T} />, l: me.crew?.name ?? 'Crew',
      badge: crewWaiting ? { n: crewWaiting, tone: 'red', label: `${crewWaiting} waiting on you` } : undefined },
    { to: me.cartel ? `/cartel/${me.cartel.id}` : '/cartel', ic: <Icon name="users" size={T} />, l: 'Cartel' },
    { to: '/territory', ic: <Icon name="map" size={T} />, l: 'Territory' },
    { to: '/casino', ic: <Icon name="dice" size={T} />, l: 'Casino' },
    features.forum ? { to: '/forum', ic: <Icon name="horn" size={T} />, l: 'Forum' } : { to: '/fight?tab=top', ic: <Icon name="trophy" size={T} />, l: 'Top Users' },
    { to: '/activity', ic: <Icon name="news" size={T} />, l: 'Activity', badge: unread ? { n: unread, tone: 'red', label: `${unread} new` } : undefined },
    { to: '/accolades', ic: <Icon name="award" size={T} />, l: 'Accolades', badge: stripes ? { n: stripes, tone: 'gold', label: `${stripes} stripe${stripes > 1 ? 's' : ''} this week` } : undefined },
    { to: '/store', ic: <Icon name="store" size={T} />, l: 'Store' },
  ]

  return (
    <div className="page">
      {/* what needs you now (jail, the hospital, crates, trips back, full houses), then a new player's next step: both
          above the stats, so the first thing to do is the first thing on screen (Phase 3) */}
      <NextUp />
      {/* iPhone app: ask about alerts once, after a few actions, when stamina and grow houses mean something */}
      <AlertsOffer ready={me.actions_done >= 3} />
      {/* Season 1: Marcus and the mission you're on replace the checklist; the checklist stays for a world between seasons */}
      {me.season ? <Marcus /> : <GettingStarted me={me} />}
      {/* back after a while: the latest three things that happened to you come before the stats (Phase 5) */}
      {away.length > 0 && (
        <Card title="While you were away" className="away" right={<button className="btn sm ghost" onClick={clearAway}>Clear</button>}>
          {away.slice(0, 3).map(a => <ActivityRow key={a.id} a={a} fresh />)}
          <RowLink to="/activity" className="more">
            <div className="grow small muted">{away.length > 3 ? `${away.length - 3} more · ` : ''}See all activity</div><span className="chev">›</span>
          </RowLink>
        </Card>
      )}

      {/* Cash and diamonds are already in the top bar (P3-19); Storage replaces the old Storage card and opens Economy, where Expand is */}
      <div className="grid3">
        <Stat k="Heat" icon="flame" iconCls="red" v={`${num(me.heat)}/${num(me.heat_max)}`} cls={me.heat >= heatRed ? 'red' : ''} />
        <Stat k="Bank" icon="bank" iconCls="gold" v={money(me.bank)} />
        <Stat k="Reputation" icon="star" iconCls="dia" v={num(me.reputation)} />
        <Stat k="Attack" v={off.att} />
        <Stat k="Defense" v={def.def} />
        <Link to="/economy" className="stat-link"><Stat k="Storage" v={`${num(me.storage_used)}/${num(me.storage_cap)}`} /></Link>
      </div>

      <nav className="quick" aria-label="More places">
        {tiles.map(t => isLocked(me, gateOf(t.to)) ? (
          <a key={t.l} href={t.to} className="locked" aria-label={`${t.l}, locked`} onClick={e => { e.preventDefault(); toast(LOCK_LINE, 'bad') }}>
            <span className="ico"><span className="ic">{t.ic}</span><span className="tbadge lock" aria-hidden><Icon name="lock" size={9} stroke={2.4} /></span></span>
            <span className="lbl">{t.l}</span>
          </a>
        ) : (
          <Link key={t.l} to={t.to} className={t.cls} aria-label={t.badge ? `${t.l}, ${t.badge.label}` : undefined}>
            <span className="ico">{t.ic}{t.badge && <span className={`tbadge ${t.badge.tone}`}>{t.badge.n > 99 ? '99+' : t.badge.n}</span>}</span>
            <span className="lbl">{t.l}</span>
          </Link>
        ))}
      </nav>


      <HomePath />

      {me.ribbons.length > 0 && <Ribbons list={me.ribbons} />}

      <DailyDrop compact />

      {fights.length > 0 && (
        <Card title="Latest fights" right={<small className="tabular">{me.fights_won}W · {me.fights_lost}L · <Link to="/fight?tab=log" className="hd-link">all ›</Link></small>}>
          {fights.map(f => {
            const otherId = f.i_attacked ? f.defender_id : f.attacker_id
            // a player who deleted their account has no profile to open
            const other = otherId ? (f.i_attacked ? f.defender : f.attacker) : <span className="muted">Deleted player</span>
            const body = <>
              <span className={`ico ${f.won ? 'gold' : 'red'}`}><Icon name={f.won ? 'trophy' : 'skull'} size={18} /></span>
              <div className="grow"><div className="t">{f.i_attacked ? <>You attacked {other}</> : <>{other} attacked you</>}</div><div className="s">{f.won ? 'won' : 'lost'} · {ago(f.at)}</div></div>
              {f.cash === 0 ? <span className="tabular muted">$0</span> : <b className={`tabular ${f.won ? 'gold' : 'red'}`}>{f.won ? '+' : '−'}{money(f.cash)}</b>}
            </>
            return otherId ? <RowLink key={f.id} to={`/player/${otherId}`}>{body}</RowLink> : <div key={f.id} className="row">{body}</div>
          })}
        </Card>
      )}
    </div>
  )
}
