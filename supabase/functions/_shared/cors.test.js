// cors.test.js - run with: deno test supabase/functions/_shared/
import { buildCorsHeaders, isAllowedOrigin } from "./cors.js";
function assertEquals(a, e, m) { const x = JSON.stringify(a), y = JSON.stringify(e); if (x !== y) throw new Error(`${m}: expected ${y}, got ${x}`); }

Deno.test("allows the club's own domains", () => {
  assertEquals(isAllowedOrigin("https://gfcplayers.co.za"), true, "apex");
  assertEquals(isAllowedOrigin("https://www.gfcplayers.co.za"), true, "www");
});

Deno.test("allows this project's Vercel deployments in the club's team", () => {
  assertEquals(isAllowedOrigin("https://garlandale-player-app-garlandalefc.vercel.app"), true, "project alias");
  assertEquals(isAllowedOrigin("https://garlandale-player-app-a1b2c3d4e-garlandalefc.vercel.app"), true, "deployment");
  assertEquals(isAllowedOrigin("https://garlandale-player-app-git-main-garlandalefc.vercel.app"), true, "branch preview");
  assertEquals(isAllowedOrigin("https://garlandale-player-app-git-fix-cors-garlandalefc.vercel.app"), true, "branch with dashes");
});

Deno.test("rejects look-alike Vercel sites anyone could create", () => {
  // All of these matched the old rule.
  assertEquals(isAllowedOrigin("https://garlandale-player-app-evil.vercel.app"), false, "other project");
  assertEquals(isAllowedOrigin("https://garlandale-player-appx.vercel.app"), false, "suffixed name");
  assertEquals(isAllowedOrigin("https://garlandale-player-app-git-main-attacker.vercel.app"), false, "other team's preview");
  assertEquals(isAllowedOrigin("https://garlandale-player-app.vercel.app"), false, "bare project name (not tied to the team)");
  // Never matched, still mustn't.
  assertEquals(isAllowedOrigin("https://garlandale-player-app-garlandalefc.vercel.app.evil.com"), false, "suffix trick");
  assertEquals(isAllowedOrigin("http://garlandale-player-app-garlandalefc.vercel.app"), false, "plain http");
  assertEquals(isAllowedOrigin("https://evil.com/?https://gfcplayers.co.za"), false, "embedded");
  assertEquals(isAllowedOrigin("https://gfcplayers.co.za.evil.com"), false, "club domain prefix");
  assertEquals(isAllowedOrigin(""), false, "empty");
  assertEquals(isAllowedOrigin(null), false, "missing");
});

Deno.test("localhost only when switched on", () => {
  assertEquals(isAllowedOrigin("http://localhost:5500", { allowLocalhost: false }), false, "off");
  assertEquals(isAllowedOrigin("http://localhost:5500", { allowLocalhost: true }), true, "on");
  assertEquals(isAllowedOrigin("http://localhost:8080", { allowLocalhost: true }), false, "unlisted port");
  assertEquals(isAllowedOrigin("http://localhost:5500"), false, "default is off");
});

Deno.test("unknown origins get the production domain, never a wildcard or their own", () => {
  const req = new Request("https://x.supabase.co/functions/v1/f", { headers: { Origin: "https://garlandale-player-app-evil.vercel.app" } });
  assertEquals(buildCorsHeaders(req)["Access-Control-Allow-Origin"], "https://www.gfcplayers.co.za", "fallback");
  const ok = new Request("https://x.supabase.co/functions/v1/f", { headers: { Origin: "https://gfcplayers.co.za" } });
  assertEquals(buildCorsHeaders(ok)["Access-Control-Allow-Origin"], "https://gfcplayers.co.za", "echo allowed");
});
