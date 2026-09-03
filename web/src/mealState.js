// Derives the design's 4 visual states (pending / missed / one / both) and the per-cat rows
// from a meal object as returned by the API (see api/app/models/meal_repository.rb#build_meal).
// meal.diners is guaranteed non-empty whenever meal.status === "eaten" (see diners_for there).

import { CATS, catByApiValue } from "./cats";

export function mealState(meal) {
  if (meal.status === "pending") return "pending";
  if (meal.status === "unknown") return "unknown";
  if (meal.status === "missed") return "missed";
  const distinctCats = new Set((meal.diners || []).map((d) => d.cat).filter(Boolean));
  return distinctCats.size >= 2 ? "both" : "one";
}

// Always returns one row per known cat (CATS order), so the UI can render "ainda não comeu"
// for whichever cat has no matching diner — same shape the design's per-cat cards expect.
export function catRows(meal) {
  const diners = meal.diners || [];
  return CATS.map((cat) => {
    const diner = diners.find((d) => d.cat === cat.apiValue);
    return {
      ...cat,
      ate: !!diner,
      bowl: diner ? diner.bowl : null,
      mismatch: diner ? diner.mismatch : false,
    };
  });
}

function mealDateTime(meal) {
  const [y, m, d] = meal.date.split("-").map(Number);
  const [h, min] = meal.time.split(":").map(Number);
  return new Date(y, m - 1, d, h, min, 0, 0);
}

function isToday(meal) {
  const now = new Date();
  const [y, m, d] = meal.date.split("-").map(Number);
  return now.getFullYear() === y && now.getMonth() === m - 1 && now.getDate() === d;
}

export function fmtOverdue(ms) {
  const h = Math.floor(ms / 3_600_000);
  const min = Math.floor((ms % 3_600_000) / 60_000);
  return `+${h}H${String(min).padStart(2, "0")}`;
}

// How long after meal_at we still call it "checking" instead of "no data" — gives
// meal_report.py's cron (every 15min) room to catch up before the app calls it unknown.
const CHECKING_GRACE_MS = 20 * 60_000;

// `now` is threaded through explicitly (rather than read here) so callers can drive it off
// useMinuteTick and get a live-updating overdue duration without this function needing state.
export function badgeText(meal, now = new Date()) {
  const state = mealState(meal);
  if (state === "both") return "OS DOIS COMERAM!";
  if (state === "one") {
    const diner = catRows(meal).find((c) => c.ate);
    return diner ? `SÓ O ${diner.name.toUpperCase()} COMEU` : "";
  }
  if (state === "missed") {
    if (!isToday(meal)) return "FALHOU";
    return fmtOverdue(now - mealDateTime(meal));
  }
  if (state === "unknown") {
    return now - mealDateTime(meal) < CHECKING_GRACE_MS ? "A VERIFICAR…" : "SEM REGISTO";
  }
  return "";
}

export { catByApiValue };
