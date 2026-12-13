import { supabase } from './supabase'
import type {
  ActionResult, ActivityItem, RecentFind, DropResult, RecentDrop, ComboMeta, SetupCombos, ThugRow, CartelDetail, CartelSummary, Catalog, Conversation, CrewDetail, CrewFightResult, CrewSummary, FightLog, FightPreview, FightResult, Territory, BlockDetail, AttackBlockResult, LedgerEntry, Path,
  Accolades, FighterList, FighterSort, FighterStatus, Market, Me, Message, PlayerSummary, PublicPlayer, SetupKind, TerritoryLog, TopUsers,
  BannedWord, BlockedPlayer, ContentReason, ModAction, ModLogEntry, ModQueueItem, ReportReason, WordMatch,
  ForumCategories, ForumCategory, ForumList, ForumThread,
  BlackjackState, CasinoHistory, CrapsBetKind, CrapsRoll, CrapsState, PokerState, PokerTableInfo, RouletteBet, RouletteResult, SlotsResult,
  HomeHood, HoodFight, MissionsState, MissionClaim, SeasonRow, SeasonBoard, ClientGate, FeatureSwitch,
} from './types'

export class GameError extends Error {}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new GameError(error.message)
  return data as T
}

export const api = {
  // state
  me: () => rpc<Me>('get_me'),
  ensureProfile: (wanted?: string) => rpc<Me>('ensure_profile', { wanted: wanted ?? null }),
  checkName: (nm: string) => rpc<{ ok: boolean; why: string | null }>('check_name', { nm }),
  chooseName: (nm: string) => rpc<{ name: string }>('choose_name', { nm }),

  // moderation
  reportProfile: (target: string, reason: ReportReason, note: string) => rpc<{ id: number }>('report_profile', { target, reason, note }),
  deleteAccount: (confirm: string) => rpc<{ deleted: true }>('delete_account', { confirm }),
  reportMessage: (mid: number, reason: ContentReason, note: string) => rpc<{ id: number }>('report_message', { mid, reason, note }),
  reportForum: (kind: 'thread' | 'post', id: number, reason: ContentReason, note: string) => rpc<{ id: number }>('report_forum', { kind, id, reason, note }),
  modQueue: () => rpc<ModQueueItem[]>('mod_queue'),
  /** ref: the message, reply or thread id for delete_message / delete_post / delete_thread. */
  modAction: (target: string, action: ModAction, ref?: number) => rpc<{ action: ModAction; old: string | null; new: string | null; reports: number }>('mod_action', { target, action, ref: ref ?? null }),
  modLog: (limit_n = 50) => rpc<ModLogEntry[]>('mod_log_list', { limit_n }),
  modWords: (action: 'list' | 'add' | 'remove' | 'chat' = 'list', word?: string, how: WordMatch = 'word', chat = true) => rpc<BannedWord[]>('mod_words', { action, word: word ?? null, how, chat }),
  blockPlayer: (target: string) => rpc<{ blocked: true }>('block_player', { target }),
  unblockPlayer: (target: string) => rpc<{ blocked: false }>('unblock_player', { target }),
  blockedList: () => rpc<BlockedPlayer[]>('blocked_list'),
  catalog: () => rpc<Catalog>('get_catalog'),
  updateProfile: (avatar: string | null, bio: string | null) => rpc<{ ok: boolean }>('update_profile', { avatar, bio }),

  // actions
  doAction: (action_id: number) => rpc<ActionResult>('do_action', { action_id }),
  recentFinds: (limit_n = 8) => rpc<RecentFind[]>('recent_finds', { limit_n }),
  findThugs: () => rpc<ThugRow[]>('find_thugs'),
  subscribeDrop: () => rpc<{ crates: number }>('subscribe_drop'),
  unsubscribeDrop: () => rpc<{ crates: number }>('unsubscribe_drop'),
  openCrate: () => rpc<DropResult>('open_crate'),
  recentDrops: (limit_n = 5) => rpc<RecentDrop[]>('recent_drops', { limit_n }),

  // fights
  attack: (target: string) => rpc<FightResult>('attack', { target }),
  fightPreview: (target: string) => rpc<FightPreview>('fight_preview', { target }),
  fights: (limit_n = 30) => rpc<FightLog[]>('get_fights', { limit_n }),
  setCombo: (s: SetupKind, combo: string | null) => rpc<{ setup: SetupKind; active: SetupCombos['active'] }>('set_combo', { s, combo }),
  comboMeta: () => rpc<ComboMeta>('combo_meta'),
  player: (pid: string) => rpc<PublicPlayer>('get_player', { pid }),
  findPlayers: (q = '', limit_n = 40) => rpc<PlayerSummary[]>('find_players', { q, limit_n }),
  findFighters: (q: string, status: FighterStatus, sort: FighterSort, limit_n = 50) =>
    rpc<FighterList>('find_fighters', { q, status, sort, limit_n }),
  topUsers: () => rpc<TopUsers>('top_users'),
  accolades: () => rpc<Accolades>('get_accolades'),

  // services
  hospitalCheckout: () => rpc<{ cost: number; gain: number }>('hospital_checkout'),
  buyHealth: (points: number) => rpc<{ cost: number; gain: number; health: number }>('buy_health', { points }),
  choosePath: (p: Path) => rpc<{ path: Path; diamonds: number }>('choose_path', { p }),
  bribePolice: (points: number) => rpc<{ cost: number; heat: number }>('bribe_police', { points }),
  bailOut: () => rpc<{ cost: number }>('bail_out'),
  goToJail: () => rpc<{ cost: number; until: string }>('go_to_jail'),
  refill: (kind: 'stamina' | 'health', method: string) => rpc<{ gain: number; full_left?: number | null; full?: number | null }>('refill', { kind, method }),
  upgradeStat: (kind: 'stamina' | 'health' | 'heat' | 'slots') => rpc<{ cost: number; cash?: number }>('upgrade_stat', { kind }),
  buyBoost: (side: 'attack' | 'defense') => rpc<{ side: 'attack' | 'defense'; until: string; cost: number }>('buy_boost', { side }),
  bankDeposit: (amount: number) => rpc<{ bank: number }>('bank_deposit', { amount }),
  bankWithdraw: (amount: number) => rpc<{ bank: number }>('bank_withdraw', { amount }),
  sendCash: (target: string, amount: number) => rpc<{ sent: number }>('send_cash', { target, amount }),
  sendDiamonds: (target: string, n: number) => rpc<{ sent: number }>('send_diamonds', { target, n }),

  // items
  buyItem: (item: number, n = 1) => rpc<{ cost: number }>('buy_item', { item, n }),
  sellItem: (item: number, n = 1) => rpc<{ refund: number }>('sell_item', { item, n }),
  equip: (s: SetupKind, item: number, n: number) => rpc<{ qty: number }>('equip', { s, item, n }),

  // production
  growBuild: (commodity: string) => rpc<{ cost: number; diamonds: number }>('grow_build', { commodity }),
  growToggle: (house: string) => rpc<{ running: boolean }>('grow_toggle', { house }),
  growCollect: (house: string) => rpc<{ collected: number; left: number }>('grow_collect', { house }),
  growUpgrade: (house: string) => rpc<{ cost: number; level: number }>('grow_upgrade', { house }),
  growAbandon: (house: string) => rpc<{ ok: boolean }>('grow_abandon', { house }),
  storageUpgrade: () => rpc<{ cost: number; storage_cap: number }>('storage_upgrade'),
  hireHustlers: (commodity: string, n: number) => rpc<{ units: number; cash_due: number; cost: number; free?: number; unit_price?: number; street?: number; cut?: number }>('hire_hustlers', { commodity, n }),
  collectHustlers: () => rpc<{ cash: number; units: number }>('collect_hustlers'),

  // market
  market: (commodity?: string) => rpc<Market>('get_market', { commodity: commodity ?? null }),
  listProduct: (commodity: string, n: number, unit_price: number) => rpc<{ id: string }>('list_product', { commodity, n, unit_price }),
  cancelListing: (listing: string) => rpc<{ returned: number; held: number }>('cancel_listing', { listing }),
  buyListing: (listing: string, n: number) => rpc<{ cost: number; units: number }>('buy_listing', { listing, n }),
  postOrder: (commodity: string, n: number, unit_price: number) => rpc<{ id: string; held: number }>('post_order', { commodity, n, unit_price }),
  cancelOrder: (buy_order: string) => rpc<{ returned: number; filled: number }>('cancel_order', { buy_order }),
  fillOrder: (buy_order: string, n: number) => rpc<{ units: number; cash: number; fee: number; left: number }>('fill_order', { buy_order, n }),

  // crews
  crewCreate: (nm: string, emblem: string, description: string) => rpc<{ id: string }>('crew_create', { nm, emblem, description }),
  crewUpdate: (emblem: string, description: string) => rpc<{ ok: boolean }>('crew_update', { emblem, description }),
  listCrews: (q = '') => rpc<CrewSummary[]>('list_crews', { q }),
  crew: (cid: string) => rpc<CrewDetail>('get_crew', { cid }),
  crewApply: (cid: string) => rpc<{ ok: boolean }>('crew_apply', { cid }),
  crewWithdraw: (cid: string) => rpc<{ ok: boolean }>('crew_withdraw', { cid }),
  crewDecide: (pid: string, accept: boolean) => rpc<{ ok: boolean }>('crew_decide', { pid, accept }),
  crewKick: (pid: string) => rpc<{ ok: boolean }>('crew_kick', { pid }),
  crewLeave: () => rpc<{ ok: boolean }>('crew_leave'),
  crewBank: (amount: number) => rpc<{ bank: number }>('crew_bank', { amount }),
  crewFight: (target: string) => rpc<CrewFightResult>('crew_fight', { target }),
  crewSetCoCapo: (pid: string | null) => rpc<{ co_capo_id: string | null }>('crew_set_co_capo', { pid }),
  bankLedger: (scope: 'crew' | 'cartel', limit_n = 50) => rpc<LedgerEntry[]>('get_bank_ledger', { scope, limit_n }),

  // cartels
  cartelCreate: (nm: string) => rpc<{ id: string }>('cartel_create', { nm }),
  listCartels: () => rpc<CartelSummary[]>('list_cartels'),
  cartel: (cid: string) => rpc<CartelDetail>('get_cartel', { cid }),
  cartelInvite: (crew: string) => rpc<{ ok: boolean }>('cartel_invite', { crew }),
  cartelAccept: (cartel: string, accept = true) => rpc<{ ok: boolean }>('cartel_accept', { cartel, accept }),
  cartelLeave: () => rpc<{ ok: boolean }>('cartel_leave'),
  cartelBank: (amount: number) => rpc<{ bank: number }>('cartel_bank', { amount }),
  cartelVoteDon: (candidate: string) => rpc<{ elected: boolean; votes?: number; needed?: number }>('cartel_vote_don', { candidate }),

  // territory
  territory: () => rpc<Territory>('get_territory'),
  block: (block: number) => rpc<BlockDetail>('get_block', { block }),
  territoryLog: (limit_n = 30) => rpc<TerritoryLog[]>('get_territory_log', { limit_n }),
  buyHoodlums: (kind: string, n: number) => rpc<{ cost: number }>('buy_hoodlums', { kind, n }),
  stationHoodlums: (block: number, kind: string, n: number) => rpc<{ ok: boolean }>('station_hoodlums', { block, kind, n }),
  withdrawGarrison: (block: number, kind: string, n: number) => rpc<{ ok: boolean }>('withdraw_garrison', { block, kind, n }),
  spyBlock: (block: number) => rpc<{ garrison: Record<string, number>; resistance: number }>('spy_block', { block }),
  attackBlock: (block: number, thugs: number, mercs: number) => rpc<AttackBlockResult>('attack_block', { block, thugs, mercs }),

  // chat
  messages: (channel: string, limit_n = 50) => rpc<Message[]>('get_messages', { channel, limit_n }),
  sendMessage: (channel: string, body: string) => rpc<{ id: number }>('send_message', { channel, body }),
  conversations: () => rpc<Conversation[]>('get_conversations'),
  markRead: (ch: string) => rpc<{ ok: boolean }>('mark_read', { ch }),

  // activity feed
  activity: (limit_n = 30) => rpc<ActivityItem[]>('get_activity', { limit_n }),
  activitySeen: () => rpc<{ cleared: number }>('activity_mark_seen'),
  dmChannel: (other: string) => rpc<string>('dm_channel', { other }),

  // casino
  slotsSpin: (wager: number) => rpc<SlotsResult>('slots_spin', { wager }),
  rouletteSpin: (bets: RouletteBet[]) => rpc<RouletteResult>('roulette_spin', { bets }),
  crapsState: () => rpc<CrapsState>('craps_state'),
  crapsBet: (kind: CrapsBetKind, amount: number) => rpc<CrapsState>('craps_bet', { kind, amount }),
  crapsRoll: () => rpc<CrapsRoll>('craps_roll'),
  crapsClear: () => rpc<CrapsState>('craps_clear'),
  blackjackState: () => rpc<BlackjackState>('blackjack_state'),
  blackjackDeal: (wager: number) => rpc<BlackjackState>('blackjack_deal', { wager }),
  blackjackAction: (action: 'hit' | 'stand' | 'double' | 'split') => rpc<BlackjackState>('blackjack_action', { action }),
  pokerLobby: () => rpc<PokerTableInfo[]>('poker_lobby'),
  pokerJoin: (tid: number, seat_no: number, buyin: number) => rpc<PokerState>('poker_join', { tid, seat_no, buyin }),
  pokerLeave: () => rpc<{ cashed_out: number }>('poker_leave'),
  pokerSitIn: () => rpc<PokerState>('poker_sit_in'),
  pokerAct: (action: 'fold' | 'check' | 'call' | 'bet' | 'raise', amount?: number) => rpc<PokerState>('poker_act', { action, amount: amount ?? null }),
  pokerState: (tid: number) => rpc<PokerState>('poker_state', { tid }),
  casinoHistory: (limit_n = 30) => rpc<CasinoHistory>('casino_history', { limit_n }),

  // Season 1: the Personal Hood and the campaign
  homeState: () => rpc<HomeHood>('home_state'),
  homeAttack: (slot: number, thugs: number, mercs: number) => rpc<HoodFight>('home_attack', { slot, thugs, mercs }),
  homeBoss: (thugs: number, mercs: number) => rpc<HoodFight>('home_boss', { thugs, mercs }),
  homeCollect: (slot?: number) => rpc<{ collected: number; blocks: number; hood: HomeHood }>('home_collect', { slot: slot ?? null }),
  homeUpgrade: (slot: number) => rpc<{ level: number; cost: number; hood: HomeHood }>('home_upgrade', { slot }),
  missionsState: () => rpc<MissionsState>('missions_state'),
  missionClaim: (key: string) => rpc<MissionClaim>('mission_claim', { key }),
  seasonBoard: (limit_n = 10) => rpc<SeasonBoard>('season_board', { limit_n }),
  // seasons (admins)
  seasonList: () => rpc<SeasonRow[]>('season_list'),
  seasonStart: (nm: string, from_at: string, months: number, defenders: number[]) => rpc<SeasonRow>('season_start', { nm, from_at, months, defenders }),
  seasonEnd: (sid: number) => rpc<SeasonRow>('season_end', { sid }),
  seasonCancel: (sid: number) => rpc<{ cancelled: number; season: SeasonRow }>('season_cancel', { sid }),

  // forum
  forumCategories: () => rpc<ForumCategories>('forum_categories'),
  forumList: (cat: ForumCategory, page = 0) => rpc<ForumList>('forum_list', { cat, page }),
  forumThread: (tid: number, page = 0) => rpc<ForumThread>('forum_thread', { tid, page }),
  forumCreateThread: (cat: ForumCategory, title: string, body: string) => rpc<{ id: number }>('forum_create_thread', { cat, title, body }),
  forumReply: (tid: number, body: string) => rpc<{ id: number; page: number }>('forum_reply', { tid, body }),
  forumEdit: (kind: 'thread' | 'post', id: number, body: string, title?: string) => rpc<{ ok: boolean }>('forum_edit', { kind, id, body, title: title ?? null }),
  forumDelete: (kind: 'thread' | 'post', id: number) => rpc<{ ok: boolean }>('forum_delete', { kind, id }),
  forumModerate: (tid: number, action: 'pin' | 'unpin' | 'lock' | 'unlock' | 'move', cat?: ForumCategory) => rpc<{ ok: boolean }>('forum_moderate', { tid, action, cat: cat ?? null }),

  // iPhone app: push alerts, the version gate, admin switches (20261213000030_app_store_prep)
  registerPush: (tok: string, env: 'production' | 'sandbox', prefs: Record<string, boolean>) => rpc<{ ok: true }>('register_push', { tok, env, prefs }),
  unregisterPush: (tok: string) => rpc<{ ok: true }>('unregister_push', { tok }),
  clientGate: () => rpc<ClientGate>('client_gate'),
  adminSwitches: () => rpc<FeatureSwitch[]>('admin_switches'),
  adminSetSwitch: (feature: string, paused: boolean) => rpc<FeatureSwitch[]>('admin_set_switch', { feature, paused }),
}
