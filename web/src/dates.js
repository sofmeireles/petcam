// Local calendar dates as YYYY-MM-DD (not UTC — meal times are local, see meal_report.py).

const pad = (n) => String(n).padStart(2, "0");

export function toISODate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// "2026-09-03" → local-midnight Date (new Date("2026-09-03") would be UTC midnight).
export function parseISODate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now = new Date()) {
  return toISODate(now);
}

export function isoDaysAgo(n, now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() - n);
  return toISODate(d);
}

// [[date, items]] with days sorted (oldest first, or newest first) and each day's items
// sorted by time.
export function groupByDate(items, { newestFirst = false } = {}) {
  const byDate = new Map();
  for (const item of items) {
    if (!byDate.has(item.date)) byDate.set(item.date, []);
    byDate.get(item.date).push(item);
  }
  const dir = newestFirst ? -1 : 1;
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? -dir : dir))
    .map(([date, dayItems]) => [date, [...dayItems].sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0))]);
}
