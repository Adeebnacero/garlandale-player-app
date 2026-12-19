Garlandale FC Player Portal — COMPLETE build (notice targeting by age group)
================================================================================

SECURITY FIXES, ROUND 2 (December 2026)
--------------------------------------------------------------------------------
Nothing changes for guardians or supporters, and nothing on the server
changes (no functions to deploy, no SQL to run).
  - The Supabase library is now part of the app (vendor/
    supabase-js-2.45.4.js) instead of being downloaded from esm.sh on every
    visit. If esm.sh were ever hacked, it could have read people's logins.
  - vercel.json now sends browser security headers: a Content Security
    Policy (pages may only load scripts from this site and Vercel Analytics,
    and only talk to this Supabase project), plus protection against the
    app being shown inside another website (clickjacking).
    If you add a new outside service (a new font, map, payment widget or
    script), add its address to the Content-Security-Policy in vercel.json
    or the browser will block it.
  - Offline cache only keeps pages that loaded properly, saved without the
    ?query part. Offline cache is now v23.
  - .DS_Store removed (and ignored), and a warning added to
    supabase/migrations/0003_fix_multi_child_rls.sql: the live database no
    longer has players_update_own, and it must not come back.

To switch it on: deploy this app as usual (full rebuild - keep vercel.json
and the vendor/ folder). Then check: sign in on gfcplayers.co.za, open
Home, Shop, Payment history, a fixture's map and the Pay button. If
something is blocked, the browser console says "Content Security Policy".

Upgrading supabase-js later (on purpose, not automatically):
  npm i @supabase/supabase-js@<version> esbuild
  echo "export { createClient } from '@supabase/supabase-js';" > entry.mjs
  npx esbuild entry.mjs --bundle --format=esm --platform=browser --minify \
    --outfile=vendor/supabase-js-<version>.js
then change the import line in every page and the file name in
service-worker.js, and bump the cache version.

Files: vercel.json (new), vendor/supabase-js-2.45.4.js (new), .gitignore
(new), service-worker.js (v23), the import line in every page and in
reset.js, shop.js and signup.js, supabase/migrations/0003 (comment only).

SEASONS: AGE GROUPS AND BALANCES MATCH THE CLUB APP (December 2026)
--------------------------------------------------------------------------------
  - Age groups now follow the club's current season (set in the club app,
    Settings -> Season) and go by the player's age on 31 August of that
    season, e.g. for 2027: born April 2014 -> U14, born October 2014 -> U12.
    The portal used to have an older copy of this code that gave groups
    like "U11"/"U13" and made 18-year-olds Seniors; it now uses exactly the
    club app's billing.js, so a child shows in the same group in both, and
    age-group notices, banners and fixtures reach the right families.
  - Balance: Home shows "Brought forward from <last season>", "<season>
    season fees" and "Paid this season" under the total, the same split as
    the club app. Fees are per season, so a new season's fee never changes
    what last season cost. Paying through the app still pays the total.

To switch it on:
  1. FIRST run migrations/2026-12-season-rollover.sql from the CLUB app in
     the Supabase SQL Editor (it adds the season setting and per-season fees
     these functions read).
  2. Deploy the changed functions:
       supabase functions deploy get-my-balance create-yoco-checkout get-my-players get-my-profile get-my-fixtures get-my-notices get-my-notice-count get-my-banners mark-notice-read
  3. Deploy this app as usual (home.html changed).

Files: home.html, supabase/functions/_shared/billing.js (+ billing.test.js),
supabase/functions/_shared/season.js (new), the copies of billing.js in
get-my-balance/, get-my-fixtures/, get-my-notice-count/, get-my-notices/,
get-my-profile/, and the index.ts of the nine functions listed above.

SECURITY FIXES, ROUND 1 (November 2026)
--------------------------------------------------------------------------------
Nothing changes for guardians or supporters.
  - Payment history: every value on a payment card is now escaped, so a
    payment method typed in Club Management can't run code in the app.
  - Edge Functions: supabase-js is pinned to an exact version
    (npm:@supabase/supabase-js@2.119.0) instead of whatever esm.sh serves
    as "@2" on deploy day. Upgrade on purpose: change the version in every
    index.ts, `deno check supabase/functions/*/index.ts`, then redeploy.
  - CORS: only the club's domains and this project's Vercel deployments in
    the garlandalefc team are allowed. localhost is off unless the
    ALLOW_LOCALHOST_ORIGINS secret is "true" (put it in
    supabase/functions/.env when running functions locally - never set it
    on the live project).

To switch it on:
  1. Deploy every function (they all changed):
       supabase functions deploy
  2. Deploy this app as usual (full rebuild). Offline cache is now v22.
  3. Check: sign in on gfcplayers.co.za and open Home, Payment history and
     the Shop. A Vercel preview of this project should also still work.

Files: payments.html, service-worker.js (v22),
supabase/functions/_shared/cors.js (+ cors.test.js, new),
supabase/functions/*/index.ts (import line), update-my-supporter/index.ts.

MESSAGES PAGE: GROUPED BY DATE, WITH A FILTER BY CHILD (November 2026)
--------------------------------------------------------------------------------
So older messages don't bury new ones:
  - The last 7 days show in full at the top.
  - Older messages are grouped by month ("Earlier in November",
    "October", ... "December 2025" once the year changes). Each month is
    a folded bar with a count; tapping it shows one-line previews, and
    tapping a preview opens the full message in place.
  - A month with an unread message starts open, with that message
    opened, so nothing new is ever folded away.
  - Guardians with messages about more than one child get All / child
    buttons at the top. Others don't see them.
  - "Messages are kept for 90 days." at the bottom.
Reading works as before: everything on the page is marked read when it
opens.

Nothing on the server changes. Deploy this app as usual (full rebuild).
Offline cache is now v21.

Files: messages.html, messages-view.js (new, + messages-view.test.js:
  node --test messages-view.test.js), styles.css, service-worker.js (v21).

MESSAGES: EASIER TO SPOT (November 2026)
--------------------------------------------------------------------------------
The small gold dot on the menu button is gone. Guardians now see:
  - An envelope in the top bar of every page, with the unread count on it
    in gold. It's always there (no number when everything's read), so
    Messages is one tap away without opening the side panel.
  - On Home, a "You have 2 new messages" strip at the very top, straight
    under the header and above any banner, while anything is unread.
    Tapping it opens Messages.
Supporters and accounts with no linked child don't see either.

Home's top bar now has the crest and "Garlandale FC" on the left, with
Messages, Refresh and the menu on the right.

Nothing on the server changes. Deploy this app as usual (full rebuild).
Offline cache is now v20 (v19 had the strip below the banner).

Files: page-shared.js (updateMessagesNav), styles.css, service-worker.js
(v20), and the top bar in home, calendar, fixtures, loyalty, notices,
profile and shop.html (home.html also gets the strip).

SHOP: WHO EACH ITEM IS FOR (November 2026)
--------------------------------------------------------------------------------
Guardians with more than one child now choose who each shop item is for:
"Who is it for?" on the product page, and a "For" dropdown on each cart
line to change it. The same item and size can go in the cart once per
child (twins in the same tracksuit size). Guardians with one child and
supporters see nothing new. My orders shows "for <name>" under each item.
Club Management shows the player and age group on every order.

  - The server checks every chosen child is linked to the account, and
    fills in the child automatically for one-child accounts.
  - Older copies of the app that don't send a choice still check out; for
    multi-child guardians those items show "Not recorded" in Club
    Management, with a suggestion from the guardian's phone number.

To switch it on, in this order:
  1. Club Management: run migrations/2026-11-store-order-players.sql.
  2. Run supabase/migrations/0007_store_order_players.sql here (it stops
     with a message if step 1 hasn't been done).
  3. Deploy the two changed functions:
       supabase functions deploy create-store-checkout
       supabase functions deploy get-my-orders
  4. Deploy this app as usual (full rebuild). Offline cache is now v18.

Files: shop.js, styles.css, service-worker.js (v18),
supabase/functions/_shared/store.js (+ test),
supabase/functions/create-store-checkout/, supabase/functions/get-my-orders/,
supabase/migrations/0007_store_order_players.sql (new).

IN-APP MESSAGES - STAGE 3 OF 4: MESSAGES PAGE (October 2026)
--------------------------------------------------------------------------------
Private messages from the club (Club Management > Messages > Player
Messages > Send in app) now show in the side panel under Messages, just
above Club calendar (next to Payment history on Home). Not on the bottom
bar, and never on the Notice Board.
  - Guardians only: the item is hidden for supporters and accounts with no
    linked child.
  - Unread count on the item, and a gold dot on the menu button so a new
    message is noticed with the panel closed. Same one-hour cache as the
    notice badge; the Messages page itself always loads fresh.
  - Each message shows when it was sent and, for guardians with more than
    one child, which child it's about. Opening the page marks what's shown
    as read (first read time shows in Club Management); "New" stays on
    them until the next visit.

Needs Club Management's migrations/2026-10-player-messages.sql (stage 1).
To switch it on:
  1. Deploy the two new functions:
       supabase functions deploy get-my-messages
       supabase functions deploy mark-messages-read
  2. Deploy this app as usual (full rebuild). Offline cache is now v17.

Files: messages.html (new), page-shared.js (updateMessagesNav,
markMessagesNavRead), styles.css, the side panel in calendar, fixtures,
home, loyalty, notices, profile and shop.html (+ shop.js),
service-worker.js (v17), supabase/functions/get-my-messages/,
supabase/functions/mark-messages-read/,
supabase/functions/_shared/my-messages.js (+ test).

PUSH NOTIFICATIONS - STEP 3 OF 3: URGENT TICK BOX (October 2026)
--------------------------------------------------------------------------------
The Urgent tick box is in Club Management (Messages > Notice Board) - see
that app's README and migrations/2026-10-push-notifications.sql. Nothing in
this app needs redeploying. The one change here:
0006_notice_pushes.sql now creates notices.urgent as nullable (null = not
urgent) so Club Management backups made before it still restore. If you
already ran 0006, Club Management's migration makes the same change.

PUSH NOTIFICATIONS - STEP 2 OF 3: HOURLY NOTICES (October 2026)
--------------------------------------------------------------------------------
New notices are now pushed automatically, at five past every hour:
  - Each person gets ONE notification per run covering all their new
    notices (title + short preview for one; "3 new club notices" for more).
  - Quiet hours 21:00-07:00 Cape Town time: only urgent notices go out; the
    rest arrive at 07:05 (including that morning's birthday notices).
  - Who gets what is exactly who sees it on the notice board: age groups
    for guardians/players; "Also show to supporters" (never birthdays)
    for approved supporters.
  - Existing notices are never pushed. A notice still waiting after 24
    hours is marked handled without a notification.
  - Urgent: notices.urgent exists now; the tick box arrives in Club
    Management with step 3.

To switch it on:
  1. Run supabase/migrations/0006_notice_pushes.sql in the SQL Editor.
     (Adds notices.urgent + notices.push_sent_at, stamps every existing
     notice as handled, creates a Vault secret and the hourly cron job.)
  2. Copy the secret it made into the function's secrets:
       select decrypted_secret from vault.decrypted_secrets
       where name = 'push_cron_secret';
       supabase secrets set PUSH_CRON_SECRET=<that value>
  3. Deploy from this repo folder (so supabase/config.toml switches the
     login check off for this one function - cron can't send a login; it
     sends the secret instead):
       supabase functions deploy send-notice-pushes
  4. Deploy this app as usual (full rebuild). Offline cache is now v16;
     the Notifications card now explains the hourly / quiet-hours timing.
  5. Test: post a notice for your own child's age group (or everyone)
     between 07:00 and 20:00, then either wait for five past or run the
     job now in the SQL Editor:
       do $$ declare c text; begin
         select command into c from cron.job
         where jobname = 'garlandale-hourly-notice-pushes';
         execute c;
       end $$;
     Each run logs a summary (notices, people, sent, removed, failed) under
     Edge Functions > send-notice-pushes > Logs.

Files: supabase/functions/send-notice-pushes/ (new),
supabase/functions/_shared/notice-push.js (+ test, new - the rules),
supabase/functions/_shared/webpush.js (batch sending), supabase/config.toml,
supabase/migrations/0006_notice_pushes.sql, push.js (card wording),
service-worker.js (v16).

PUSH NOTIFICATIONS - STEP 1 OF 3: PLUMBING (October 2026)
--------------------------------------------------------------------------------
Profile now has a Notifications card: turn notifications on for this
phone, send yourself a test, turn them off. Works for guardians, players
and supporters. Nothing is sent automatically yet - step 2 adds the hourly
notice job (07:00-21:00, urgent notices any time).

To switch it on:
  1. On your own computer (needs Node), make the club's key pair ONCE:
       npx web-push generate-vapid-keys
     Keep the private key secret - never put it in the app's code or git.
     Don't regenerate it later: every phone would have to turn
     notifications on again.
  2. Store the keys as Supabase secrets:
       supabase secrets set VAPID_PUBLIC_KEY=<public key> \
         VAPID_PRIVATE_KEY=<private key> \
         VAPID_SUBJECT=mailto:<club email address>
  3. Run supabase/migrations/0005_push_subscriptions.sql in the Supabase
     SQL Editor (creates the push_subscriptions table).
  4. Deploy the two new functions:
       supabase functions deploy push-subscription
       supabase functions deploy send-test-push
  5. Deploy this app as usual (full rebuild below). The offline cache is
     now v15.
  6. Test: Android - open the site in Chrome, Profile > Turn on
     notifications > Send a test notification. iPhone - add the app to the
     Home Screen first, open it from the icon, then the same.

Files: push.js (new), service-worker.js (push + tap handling),
icons/badge-96.png (new, status-bar icon), profile.html, home.html
(once-a-day re-save while on), page-shared.js (sign-out removes this
device), styles.css (Notifications card),
supabase/functions/_shared/webpush.js (+ webpush.test.js),
supabase/functions/push-subscription/, supabase/functions/send-test-push/,
supabase/migrations/0005_push_subscriptions.sql.

CLUB CALENDAR (October 2026)
--------------------------------------------------------------------------------
New screen: Club calendar (calendar.html), in the menu under Payment history
on Home (and in the same place in the menu on every other screen). Week,
month and year views of club events and every Garlandale FC fixture. The
same for every guardian and approved supporter.

To switch it on:
  1. Run migrations/2026-10-club-calendar.sql from the Club Management repo
     in the Supabase SQL Editor (it creates the calendar tables).
  2. supabase functions deploy get-club-calendar
  3. Deploy this app as usual. The offline cache is now v13, so phones pick
     up the new screen.

Files: calendar.html, calendar.js, styles.css (Club calendar section),
supabase/functions/get-club-calendar/index.ts,
supabase/functions/_shared/calendar.js (+ calendar.test.js), and the menu
item added to home, fixtures, notices, profile, shop and loyalty.

SAME FULL-REBUILD APPROACH.

1. find . -mindepth 1 -not -path './.git*' -delete
2. Unzip this into the empty folder.
3. Run the new migration in Supabase SQL Editor:
   notice_targeting_migration.sql (separate download, not part of this zip)
4. Deploy the two changed functions:
     supabase functions deploy get-my-notices
     supabase functions deploy get-my-notice-count
   (all other functions are unchanged this round)
5. git add -A && git commit -m "Filter notices by age group targeting" && git push

WHAT'S NEW THIS ROUND (player-app side)
- Notices can now be targeted at ONE specific age group instead of
  always being visible to everyone. A notice with no target (or
  target 'ALL') still shows to every player - so everything posted so
  far keeps working exactly as before.
- get-my-notices and get-my-notice-count both now filter to: notices
  meant for everyone, OR notices matching the player's own computed
  age group. The unread badge count is now accurate to what a player
  can actually see, not inflated by notices meant for other teams.
- No changes needed to notices.html, home.html's training tile, or the
  drawer badge display logic - they already just render whatever the
  (now correctly filtered) API response contains.

WHAT STILL NEEDS BUILDING (admin-app side - see the handover doc)
This round's real work is mostly on the OTHER side of the system - the
admin app needs a real UI for:
  1. Assigning coaches to one or more teams (age groups)
  2. Letting staff post a notice targeted at a specific group (coaches:
     only their own team(s); admins: any group or "All players")
This is all covered in notice-targeting-handover.md (separate
download) - hand that to whoever's working on the admin app.

IMPORTANT: the actual security enforcement (a coach can't post outside
their assigned team, can't use "All") is already done at the database
level via RLS policies in the migration - the admin-app UI just needs
to present sensible choices, it isn't what's keeping this secure.

FILES IN THIS BUILD
  index.html, home.html, profile.html, fixtures.html, notices.html,
  loyalty.html, accept-invite.html
  cache.js, config.js, styles.css, manifest.json, service-worker.js
  icons/icon-192.png, icons/icon-512.png
  supabase/functions/get-my-balance/           (+ billing.js, rate-limit.js)
  supabase/functions/get-my-profile/           (+ billing.js, rate-limit.js)
  supabase/functions/update-my-profile/        (+ rate-limit.js)
  supabase/functions/get-my-fixtures/          (+ billing.js, rate-limit.js)
  supabase/functions/get-my-notices/           (+ billing.js [new], rate-limit.js) - UPDATED
  supabase/functions/mark-notice-read/         (+ rate-limit.js)
  supabase/functions/get-my-notice-count/      (+ billing.js [new], rate-limit.js) - UPDATED
  supabase/functions/get-my-active-status/     (+ rate-limit.js)
  supabase/functions/get-my-loyalty/           (+ rate-limit.js)
