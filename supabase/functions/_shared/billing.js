// ---------------------------------------------------------------------------
// Pure billing/date/age logic for Garlandale FC.
//
// SAME FILE as the club app's src/lib/billing.js - copy it across whenever
// that one changes, so parents and staff always see the same age group and
// the same balance.
//
// Deliberately has ZERO dependencies on React, Supabase, or any other part
// of the app - just plain functions in, plain values out. That's what makes
// this file cleanly unit-testable (see the club app's billing.test.js) without dragging in
// the rest of the application (and its Supabase client, jsPDF, etc).
//
// Every function that depends on "today" accepts it as an optional
// parameter (defaulting to `new Date()`), so tests can pin a fixed date and
// get fully deterministic results instead of "it depends what day you run
// the test suite."
// ---------------------------------------------------------------------------

export const SEASON_START_MONTH = 0; // January (0-indexed)
export const SEASON_END_MONTH = 9;   // October (0-indexed) - last billable month of the season

// Garlandale FC's age-group ladder: single-year groups up to U10, then
// two-year groups from U12 (11-12) to U18 (17-18). 19-39 is Seniors and 40+
// is O40 - see computeAgeGroup().
// IMPORTANT: keep in step with club_age_group_for_season() in
// migrations/2026-12-season-rollover.sql and the Player Portal's copy in
// supabase/functions/_shared/billing.js.
const AGE_GROUP_BANDS = [
  { upTo: 7, label: "U7" },
  { upTo: 8, label: "U8" },
  { upTo: 9, label: "U9" },
  { upTo: 10, label: "U10" },
  { upTo: 12, label: "U12" },
  { upTo: 14, label: "U14" },
  { upTo: 16, label: "U16" },
  { upTo: 18, label: "U18" },
];

/** The club's groups in order, for dropdowns. */
export const AGE_GROUPS = ["U7", "U8", "U9", "U10", "U12", "U14", "U16", "U18", "Seniors", "O40"];

/**
 * Season to fall back on when the club's current season isn't known yet
 * (club settings still loading): the calendar year.
 */
export function fallbackSeason(today = new Date()) {
  return today.getUTCFullYear();
}

function toSeason(season) {
  if (typeof season === "number" && Number.isFinite(season)) return season;
  if (season instanceof Date && !isNaN(season.getTime())) return season.getUTCFullYear();
  const n = Number(season);
  return Number.isFinite(n) && n > 0 ? n : fallbackSeason();
}

/**
 * A player's age on 31 August of the season - the club's cutoff. A
 * birthday in September-December hasn't happened yet by then. Returns null
 * for a missing/invalid date of birth.
 */
export function ageAtSeasonCutoff(dob, season) {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  // UTC getters: date-only strings are parsed as UTC midnight (see the club app's billing.test.js).
  return toSeason(season) - birth.getUTCFullYear() - (birth.getUTCMonth() >= 8 ? 1 : 0);
}

/** The group for an age on 31 August. */
export function ageGroupForAge(age) {
  if (age === null || age === undefined || age <= 0) return "Unassigned";
  if (age >= 40) return "O40";
  if (age >= 19) return "Seniors";
  const band = AGE_GROUP_BANDS.find((b) => age <= b.upTo);
  return band ? band.label : "Seniors";
}

/**
 * A player's age group (U7 ... U18, Seniors, O40) for a season, from their
 * age on 31 August of that season:
 *   season 2027, born April 2014   -> 13 -> U14
 *   season 2027, born October 2014 -> 12 -> U12
 * `season` is the club's current season (club_settings.current_season);
 * groups only move when an Admin starts a new season.
 */
export function computeAgeGroup(dob, season) {
  return ageGroupForAge(ageAtSeasonCutoff(dob, season));
}

/**
 * The override to suggest for next season, for a player whose age group is
 * set by hand. "U<number>" overrides move up a year, keeping the player the
 * same distance from their real group; anything else (Seniors, custom text)
 * is kept as it is. Returns "" when the suggestion is simply the player's
 * real group next season, i.e. the override is no longer needed.
 */
export function suggestNextOverride(override, dob, nextSeason) {
  const current = String(override || "").trim();
  if (!current) return "";
  const m = /^U(\d+)$/i.exec(current);
  if (!m) return current;
  const n = Number(m[1]);
  const ageNow = ageAtSeasonCutoff(dob, toSeason(nextSeason) - 1);
  // The age the override stands for. One-year groups (and odd custom ones
  // like U11) mean exactly that age; for a two-year group (U12 = 11-12 ...)
  // it's the end of the group nearest the player's real age.
  let playsAs = n;
  if (n >= 12 && n <= 18 && n % 2 === 0) {
    if (ageNow === null || ageNow < n - 1) playsAs = n - 1;
    else if (ageNow > n) playsAs = n;
    else playsAs = ageNow;
  }
  const next = ageGroupForAge(playsAs + 1);
  const natural = computeAgeGroup(dob, nextSeason);
  return next === natural ? "" : next;
}

/** Computes a person's exact age in whole years as of `today`. */
export function computeExactAge(dob, today = new Date()) {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const hasHadBirthdayThisYear =
    today.getUTCMonth() > birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() >= birth.getUTCDate());
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

export function isOver40(dob, today = new Date()) {
  const age = computeExactAge(dob, today);
  return age !== null && age >= 40;
}

/**
 * Formats how long someone has been a member as "X years, Y months" (used
 * for the tenure/service indicator on a player's profile - not related to
 * billing, which is why this lives separately from the season math below).
 */
export function yearsOfService(joinDate, today = new Date()) {
  const join = new Date(joinDate);
  if (isNaN(join.getTime())) return "";
  let totalMonths = (today.getUTCFullYear() - join.getUTCFullYear()) * 12 + (today.getUTCMonth() - join.getUTCMonth());
  if (today.getUTCDate() < join.getUTCDate()) totalMonths -= 1;
  if (totalMonths < 0) return "Not yet started";

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;

  if (years === 0 && months === 0) return "Less than a month";
  const yearPart = years > 0 ? `${years} year${years === 1 ? "" : "s"}` : "";
  const monthPart = months > 0 ? `${months} month${months === 1 ? "" : "s"}` : "";
  return [yearPart, monthPart].filter(Boolean).join(", ");
}

/** Sort key used to order age groups sensibly: U7, U8, ... Seniors, O40, Unassigned last. */
export function ageGroupSortKey(g) {
  if (g === "Unassigned") return [4, 0];
  if (g === "O40") return [3, 0];
  if (g === "Seniors") return [2, 0];
  const m = /^U(\d+)$/.exec(g);
  if (m) return [0, Number(m[1])];
  return [1, g]; // custom override text, sorted alphabetically between U-groups and Seniors
}

export function sortAgeGroups(groups) {
  return [...groups].sort((a, b) => {
    const ka = ageGroupSortKey(a);
    const kb = ageGroupSortKey(b);
    if (ka[0] !== kb[0]) return ka[0] - kb[0];
    if (typeof ka[1] === "number" && typeof kb[1] === "number") return ka[1] - kb[1];
    return String(ka[1]).localeCompare(String(kb[1]));
  });
}

/**
 * Builds a timeline of active/inactive segments for a player from their
 * join date and status-change history. A player is assumed active from
 * their join date until the first logged status change; after that, each
 * logged change opens a new segment running until the next one (or to the
 * far future for the current, still-open segment).
 */
export function buildActiveSegments(joinDate, statusLog) {
  const join = new Date(joinDate);
  if (isNaN(join.getTime())) return [];
  const sorted = [...(statusLog || [])]
    .map((s) => ({ status: s.status, at: new Date(s.changedAt) }))
    .filter((s) => !isNaN(s.at.getTime()))
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const segments = [];
  let cursor = join;
  let cursorStatus = "active";
  for (const entry of sorted) {
    if (entry.at > cursor) {
      segments.push({ status: cursorStatus, start: cursor, end: entry.at });
      cursor = entry.at;
    }
    cursorStatus = entry.status;
  }
  segments.push({ status: cursorStatus, start: cursor, end: new Date(8640000000000000) });
  return segments;
}

export function monthHasActiveOverlap(segments, monthStart, monthEnd) {
  return segments.some((seg) => seg.status === "active" && seg.start < monthEnd && seg.end > monthStart);
}

/**
 * Season runs January (0) through October (9). November/December accrue
 * nothing. A player's very first billable season is pro-rated from their
 * start month; every season after that bills the full Jan-Oct run.
 * Balances are one continuous running total across every season a player
 * has been billed (unpaid amounts carry forward rather than resetting each
 * year). Any month fully covered by an inactive period is skipped entirely
 * - no fee accrues while paused, no matter how many times a player pauses
 * and returns.
 *
 * `billingStartDate` is optional and defaults to `joinDate` - this is what
 * lets a long-standing member's real join date (e.g. 1996) stay an honest
 * tenure record while billing only starts from whenever the club actually
 * wants it to (e.g. when this system went live), instead of retroactively
 * billing decades of "seasons" that predate any subscription system.
 * Active/inactive history is still read from the true `joinDate` onward,
 * in case a pause was ever logged before the billing start date.
 */
export function monthsDueBySeason(joinDate, statusLog, today = new Date(), billingStartDate = null) {
  const bySeason = {};
  const effectiveStart = new Date(billingStartDate || joinDate);
  if (isNaN(effectiveStart.getTime())) return bySeason;
  const segments = buildActiveSegments(joinDate, statusLog);
  const startYear = effectiveStart.getUTCFullYear();
  const startMonth = effectiveStart.getUTCMonth();
  if (startMonth > SEASON_END_MONTH && today.getUTCFullYear() === startYear) return bySeason;

  for (let y = startYear; y <= today.getUTCFullYear(); y++) {
    const firstMonthOfYear = y === startYear ? Math.min(startMonth, SEASON_END_MONTH + 1) : SEASON_START_MONTH;
    if (y === startYear && startMonth > SEASON_END_MONTH) continue;

    let endMonthExclusive;
    if (y < today.getUTCFullYear()) {
      endMonthExclusive = SEASON_END_MONTH + 1;
    } else {
      const currentMonth = today.getUTCMonth();
      endMonthExclusive = currentMonth > SEASON_END_MONTH ? SEASON_END_MONTH + 1 : currentMonth + 1;
    }

    let count = 0;
    for (let m = firstMonthOfYear; m < endMonthExclusive; m++) {
      // UTC-anchored month boundaries - matches how join dates (parsed as
      // UTC-midnight from date-only strings) and status-log timestamps
      // (stored as UTC instants) actually represent time, so a status
      // change logged near midnight lands in the same calendar month
      // no matter what timezone the calculation runs in.
      const monthStart = new Date(Date.UTC(y, m, 1));
      const monthEnd = new Date(Date.UTC(y, m + 1, 1));
      if (monthHasActiveOverlap(segments, monthStart, monthEnd)) count++;
    }
    if (count > 0) bySeason[y] = count;
  }
  return bySeason;
}

export function totalSeasonMonthsDue(joinDate, statusLog, today = new Date(), billingStartDate = null) {
  return Object.values(monthsDueBySeason(joinDate, statusLog, today, billingStartDate)).reduce((s, n) => s + n, 0);
}

/**
 * A tier's monthly fee for a season. Fees are kept per season
 * (tier.seasonFees = { 2026: 250, 2027: 300 }) so a new season's fee never
 * reprices an earlier one. A season with no fee set uses the closest
 * earlier season's fee; a season before every known fee uses the earliest
 * one; a tier with no per-season fees at all uses tier.monthlyFee.
 */
export function feeForSeason(tier, season) {
  if (!tier) return 0;
  const entries = Object.entries(tier.seasonFees || {})
    .map(([y, fee]) => [Number(y), Number(fee) || 0])
    .filter(([y]) => Number.isFinite(y))
    .sort((a, b) => a[0] - b[0]);
  if (entries.length === 0) return Number(tier.monthlyFee) || 0;
  let fee = entries[0][1];
  for (const [y, f] of entries) {
    if (y <= season) fee = f;
    else break;
  }
  return fee;
}

/**
 * What a player owes. The total is one running balance across every
 * season (unpaid amounts carry forward), split for display into:
 *   broughtForward - everything billed for seasons before the current one,
 *                    less payments made before the current season started
 *   seasonDue      - billed for the current season (and, until the next
 *                    season is started, any months after it)
 *   seasonPaid     - payments made since the current season started
 *   balance        = broughtForward + seasonDue - seasonPaid = due - paid
 *
 * `season` = { current: 2027, startedOn: "2026-12-11" } from club settings;
 * startedOn empty means 1 January of the current season.
 *
 * @param {any} player
 * @param {any[]} tiers
 * @param {Date} [today]
 * @param {{ current?: number, startedOn?: string } | null} [season]
 */
export function playerFinance(player, tiers, today = new Date(), season = null) {
  const current = toSeason(season?.current ?? fallbackSeason(today));
  const startedOn = season?.startedOn || `${current}-01-01`;
  const tier = (tiers || []).find((t) => t.id === player.tierId);
  const months = monthsDueBySeason(player.joinDate, player.statusLog, today, player.billingStartDate);

  let dueBefore = 0;
  let seasonDue = 0;
  for (const [y, count] of Object.entries(months)) {
    const amount = count * feeForSeason(tier, Number(y));
    if (Number(y) < current) dueBefore += amount;
    else seasonDue += amount;
  }

  let paidBefore = 0;
  let seasonPaid = 0;
  for (const p of player.payments || []) {
    const amount = Number(p.amount) || 0;
    // Payment dates are plain YYYY-MM-DD strings, so they compare as text.
    if (String(p.date || "").slice(0, 10) >= startedOn) seasonPaid += amount;
    else paidBefore += amount;
  }

  const due = dueBefore + seasonDue;
  const paid = paidBefore + seasonPaid;
  return {
    due,
    paid,
    balance: due - paid,
    fee: tier ? feeForSeason(tier, current) : 0,
    tierName: tier ? tier.name : "",
    season: current,
    seasonStartedOn: startedOn,
    broughtForward: dueBefore - paidBefore,
    seasonDue,
    seasonPaid,
  };
}

/**
 * Single source of truth for compliance status AND the human-readable
 * reason behind it - kept together deliberately so the badge color and its
 * tooltip explanation can never disagree with each other.
 */
/** @param {{ current?: number, startedOn?: string } | null} [season] */
function computeComplianceDetail(player, tiers, today = new Date(), season = null) {
  if (!player.active) {
    return { status: "inactive", reason: "Player is marked inactive." };
  }
  const { balance, fee } = playerFinance(player, tiers, today, season);
  if (!player.documentsComplete) {
    return { status: "red", reason: "Registration documents are incomplete." };
  }
  if (!player.tierId) {
    return { status: "amber", reason: "No subscription tier has been assigned yet." };
  }
  if (balance <= 0) {
    return { status: "green", reason: "Fully paid up." };
  }
  if (fee > 0 && balance <= fee) {
    return { status: "amber", reason: `Owes ${fmtMoneyLocal(balance)} — within one month's fee.` };
  }
  if (balance > 0) {
    return { status: "red", reason: `Owes ${fmtMoneyLocal(balance)} — more than one month's fee.` };
  }
  return { status: "green", reason: "Fully paid up." };
}

// Tiny local copy of the money formatter - kept minimal here rather than
// importing from lib/format.js, since billing.js is deliberately dependency-free.
function fmtMoneyLocal(n) {
  const v = Number(n) || 0;
  return (v < 0 ? "-" : "") + "R" + Math.abs(v).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** @param {any} player @param {any[]} tiers @param {Date} [today] @param {{ current?: number, startedOn?: string } | null} [season] */
export function complianceStatus(player, tiers, today = new Date(), season = null) {
  return computeComplianceDetail(player, tiers, today, season).status;
}

/** @param {any} player @param {any[]} tiers @param {Date} [today] @param {{ current?: number, startedOn?: string } | null} [season] */
export function complianceReason(player, tiers, today = new Date(), season = null) {
  return computeComplianceDetail(player, tiers, today, season).reason;
}

export const STATUS_LABEL = { green: "Compliant", amber: "Payment due", red: "Non-compliant", inactive: "Inactive" };
