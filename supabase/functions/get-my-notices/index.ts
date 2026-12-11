// supabase/functions/get-my-notices/index.ts
//
// Player-facing endpoint: returns the notice board, pinned items first,
// then most recent. Same auth pattern as the other endpoints - confirm
// the caller has at least one linked player, then read with the
// service-role key.
//
// Multi-child guardians: returns ONE combined feed across every linked
// child (consistent with get-my-notice-count's combined badge), not a
// feed scoped to whichever child is selected in the switcher. Each notice
// carries `for_children` (which of the caller's kids it's relevant to)
// and `is_read` is true only once EVERY relevant child has read it - so
// it keeps showing as unread until it's been seen on behalf of all of
// them, matching the combined badge logic exactly.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { saDate, isCurrentNotice } from "../_shared/dates.js";
import { approvedSupporter, supporterNoticeFilter } from "../_shared/account.js";
import { isForAgeGroup } from "../_shared/audience.js";
import { buildCorsHeaders } from "../_shared/cors.js";
import { checkRateLimit } from "../_shared/rate-limit.js";
import { computeAgeGroup } from "../_shared/billing.js";
import { loadClubSeason } from "../_shared/season.js";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req) => {
  const CORS_HEADERS = buildCorsHeaders(req, "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: CORS_HEADERS });
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const callerClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userData?.user) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const { data: playerIds, error: rpcErr } = await callerClient.rpc("current_player_ids");
  if (rpcErr || !playerIds || playerIds.length === 0) {
    // Not a guardian: an approved supporter sees notices posted with
    // "Also show to supporters" (never birthday notices). Read-tracking is
    // per player, so for supporters every notice counts as read.
    const supporterClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    if (await approvedSupporter(supporterClient, userData.user.id)) {
      const rlS = await checkRateLimit(supporterClient, userData.user.id, "get-my-notices");
      if (!rlS.allowed) {
        return new Response(JSON.stringify({ error: "Too many requests - please slow down." }), {
          status: 429, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const { data: sn, error: snErr } = await supporterClient
        .from("notices")
        .select("id, title, body, category, pinned, posted_at, location_link, location_embed, show_to_supporters")
        .eq("show_to_supporters", true)
        .order("pinned", { ascending: false })
        .order("posted_at", { ascending: false })
        .limit(50);
      if (snErr) {
        console.error("get-my-notices: failed to load supporter notices", snErr);
        return new Response(JSON.stringify({ error: "Could not load notices - please try again." }), {
          status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const list = (sn ?? []).filter(supporterNoticeFilter).map((n) => ({
        id: n.id, title: n.title, body: n.body, category: n.category, pinned: n.pinned, posted_at: n.posted_at,
        location_link: n.location_link, location_embed: n.location_embed, for_children: [], is_read: true,
      }));
      return new Response(JSON.stringify({ notices: list, supporter: true }), {
        status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "No linked player accounts for this user" }), {
      status: 403,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const season = await loadClubSeason(adminClient);

  const rl = await checkRateLimit(adminClient, userData.user.id, "get-my-notices");
  if (!rl.allowed) {
    return new Response(JSON.stringify({ error: "Too many requests - please slow down." }), {
      status: 429,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // Need every linked child's own age group to filter targeted notices -
  // same computeAgeGroup() logic as get-my-profile/get-my-fixtures, so
  // all three stay consistent with each other by construction.
  const { data: players, error: playersErr } = await adminClient
    .from("players")
    .select("id, name, dob, age_group_override")
    .in("id", playerIds);

  if (playersErr || !players || players.length === 0) {
    return new Response(JSON.stringify({ error: "Player record not found" }), {
      status: 404,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const childMeta = players.map((p) => ({
    id: p.id,
    name: p.name,
    ageGroup: (p.age_group_override || computeAgeGroup(p.dob, season.current)).trim().toLowerCase(),
  }));

  const { data: notices, error: noticesErr } = await adminClient
    .from("notices")
    .select("id, title, body, category, pinned, posted_at, target_age_group, target_age_groups, location_link, location_embed")
    .order("pinned", { ascending: false })
    .order("posted_at", { ascending: false })
    .limit(50); // fetch generously; age-group filtering below trims to what's actually relevant

  if (noticesErr) {
    console.error("get-my-notices: failed to load notices", noticesErr);
    return new Response(JSON.stringify({ error: "Could not load notices - please try again." }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // A notice for no particular group is for everyone; otherwise at least
  // one linked child must be in one of its age groups (see _shared/audience.js).
  // Birthday notices are only for their day (South African time), even if
  // the daily clean-up hasn't removed yesterday's yet.
  const today = saDate();
  const relevant = (notices ?? [])
    .filter((n) => isCurrentNotice(n, today))
    .map((n) => {
      const forChildren = childMeta.filter((c) => isForAgeGroup(n, c.ageGroup));
      return { notice: n, forChildren };
    })
    .filter((n) => n.forChildren.length > 0)
    .slice(0, 30);

  // Fetch which of these notices each relevant child has already read, so
  // the client can show unread ones distinctly without a second round trip.
  const { data: reads } = await adminClient
    .from("notice_reads")
    .select("notice_id, player_id")
    .in("player_id", playerIds);

  const readPairs = new Set((reads ?? []).map((r) => `${r.notice_id}|${r.player_id}`));

  const withReadStatus = relevant.map(({ notice: n, forChildren }) => ({
    id: n.id,
    title: n.title,
    body: n.body,
    category: n.category,
    pinned: n.pinned,
    posted_at: n.posted_at,
    location_link: n.location_link,
    location_embed: n.location_embed,
    for_children: forChildren.map((c) => ({ id: c.id, name: c.name })),
    // Read only once every relevant child has read it - keeps this in
    // lockstep with get-my-notice-count's combined badge logic.
    is_read: forChildren.every((c) => readPairs.has(`${n.id}|${c.id}`)),
  }));

  return new Response(JSON.stringify({ notices: withReadStatus }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
