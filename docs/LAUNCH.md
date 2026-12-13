# App Store launch checklist

The persistent checklist for getting Thug Empire 1.0 onto the App Store. Update it at every milestone. **Status
words mean what they say:** *done* has evidence next to it; *unverified* means nobody has checked yet; *needs Zack*
means it takes an Apple, GitHub or RevenueCat login, a device, or a decision.

Started 2026-11-25. Updated 2026-12-13 after the App Store prep pass (alerts, age check, version gate, switches, rate
limits, new screenshots). State checked against the repo, the live database (read-only queries) and Apple's
published requirements.

## Zack's steps, in order

Everything here needs your logins or your phone. Never paste a key, password or token into a chat: each one goes
straight into the setting named. Steps marked **(Claude can do it)** need only your OK.

### A. Apple (developer.apple.com and appstoreconnect.apple.com)

1. **Apple Developer Program.** developer.apple.com/programs/enroll, as an individual ($99 a year). Wait for the
   approval email (usually a day or two). Your legal name becomes the seller name.
2. **Agreements, tax and bank.** App Store Connect → Business → Agreements: accept the **Paid Apps** agreement, then add
   the bank account and the US tax form (W-9) it asks for. Nothing can be sold until this shows Active.
3. **Small Business Program.** developer.apple.com/app-store/small-business-program → Enroll. Cuts Apple's share from
   30% to 15%.
4. **Register the App ID, with two capabilities ticked.** developer.apple.com → Certificates, Identifiers & Profiles →
   Identifiers → "+" → App IDs → App → Continue. Description `Thug Empire`, Bundle ID **Explicit**
   `io.github.rangerzack.thugempire`. In the Capabilities list tick **Push Notifications** and **Declared Age Range**.
   Continue → Register. Do this before step 15: the signing profile made on the first build only carries what's ticked.
5. **Push key.** Same site → Keys → "+" → name `Thug Empire Push`, tick **Apple Push Notifications service (APNs)** →
   Continue → Register → **Download** (offered once; keep the `.p8` file safe). Write down the **Key ID** and your
   **Team ID** (Membership details).
6. **Create the app.** App Store Connect → Apps → "+" → New App: platform iOS, name **Thug Empire** (if taken:
   **Thug Empire: Hold the Block**), language English (U.S.), bundle ID `io.github.rangerzack.thugempire`, SKU
   `cartel-wars`, User Access: Full Access.
7. **API key for the build robot.** App Store Connect → Users and Access → Integrations → App Store Connect API → Team
   Keys → "+" → name `GitHub Actions`, access **Admin** → Generate → **Download** the `.p8` (offered once). Write down
   the **Key ID** and the **Issuer ID** shown above the list.
8. **In-App Purchase key for RevenueCat.** Users and Access → Integrations → In-App Purchase → "+" → name
   `RevenueCat` → Download the `.p8`, note its Key ID.

### B. GitHub

9. **Signing repo.** github.com/new → name `cartel-wars-certs`, **Private**, no README → Create.
10. **Token for it.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate new token: Repository
    access **Only select repositories** → `cartel-wars-certs`; Permissions → Contents: **Read and write** → Generate.
    Copy the token.
11. **Six secrets.** github.com/Rangerzack/cartel-wars → Settings → Secrets and variables → Actions → New repository
    secret, one at a time:
    - `ASC_KEY_ID`: the Key ID from step 7
    - `ASC_ISSUER_ID`: the Issuer ID from step 7
    - `ASC_KEY_P8`: the step 7 `.p8` file as base64 on one line. Windows PowerShell:
      `[Convert]::ToBase64String([IO.File]::ReadAllBytes("AuthKey_XXXX.p8"))`
    - `MATCH_GIT_URL`: `https://github.com/Rangerzack/cartel-wars-certs.git`
    - `MATCH_GIT_AUTH`: base64 of `Rangerzack:<the step 10 token>`. PowerShell:
      `[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('Rangerzack:github_pat_XXXX'))`
    - `MATCH_PASSWORD`: a long passphrase you make up. Save it in your password manager.

### C. The server (Supabase and email)

12. **Approve the database update (Claude can do it).** Migration `20261213000030_app_store_prep` adds push alerts,
    the version gate, admin switches and rate limits. It passed every test, but changing the live database needs your
    OK. Tell Claude "apply the app store migration", or paste `supabase/migrations/20261213000030_app_store_prep.sql`
    into Supabase → SQL Editor → Run.
13. **Email that reaches players (blocker B7).** Without it, App Review's sign-up confirmation never arrives.
    1. resend.com → sign up → Domains → Add `apheleia.me` → add the DNS records it lists at your domain registrar →
       wait for Verified. API Keys → Create (Sending access) → copy it.
    2. Supabase → Authentication → Emails → SMTP Settings → Enable custom SMTP: host `smtp.resend.com`, port `465`,
       username `resend`, password = the API key, sender email `noreply@apheleia.me`, sender name `Thug Empire` → Save.
    3. Authentication → Rate Limits: raise "emails per hour" to at least 30.
    4. Test: sign up on the web build with an email that isn't yours on the Supabase team. The confirmation should
       arrive within a minute.
14. **Push alerts.**
    1. Supabase → Edge Functions → Secrets → add `APNS_KEY_ID` (step 5), `APNS_TEAM_ID` (step 5) and `APNS_KEY_P8` (open
       the step 5 `.p8` in Notepad and paste all of it, including the BEGIN and END lines).
    2. **(Claude can do it)** deploy the `push-send` function and point the database at it (`docs/ops.md` → Push alerts,
       steps 3 and 4). Say "deploy push".
15. **Report alerts to you.** The review notes promise App Review that reports reach you quickly, but they're switched
    off on the live project. Discord: your server → a private channel → Edit Channel → Integrations → Webhooks → New
    Webhook → Copy URL. Then Supabase → Edge Functions → Secrets: `DISCORD_WEBHOOK_URL` = that URL, `REPORT_SECRET` = any
    long random text. Then **(Claude can do it)** set `notify_url` and `notify_secret` (`docs/ops.md` → Moderation, step 4).
16. **RevenueCat** (purchases). app.revenuecat.com → follow `docs/ops.md` → Purchases → step 2 (project, App Store app
    with the step 8 key, the server notification URL pasted into App Store Connect, the six products, restore behavior,
    webhook to `iap-webhook` with an Authorization header you make up). Then:
    - Supabase → Edge Functions → Secrets → `REVENUECAT_WEBHOOK_AUTH` = that exact header value. (`iap-webhook` is
      already deployed.)
    - GitHub → repo → Settings → Secrets and variables → Actions → **Variables** → `REVENUECAT_IOS_KEY` = RevenueCat's
      public `appl_…` key.
17. **The six diamond packs.** App Store Connect → Thug Empire → In-App Purchases → "+" → Consumable, six times, with
    the ids, prices, names and descriptions in `docs/app-store/listing.md` §11. Add the Store screenshot to each.

### D. First build and testing

18. **Build.** github.com/Rangerzack/cartel-wars → Actions → **iOS to TestFlight** → Run workflow → Branch:
    **staging** → Run. About 15–25 minutes. Green = build 1 shows in App Store Connect → TestFlight 5–30 minutes
    later. Red = send Claude the failed step's log.
19. **Install it.** App Store Connect → TestFlight → Internal Testing → "+" group → add yourself, Long and Cole.
    Install the TestFlight app on your iPhone, accept the invite, install Thug Empire.
20. **Device checks.** Work through the list at the bottom of this file. The new ones: the age-range sheet on first
    launch (iOS 26), the "I'm 18 or older" box at sign-up, the alerts card on Home after three jobs, a stamina-full
    alert with the app closed, and a push when Long attacks you or DMs you.
21. **Demo account.** In the app: New Player, street name `AppReview`, email `appreview@apheleia.me`, a password you
    keep. Confirm the email. **(Claude can do it)** stock it with the seed in `listing.md` §10.
22. **Outside testers (optional, recommended).** TestFlight → External Testing → "+" group → add build → submit for
    Beta Review → turn on the Public Link → post it in the forum's Game Updates board.

### E. Submit

23. **Fill in the listing** from `docs/app-store/listing.md`:
    - Subtitle, promotional text, description, keywords, categories, support/marketing/privacy URLs
    - Copyright: `© 2026 Zack Fappiano`
    - Screenshots: the eight in `docs/app-store/screenshots-captioned/`, in file order
    - Age rating questionnaire (§7) and App Privacy (§8)
    - App Review Information: tick "Sign-in required", the demo email and password, the notes (§9) with the password
      filled in, your phone and `Zack@apheleia.me`
    - Pricing: Free. Availability: all countries, or leave out the EU if you don't want your address public there
    - Business → Compliance → Digital Services Act: declare your trader status (required even if you skip the EU)
24. **Submit.** On the 1.0 version page: pick the build, add the six in-app purchases, choose **Manually release this
    version**, then **Add for Review → Submit**. Reviews usually take one to two days, and longer over Christmas week.
25. **After approval.** Release it. Send Claude the App Store link: it sets `ios_store_url` for the update screen, and
    once you say so, promotes `staging` to live on the web.

## Confirmed blockers

| # | Blocker | Evidence it's real | Status | Evidence needed to close it |
|---|---|---|---|---|
| B1 | iOS workflow parked in `docs/`, so no build can run | File was at `docs/ios-workflow.yml`; repo has no `ios-v*` tags; no iOS run has ever happened | Moved and live on `main` (2026-11-25) | First green "iOS to TestFlight" run |
| B2 | Fights checked for 2 stamina, never took it, and the app said they cost 2 | Deployed `attack()` refused below 2 and took nothing; `fight_preview` and the Player page quoted ⚡2. SPEC called "not consumed" intended | **Decided (Zack, 2026-11-25): fights cost no stamina.** Check removed, preview says 0, app wording updated (`20261125000029_launch_fixes.sql`, `launch-test.sql`). **Applied to the live database and promoted 2026-11-25** | Live fight at 0 stamina works; Player page shows no stamina cost |
| B3 | Sandbox (free) purchases would credit real diamonds into the live economy | `iap_apply` credited regardless of `environment`; `docs/ops.md` said so | Fixed in the same migration, applied live 2026-11-25: sandbox credits only `iap_tester` accounts and admins | A sandbox buy on a non-tester account is recorded as ignored; one on the demo account is credited |
| B4 | App Store screenshots are out of date | `docs/app-store/screenshots-6.7` last changed 2026-10-04, before the Border Night redesign and the rename | **Done 2026-12-13**: new 6.9" and 6.7" sets from the current build (no Daily Drop crates on screen), plus a captioned 6.9" set in `screenshots-captioned/` | New 6.7"/6.9" set from the current build, uploaded in App Store Connect |
| B5 | Purchases not set up | No RevenueCat key in the build; the webhook secret and products are not configured (`iap_grants` is empty) | Needs Zack (see below) | A sandbox pack bought on TestFlight lands on the demo account within seconds |
| B7 | Password reset and other auth emails don't reach players | Custom SMTP is off, so Supabase only emails its own team, at 2 an hour. The Site URL was `http://localhost:3000` with no redirect URLs allowed | URLs fixed 2026-11-25 (Site URL `https://rangerzack.github.io/cartel-wars/`, redirect `https://rangerzack.github.io/cartel-wars/**`). SMTP needs Zack: a provider account and a sender address, entered in Authentication → Emails → SMTP Settings | A reset email sent to a non-team address arrives and its link opens the game's new-password screen, on the web and from the iPhone app |
| B6 | Submission metadata incomplete | Review notes have blank demo credentials; the age rating questionnaire now has two new required questions (see below) | Open | App Store Connect shows no missing fields |
| B8 | Not enough native features for guideline 4.2 | The app was a web build in a shell, with haptics and IAP only | Built 2026-12-13 on `staging`: local alerts, push alerts, an 18+ age check (Declared Age Range), a version gate. **Live database update not applied yet (step 12)** | Alerts and the age sheet seen on a TestFlight build |
| B9 | Report alerts are off on the live project | `app_text.notify_url` is empty (read-only check 2026-12-13), but the review notes promise App Review that reports reach the admin | Needs Zack (step 15) | A test report posts in Discord |

## Unverified concerns

| Concern | What's known | How to settle it |
|---|---|---|
| "⚡2 job refused at exactly 2" | The server check is correct (`do_action` refuses only `stamina < cost`; tested at exactly 2 for fights too). Likely a stale stamina number in the app (the bar shows the last `get_me`) | Reproduce on TestFlight. If the server says "Not enough stamina" at the displayed 2, capture the time and check `server_time` against `next_tick` |
| fastlane/match first run | The Fastfile and Matchfile read correctly, but they've never run | The first workflow run |
| `UIRequiredDeviceCapabilities` | Was `armv7`, from the old Capacitor template, on an arm64-only iOS 15+ app. Changed to `arm64` on `staging` | Upload passes App Store Connect validation |
| RevenueCat privacy disclosure | The listing says to check whether the SDK sends a device ID | Read RevenueCat's App Store privacy guide when the SDK is configured; update App Privacy |
| Rights | The app and the Profile page say it's an unofficial fan project and name *Cartel Wars*. The renamed title avoids the *Narcos: Cartel Wars* clash. All art is drawn in-repo (`scripts/brand-assets.mjs`, `scripts/app-art.mjs`) | Zack decides whether naming *Cartel Wars* in the app is wanted (guideline 5.2: naming someone else's trademark can draw a rejection). Check that item names and descriptions weren't copied word for word from the original |
| Bribe vs bail | Bribes cost $40 per heat point; bail is a flat $8,000. With heat upgrades past 200, bribing down costs more than getting busted | Balance decision for Zack (proposal: cap a full bribe at the bail price). Not a launch blocker |
| Economy loops, duplicate rewards, abuse | The existing suites cover duplicate IAP events, refunds, out-of-order subscription events, mission claims and casino edge cases. There's no server-side rate limiting except on the forum | Next milestone: a server-enforced per-player limit on high-value RPCs (transfers, market, casino), plus an admin pause switch per feature |
| Fresh-account campaign, disconnects, season rollover | Covered by `scripts/e2e-seasons.mjs` and `season-test.sql` (SQL suite passes) | Run the Playwright suites; then a device pass on TestFlight |
| Polish branch `design-skills-pass` | One commit, CSS and copy only, CI green | Review, merge into `staging`, run the full suites and e2e, look at it on a phone |

## Done (with evidence)

- **2026-12-13 (on `staging`, not yet on live):**
  - Alerts: local alerts planned on the phone (`web/src/lib/alerts.ts`; the planning math checked by hand against a sample
    player), push alerts through `push_devices`, triggers and the `push-send` function (`docs/ops.md` → Push alerts;
    its APNs token signing checked against a throwaway key). Home offers alerts once after three jobs; Profile → Alerts
    has a switch per kind.
  - 18+: an "I'm 18 or older" box at sign-up (web and app), and in the app the Declared Age Range check on first
    launch (`AgeGate`, the `AgeRange` plugin in `AppDelegate.swift`). The App ID needs Push Notifications and Declared
    Age Range (step 4).
  - Version gate (`client_gate`, "Update required"), admin switches (Admin → Switches) and per-minute rate limits on
    transfers, the market and the casino (`docs/ops.md` → Switches).
  - The "fan project … Cartel Wars" line removed from Profile (guideline 5.2).
  - Tests: full SQL suite plus the new `scripts/app-store-prep-test.sql` pass; lint and build pass. All 25 e2e sign-up
    flows tick the new 18+ box. The Swift code couldn't be compiled here (no Mac): the first workflow run is its check.
  - New screenshots (B4) and IAP product text (`listing.md` §11); the review notes list the native features.

- **2026-11-25:** `20261125000029_launch_fixes.sql` applied to the live project by Zack in the SQL editor. A read-only check
  afterwards confirmed:
  - `attack()` has no stamina check, and `fight_preview` quotes 0
  - `iap_apply` has the sandbox gate and players can't call it
  - `drop_paused` = 1; 11 subscriptions saved in `drop_pause_backup`, 0 still active
  - store packs are on `io.github.rangerzack.thugempire.*`
  - main promoted (`5cef922`); CI and the Pages deploy passed
- Note: this migration was run in the SQL editor, so it isn't recorded in `supabase_migrations.schema_migrations`.
  Don't `supabase db push` this repo against the live project without checking what's recorded there first.

- **2026-11-25:** full SQL suite (27 files, `scripts/local-db.sh test`) passes on `staging` with the launch fixes.
  New `scripts/launch-test.sql` checks four things:
  - a fight goes through at 0 stamina and takes nothing (updated for decision D1)
  - sandbox purchases credit only testers and admins, and production purchases credit anyone
  - only an admin can mark a tester
- **2026-11-25:** concurrency check. Two simultaneous attacks on 3 stamina: one went through, one was refused, and 1
  stamina was left (`_tick` locks the profile row).
- **2026-11-25:** the App Review demo-account seed in `docs/app-store/listing.md` now sets `iap_tester = true`. The
  review notes ask App Review to buy on the demo account.

## Decisions

| # | Decision | Outcome |
|---|---|---|
| D1 | Fight stamina | **Zero** (Zack, 2026-11-25). Fights against players and thugs cost no stamina. Crew fights, turf wars and Personal Hood fights keep their costs |
| D2 | Bundle ID | **`io.github.rangerzack.thugempire`** (Zack, 2026-11-25: private project, no Range Lab). Product ids follow it: `io.github.rangerzack.thugempire.diamonds.100` … `.15000`. Permanent after the first upload |
| D3 | Daily Drop in 1.0 | **Paused until 1.1** (Zack, 2026-11-25). Nobody can subscribe; the free subscriptions running at the pause stopped and are saved in `drop_pause_backup`; crates and credits already earned still work. 1.0 sells diamond packs only, so don't create the subscription product in App Store Connect yet |
| D4 | Sandbox purchases | **Testers only** (recommended; built). App Review buys on the demo account |
| D5 | Age rating answers | Frequent simulated gambling → 18+. The two descriptors Apple added on 2026-11-16 (required by 2027-01-12): Shared Location **No**, Dating and Relationships **No** |

## Open questions for Zack

- **Repo visibility.** `Rangerzack/cartel-wars` is public. Making it private takes the GitHub Pages site down on a free
  plan, and macOS build minutes stop being free.

- **Legal pages and support email:** done 2026-11-25. The operator is "the independent developer" and the contact is
  `Zack@apheleia.me`. Use the same address as the Support email in App Store Connect. Add your name to the privacy policy if
  you want a named data controller.
- **Apple Developer account type.** A private project ships under your individual account; the seller name on the
  store is then your legal name.

## Device checks (TestFlight, Zack's iPhone)

Not automatable from here; tick each when done:

- [ ] Sign up, sign in, sign out, password reset email
- [ ] Keyboard over chat and forum inputs; safe areas on a notched phone; status bar
- [ ] Background the app, then resume; airplane mode mid-action ("Can't reach the city", then recovery)
- [ ] Marcus campaign on a fresh account: tabs unlock in order
- [ ] Buy a pack on the demo account (credited), and on a non-tester account (not credited, shown as "on its way")
- [ ] Delete account from Profile; reinstall and sign in
- [ ] Daily Drop card says paused; a player with crates left can still open them
- [ ] First launch on iOS 26: the age-range sheet appears; sharing an adult range (or declining) goes on to sign-in
- [ ] Sign-up refuses without "I'm 18 or older" ticked
- [ ] After three jobs Home offers alerts; Turn On shows the iOS prompt; Profile → Alerts lists eight switches
- [ ] Spend stamina, close the app: "Stamina is full" arrives on time; tapping it opens Actions
- [ ] Someone attacks you and DMs you with the app closed: a push for each (after step 14); tapping opens Activity / Chat
- [ ] Admin → Switches: pause the casino, a spin is refused, turn it back on
