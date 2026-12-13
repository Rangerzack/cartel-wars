-- App Store prep (docs/LAUNCH.md, 2026-12-13). Four additions, none of which change how the game plays:
--
--  1. Push alerts. The iPhone app registers its APNs device token with register_push(); when something happens to a
--     player while they're away (an attack, crew news, a sale, a direct message), a trigger hands the alert to the
--     push-send edge function through pg_net, the same way report-notify works. Off until push_url and push_secret are
--     set in app_text on the live project. Each phone keeps its own on/off switches (prefs), read before anything goes
--     out, and one alert per player per kind (per other player) at most every 10 minutes.
--  2. A version gate. client_gate() tells the iPhone app the oldest version still allowed in (app_text
--     min_ios_version, empty = everyone) and where its App Store page is. Callable signed out.
--  3. Admin switches. One switch per part of the economy (transfers, market, casino): when it's on, new transfers,
--     trades or bets are refused for everyone until it's turned off. Admin → Switches in the app.
--  4. Rate limits. Each of those parts takes at most so many calls per player per minute (per_minute on the switch).
--     They apply only to calls that come through the API (request.headers is set), so the SQL test suites, which
--     call the functions directly, aren't limited.
--
-- How 3 and 4 hook in: the first line of each guarded function's body becomes `perform _guard('<feature>', <starts>);`
-- (added below by rewriting the body, which is otherwise unchanged). So:
--   ** When a later migration replaces one of these functions, keep that line at the top of its body. **
--   scripts/app-store-prep-test.sql fails if any guarded function loses it.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Push alerts
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists push_devices (
  token      text primary key,                  -- the APNs device token, hex
  player_id  uuid not null references profiles(id) on delete cascade,
  env        text not null default 'production' check (env in ('production', 'sandbox')),
  prefs      jsonb not null default '{}'::jsonb, -- {attacks, crew, market, dms}: false turns that kind off on this phone
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_player_idx on push_devices(player_id);
alter table push_devices enable row level security;
revoke all on push_devices from anon, authenticated;

create table if not exists push_throttle (
  player_id uuid not null references profiles(id) on delete cascade,
  key       text not null,
  sent_at   timestamptz not null default now(),
  primary key (player_id, key)
);
alter table push_throttle enable row level security;
revoke all on push_throttle from anon, authenticated;

insert into app_text (key, value) values ('push_url', ''), ('push_secret', ''), ('min_ios_version', ''), ('ios_store_url', '')
on conflict (key) do nothing;

-- This phone gets this player's alerts (a phone moves to whoever signs in on it). A player keeps at most 5 phones.
create or replace function register_push(tok text, env text default 'production', prefs jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if tok is null or tok !~ '^[0-9a-fA-F]{32,200}$' then raise exception 'Bad device token'; end if;
  if env not in ('production', 'sandbox') then raise exception 'Bad push environment'; end if;
  if jsonb_typeof(coalesce(prefs, '{}'::jsonb)) <> 'object' then prefs := '{}'::jsonb; end if;
  insert into push_devices (token, player_id, env, prefs, created_at, updated_at)
  values (lower(tok), me, env, coalesce(prefs, '{}'::jsonb), clock_timestamp(), clock_timestamp())
  on conflict (token) do update set player_id = me, env = excluded.env, prefs = excluded.prefs, updated_at = clock_timestamp();
  delete from push_devices d where d.player_id = me and d.token not in
    (select x.token from push_devices x where x.player_id = me order by x.updated_at desc limit 5);
  return jsonb_build_object('ok', true);
end $$;

create or replace function unregister_push(tok text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  delete from push_devices where token = lower(tok) and player_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

revoke all on function register_push(text, text, jsonb), unregister_push(text) from public, anon;
grant execute on function register_push(text, text, jsonb), unregister_push(text) to authenticated;

create or replace function _money(n bigint) returns text language sql immutable as $$
  select '$' || to_char(coalesce(n, 0), 'FM999,999,999,999,999') $$;

-- Send one alert to every phone of `pid` that has `pref` on. `key` throttles: the same key for the same player sends
-- at most once every 10 minutes. Never fails the caller: an alert that can't go out is dropped with a warning.
create or replace function _push(pid uuid, pref text, key text, title text, body text, url text) returns void
language plpgsql security definer set search_path = public as $$
declare endpoint text; tokens jsonb; claimed boolean;
begin
  begin
    endpoint := _cfg_text('push_url');
    if endpoint = '' or pid is null then return; end if;
    select jsonb_agg(jsonb_build_object('token', token, 'env', env)) into tokens
      from push_devices where player_id = pid and coalesce((prefs->>pref)::boolean, true);
    if tokens is null then return; end if;
    insert into push_throttle (player_id, key, sent_at) values (pid, key, now())
    on conflict on constraint push_throttle_pkey do update set sent_at = excluded.sent_at
      where push_throttle.sent_at <= now() - interval '10 minutes'
    returning true into claimed;
    if claimed is null then return; end if;
    if exists (select 1 from pg_extension where extname = 'pg_net') then
      perform net.http_post(
        url := endpoint,
        body := jsonb_build_object('title', title, 'body', left(body, 180), 'url', url, 'kind', pref, 'tokens', tokens),
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', _cfg_text('push_secret')));
    end if;
  exception when others then
    raise warning 'push alert failed: %', sqlerrm;
  end;
end $$;
revoke all on function _push(uuid, text, text, text, text, text), _money(bigint) from public, anon, authenticated;

-- Things that land in the activity feed become alerts. Folded repeats (the same attacker within the hour) update the
-- existing row rather than inserting, so they don't alert again.
create or replace function _push_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare who text; crew text; d jsonb := new.data;
begin
  select name into who from profiles where id = new.actor_id;
  select name into crew from crews where id = new.crew_id;
  who := coalesce(who, 'Someone'); crew := coalesce(crew, 'A crew');
  case new.kind
    when 'attacked' then
      perform _push(new.player_id, 'attacks', 'attacked:' || coalesce(new.actor_id::text, ''), 'You got hit',
        case when coalesce((d->>'held')::int, 0) > 0
             then who || ' attacked you and lost. You took ' || _money((d->>'cash_won')::bigint) || '.'
             else who || ' attacked you and took ' || _money((d->>'cash_lost')::bigint) || '.' end
        || case when coalesce((d->>'hospital')::boolean, false) then ' You''re in the hospital.' else '' end,
        '/activity');
    when 'crew_fight' then
      perform _push(new.player_id, 'crew', 'crew_fight', 'Crew fight', crew || ' hit your crew.', '/activity');
    when 'siege' then
      perform _push(new.player_id, 'crew', 'siege:' || coalesce(new.block_id::text, ''), 'Your turf is under attack',
        crew || ' started hitting one of your crew''s blocks.', '/territory');
    when 'block_lost' then
      perform _push(new.player_id, 'crew', 'block_lost:' || coalesce(new.block_id::text, ''), 'Block lost', crew || ' took one of your crew''s blocks.', '/territory');
    when 'block_taken' then
      perform _push(new.player_id, 'crew', 'block_taken:' || coalesce(new.block_id::text, ''), 'Block taken', 'Your crew took a block.', '/territory');
    when 'sold' then
      perform _push(new.player_id, 'market', 'sold', 'Product sold',
        who || ' bought ' || coalesce(d->>'units', 'some') || ' ' || coalesce(d->>'commodity', 'product') || ' for ' || _money((d->>'cash')::bigint) || '.', '/economy');
    when 'applied' then
      perform _push(new.player_id, 'crew', 'applied', 'New crew application', who || ' wants to join your crew.', '/crew');
    when 'joined' then
      perform _push(new.player_id, 'crew', 'joined', 'You''re in', 'You joined ' || crew || '.', '/crew');
    when 'kicked' then
      perform _push(new.player_id, 'crew', 'kicked', 'Out of the crew', 'You were removed from ' || crew || '.', '/crew');
    else null;
  end case;
  return null;
exception when others then
  raise warning 'push alert failed: %', sqlerrm;
  return null;
end $$;
drop trigger if exists activity_push on activity;
create trigger activity_push after insert on activity for each row execute function _push_activity();

-- A direct message: the other player hears about it, unless they've blocked the sender. One alert per sender per
-- 10 minutes, so a conversation doesn't buzz on every line.
create or replace function _push_dm() returns trigger
language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; them uuid;
begin
  a := split_part(new.channel, ':', 2)::uuid; b := split_part(new.channel, ':', 3)::uuid;
  them := case when new.sender_id = a then b else a end;
  if them is null or them = new.sender_id then return null; end if;
  if exists (select 1 from blocked_players where blocker_id = them and blocked_id = new.sender_id) then return null; end if;
  perform _push(them, 'dms', 'dm:' || new.sender_id::text, 'New message', new.sender_name || ': ' || left(new.body, 120), '/chat/dms');
  return null;
exception when others then
  raise warning 'push alert failed: %', sqlerrm;
  return null;
end $$;
drop trigger if exists messages_push on messages;
create trigger messages_push after insert on messages for each row when (new.channel like 'dm:%') execute function _push_dm();
revoke all on function _push_activity(), _push_dm() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. The version gate
-- ---------------------------------------------------------------------------------------------------------------
create or replace function client_gate() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('min_ios_version', _cfg_text('min_ios_version'), 'ios_store_url', _cfg_text('ios_store_url')) $$;
revoke all on function client_gate() from public;
grant execute on function client_gate() to anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3 and 4. Admin switches and rate limits
-- ---------------------------------------------------------------------------------------------------------------
create table if not exists feature_switches (
  feature    text primary key,
  label      text not null,
  paused     boolean not null default false,
  per_minute int not null check (per_minute > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references profiles(id) on delete set null
);
alter table feature_switches enable row level security;
revoke all on feature_switches from anon, authenticated;
insert into feature_switches (feature, label, per_minute) values
  ('transfers', 'Sending cash and diamonds, crew and cartel banks', 20),
  ('market', 'Marketplace listings, buys and orders', 60),
  ('casino', 'Casino games', 120)
on conflict (feature) do nothing;

create table if not exists rate_hits (
  player_id uuid not null,
  feature   text not null,
  minute    timestamptz not null,
  n         int not null default 1,
  primary key (player_id, feature, minute)
);
alter table rate_hits enable row level security;
revoke all on rate_hits from anon, authenticated;

-- Refuse when the feature is paused (only for calls that start something: `starts`), or when this player is over the
-- feature's calls per minute (API calls only, see the header).
create or replace function _guard(feature text, starts boolean) returns void
language plpgsql security definer set search_path = public as $$
declare sw feature_switches; me uuid := auth.uid(); hits int;
begin
  select * into sw from feature_switches f where f.feature = _guard.feature;
  if sw.feature is null then return; end if;
  if starts and sw.paused then
    raise exception '% paused for maintenance. Try again soon.',
      case sw.feature when 'transfers' then 'Transfers are' when 'market' then 'The market is' when 'casino' then 'The casino is'
                      else initcap(sw.feature) || ' is' end;
  end if;
  if me is null or coalesce(current_setting('request.headers', true), '') = '' then return; end if;
  insert into rate_hits as r (player_id, feature, minute) values (me, sw.feature, date_trunc('minute', now()))
  on conflict on constraint rate_hits_pkey do update set n = r.n + 1
  returning n into hits;
  if hits > sw.per_minute then
    raise exception 'Slow down: that''s too many in a minute. Try again in a moment.';
  end if;
  -- an old minute now and then, so the table stays small
  if random() < 0.01 then delete from rate_hits where minute < now() - interval '10 minutes'; end if;
end $$;
revoke all on function _guard(text, boolean) from public, anon, authenticated;

create or replace function admin_switches() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not coalesce((select is_admin from profiles where id = auth.uid()), false) then raise exception 'Admins only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('feature', feature, 'label', label, 'paused', paused, 'per_minute', per_minute) order by feature)
                     from feature_switches), '[]'::jsonb);
end $$;

create or replace function admin_set_switch(feature text, paused boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select is_admin from profiles where id = auth.uid()), false) then raise exception 'Admins only'; end if;
  update feature_switches f set paused = admin_set_switch.paused, updated_at = now(), updated_by = auth.uid()
   where f.feature = admin_set_switch.feature;
  if not found then raise exception 'No such switch'; end if;
  return admin_switches();
end $$;
revoke all on function admin_switches(), admin_set_switch(text, boolean) from public, anon;
grant execute on function admin_switches(), admin_set_switch(text, boolean) to authenticated;

-- Put the guard at the top of each guarded function: the first `begin` of its body becomes `begin perform _guard(...);`.
-- Arguments, grants and everything else stay as they are. Idempotent: a function that already has it is skipped.
do $$
declare g record; f oid; src text; def text;
begin
  for g in select * from (values
      ('send_cash', 'transfers', true), ('send_diamonds', 'transfers', true), ('crew_bank', 'transfers', true), ('cartel_bank', 'transfers', true),
      ('list_product', 'market', true), ('buy_listing', 'market', true), ('post_order', 'market', true), ('fill_order', 'market', true),
      ('slots_spin', 'casino', true), ('roulette_spin', 'casino', true), ('blackjack_deal', 'casino', true), ('craps_bet', 'casino', true),
      ('poker_join', 'casino', true),
      -- finishing a hand or a roll already under way is never paused (bets are held), only rate-limited
      ('blackjack_action', 'casino', false), ('craps_roll', 'casino', false), ('poker_act', 'casino', false)
    ) as t(fname, feature, starts)
  loop
    select p.oid, p.prosrc into f, src from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = g.fname;
    if f is null then raise notice 'guard: % not found, skipped', g.fname; continue; end if;
    if src like '%_guard(%' then continue; end if;
    def := pg_get_functiondef(f);
    if position(src in def) = 0 or src !~* '\mbegin\M' then raise exception 'guard: can''t find the body of %', g.fname; end if;
    def := replace(def, src, regexp_replace(src, '\mbegin\M', format('begin perform _guard(%L, %s);', g.feature, case when g.starts then 'true' else 'false' end), 'i'));
    execute def;
  end loop;
end $$;
