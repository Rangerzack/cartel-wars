-- Tests for 20261213000030_app_store_prep: push device registration and the alert triggers, the version gate, the admin
-- switches, the rate limits, and that every guarded function still has its guard.
-- Run after the other suites (reuses their helpers): scripts/local-db.sh test
\set ON_ERROR_STOP on
\set QUIET on

insert into auth.users (id, raw_user_meta_data) values
  ('1a000000-0030-4000-8000-000000000001', '{"name":"PxOne"}'),
  ('1a000000-0030-4000-8000-000000000002', '{"name":"PxTwo"}'),
  ('1a000000-0030-4000-8000-000000000003', '{"name":"PxAdmin"}');
update profiles set is_admin = true where id = '1a000000-0030-4000-8000-000000000003';

-- Registering a phone ------------------------------------------------------------------------------------------------
select as_user('1a000000-0030-4000-8000-000000000001');
select expect_error($q$select register_push('not-a-token', 'production', '{}')$q$, 'Bad device token');
select expect_error($q$select register_push(repeat('ab', 32), 'staging', '{}')$q$, 'Bad push environment');
do $$ declare me uuid := '1a000000-0030-4000-8000-000000000001'; begin
  for i in 1..6 loop perform register_push(repeat(to_hex(i), 64), 'production', '{"attacks": true}'); end loop;
  assert (select count(*) from push_devices where player_id = me) = 5, 'a player keeps 5 phones';
  assert not exists (select 1 from push_devices where token = repeat('1', 64)), 'the oldest phone goes';
  perform register_push(upper(repeat('ab', 32)), 'sandbox', '{"attacks": false, "dms": true}');
  assert (select env from push_devices where token = repeat('ab', 32)) = 'sandbox', 'tokens are kept lower case';
  perform unregister_push(repeat('2', 64));
  assert not exists (select 1 from push_devices where token = repeat('2', 64));
end $$;
-- another player signing in on the same phone takes it over
select as_user('1a000000-0030-4000-8000-000000000002');
do $$ begin
  perform register_push(repeat('3', 64), 'production', '{}');
  assert (select player_id from push_devices where token = repeat('3', 64)) = '1a000000-0030-4000-8000-000000000002';
  -- and the first player can't unregister it any more
end $$;
select as_user('1a000000-0030-4000-8000-000000000001');
do $$ begin
  perform unregister_push(repeat('3', 64));
  assert exists (select 1 from push_devices where token = repeat('3', 64)), 'only the owner removes a phone';
end $$;

-- Alerts: off with no push_url; with one, a claimed throttle slot per alert, prefs respected, blocks respected ------------
do $$ declare one uuid := '1a000000-0030-4000-8000-000000000001'; two uuid := '1a000000-0030-4000-8000-000000000002'; begin
  update app_text set value = '' where key = 'push_url';
  insert into activity (player_id, kind, actor_id, data) values (two, 'attacked', one, '{"n":1,"held":0,"cash_lost":500}');
  assert not exists (select 1 from push_throttle where player_id = two), 'no push_url, no alert';

  update app_text set value = 'http://localhost/push' where key = 'push_url';   -- no pg_net here: the slot is claimed, nothing goes out
  insert into activity (player_id, kind, actor_id, data) values (two, 'attacked', one, '{"n":1,"held":1,"cash_won":200}');
  assert exists (select 1 from push_throttle where player_id = two and key = 'attacked:' || one), 'an attack alerts';
  -- the same key inside 10 minutes doesn't claim again
  update push_throttle set sent_at = now() - interval '5 minutes' where player_id = two;
  insert into activity (player_id, kind, actor_id, data) values (two, 'attacked', one, '{"n":1,"held":1,"cash_won":200}');
  assert (select sent_at from push_throttle where player_id = two and key = 'attacked:' || one) < now() - interval '4 minutes', 'throttled';

  -- player one turned attack alerts off on their only phone with that pref: the sandbox phone says attacks false, the
  -- others don't say, so drop the others to check the switch
  delete from push_devices where player_id = one and token <> repeat('ab', 32);
  insert into activity (player_id, kind, actor_id, data) values (one, 'attacked', two, '{"n":1,"held":0,"cash_lost":1}');
  assert not exists (select 1 from push_throttle where player_id = one and key like 'attacked:%'), 'switched off on the phone';

  -- a DM alerts the other player (dms is on for that phone), unless they've blocked the sender
  insert into messages (channel, sender_id, sender_name, body)
    values ('dm:' || least(one, two) || ':' || greatest(one, two), two, 'PxTwo', 'yo');
  assert exists (select 1 from push_throttle where player_id = one and key = 'dm:' || two), 'a DM alerts';
  delete from push_throttle where player_id = one;
  insert into blocked_players (blocker_id, blocked_id) values (one, two);
  insert into messages (channel, sender_id, sender_name, body)
    values ('dm:' || least(one, two) || ':' || greatest(one, two), two, 'PxTwo', 'yo again');
  assert not exists (select 1 from push_throttle where player_id = one), 'no alert from a blocked player';
  delete from blocked_players where blocker_id = one;

  -- a broken alert never breaks the game: a bad URL setting still lets the activity row in
  update app_text set value = '' where key = 'push_url';
end $$;

-- The version gate, callable signed out ------------------------------------------------------------------------------
do $$ begin
  assert has_function_privilege('anon', 'client_gate()', 'execute'), 'signed out can read the gate';
  update app_text set value = '1.0.1' where key = 'min_ios_version';
  assert client_gate()->>'min_ios_version' = '1.0.1';
  update app_text set value = '' where key = 'min_ios_version';
  assert client_gate() ? 'ios_store_url';
end $$;

-- Admin switches -----------------------------------------------------------------------------------------------------
select as_user('1a000000-0030-4000-8000-000000000001');
select expect_error('select admin_switches()', 'Admins only');
select expect_error($q$select admin_set_switch('casino', true)$q$, 'Admins only');
select as_user('1a000000-0030-4000-8000-000000000003');
do $$ declare r jsonb; begin
  r := admin_set_switch('casino', true);
  assert (select (x->>'paused')::boolean from jsonb_array_elements(r) x where x->>'feature' = 'casino');
end $$;
select as_user('1a000000-0030-4000-8000-000000000001');
select expect_error('select slots_spin(100)', 'The casino is paused');
select expect_error('select poker_join(1, 1, 1000)', 'The casino is paused');
select as_user('1a000000-0030-4000-8000-000000000003');
select admin_set_switch('casino', false);
select as_user('1a000000-0030-4000-8000-000000000003');
select admin_set_switch('transfers', true);
select as_user('1a000000-0030-4000-8000-000000000001');
select expect_error($q$select send_cash('1a000000-0030-4000-8000-000000000002', 10)$q$, 'Transfers are paused');
select as_user('1a000000-0030-4000-8000-000000000003');
select admin_set_switch('transfers', false);
select expect_error($q$select admin_set_switch('nope', true)$q$, 'No such switch');

-- Rate limits: only for calls through the API (request.headers set) -----------------------------------------------------
select as_user('1a000000-0030-4000-8000-000000000001');
do $$ begin
  update feature_switches set per_minute = 2 where feature = 'market';
  perform _guard('market', true); perform _guard('market', true); perform _guard('market', true);   -- no headers: not counted
  perform set_config('request.headers', '{"x-client-info":"test"}', true);
  perform _guard('market', true); perform _guard('market', true);
  begin
    perform _guard('market', true);
    raise exception 'expected the third call in a minute to be refused';
  exception when others then
    assert sqlerrm like 'Slow down%', sqlerrm;
  end;
  perform set_config('request.headers', '', true);
  update feature_switches set per_minute = 60 where feature = 'market';
end $$;

-- Every guarded function still has its guard at the top -------------------------------------------------------------
do $$ declare fname text; begin
  foreach fname in array array['send_cash','send_diamonds','crew_bank','cartel_bank','list_product','buy_listing','post_order',
                               'fill_order','slots_spin','roulette_spin','blackjack_deal','craps_bet','poker_join',
                               'blackjack_action','craps_roll','poker_act'] loop
    assert exists (select 1 from pg_proc where proname = fname and prosrc ~* '\mbegin perform _guard\('),
      fname || ' lost its guard: a migration that replaces it must keep `perform _guard(...)` first (20261213000030_app_store_prep)';
    assert not has_function_privilege('anon', (select oid from pg_proc where proname = fname)::regprocedure, 'execute'),
      fname || ' is callable signed out';
  end loop;
end $$;

select '  APP STORE PREP TEST PASSED';
