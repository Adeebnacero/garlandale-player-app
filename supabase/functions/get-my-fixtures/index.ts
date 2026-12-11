// supabase/functions/get-my-fixtures/index.ts
//
// Player-facing endpoint: returns upcoming club fixtures FILTERED to the
// calling player's own age group (default assumption, confirm if wrong:
// "Over 40" is treated as a flag on top of the normal age group, not a
// separate division - so an Over-40 player still matches on their normal
// computed age group, e.g. "Seniors", not a distinct "Over 40" bucket).
//
// Matching is normalized (trimmed + case-insensitive) rather than an exact
// database equality check, since matches.age_group is free text entered
// in the admin app and its exact conventions weren't confirmed - this
// trades a little query efficiency for resilience against minor
// formatting differences ("U9" vs "u9 " vs "U9 ").
//
// "Upcoming" filtering (match_date >= today) still happens here in the
// API layer, not in the RLS policy - the policy (matches_select_for_players)
// intentionally allows seeing all fixtures, past and future; trimming to
// just what's relevant for display is this endpoint's job.

import { createClient } from "npm:@supabase/supabase-js@2.119.0";
import { saDate } from "../_shared/dates.js";
import { approvedSupporter } from "../_shared/account.js";
import { buildCorsHeaders } from "../_shared/cors.js";
import { computeAgeGroup } from "../_shared/billing.js";
import { loadClubSeason } from "../_shared/season.js";
import { checkRateLimit } from "../_shared/rate-limit.js";
import { resolveRequestedPlayerId } from "../_shared/resolve-player.js";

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

  // This endpoint filters fixtures to one player's age group, so it does
  // need to know WHICH of the caller's linked children the request is
  // for (a guardian's kids in different age groups see different lists).
  const requestedPlayerId = new URL(req.url).searchParams.get("player_id");
  const resolved = await resolveRequestedPlayerId(callerClient, requestedPlayerId);

  // Not a guardian: an approved supporter sees every team's upcoming
  // fixtures (they're public through the federation anyway).
  if (!resolved.ok && resolved.status === 403 && !requestedPlayerId) {
    const supporterClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    if (await approvedSupporter(supporterClient, userData.user.id)) {
      const rlS = await checkRateLimit(supporterClient, userData.user.id, "get-my-fixtures");
      if (!rlS.allowed) {
        return new Response(JSON.stringify({ error: "Too many requests - please slow down." }), {
          status: 429, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const { data: all, error: allErr } = await supporterClient
        .from("matches")
        .select("id, opponent, home_away, venue, match_date, kickoff_time, division, competition, age_group, location_link, location_embed")
        .gte("match_date", saDate())
        .order("match_date", { ascending: true })
        .order("kickoff_time", { ascending: true })
        .limit(80);
      if (allErr) {
        console.error("get-my-fixtures: failed to load fixtures for supporter", allErr);
        return new Response(JSON.stringify({ error: "Could not load fixtures - please try again." }), {
          status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ fixtures: all ?? [], supporter: true }), {
        status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }
  }

  if (!resolved.ok) {
    return new Response(JSON.stringify({ error: resolved.error }), {
      status: resolved.status,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
  const playerId = resolved.playerId;

  const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  const season = await loadClubSeason(adminClient);

  const rl = await checkRateLimit(adminClient, userData.user.id, "get-my-fixtures");
  if (!rl.allowed) {
    return new Response(JSON.stringify({ error: "Too many requests - please slow down." }), {
      status: 429,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  // Need the player's own age group to filter fixtures - reuses the same
  // tested computeAgeGroup() logic as get-my-profile, so the two stay
  // consistent with each other by construction, not by coincidence.
  const { data: player, error: playerErr } = await adminClient
    .from("players")
    .select("dob, age_group_override")
    .eq("id", playerId)
    .single();

  if (playerErr || !player) {
    return new Response(JSON.stringify({ error: "Player record not found" }), {
      status: 404,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const myAgeGroup = (player.age_group_override || computeAgeGroup(player.dob, season.current)).trim().toLowerCase();

  const today = saDate(); // YYYY-MM-DD in South Africa (the function itself runs in UTC)

  const { data: matches, error: matchesErr } = await adminClient
    .from("matches")
    .select(
      "id, opponent, home_away, venue, match_date, kickoff_time, division, competition, age_group, location_link, location_embed"
    )
    .gte("match_date", today)
    .order("match_date", { ascending: true })
    .order("kickoff_time", { ascending: true })
    .limit(50); // fetch generously; age-group filtering below trims to what's actually relevant

  if (matchesErr) {
    console.error("get-my-fixtures: failed to load fixtures", matchesErr);
    return new Response(JSON.stringify({ error: "Could not load fixtures - please try again." }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }

  const filtered = (matches ?? [])
    .filter((m) => (m.age_group ?? "").trim().toLowerCase() === myAgeGroup)
    .slice(0, 10);

  return new Response(JSON.stringify({ fixtures: filtered }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
});
