// Thin fetch wrappers around the Rails API. Same origin (nginx proxies /api/* to the
// Rails app), so no base URL/CORS config needed — see README > "Arquitetura".

const BASE = "/api";

async function getJSON(path) {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) {
    throw new Error(`${path} → HTTP ${res.status}`);
  }
  return res.json();
}

export function getStatus() {
  return getJSON("/status");
}

export function getMeals({ from, to } = {}) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  return getJSON(`/meals${qs ? `?${qs}` : ""}`);
}

export function getMealsForDate(date) {
  return getJSON(`/meals/${date}`);
}

// Local calendar date as YYYY-MM-DD (not UTC — meal times are local, see meal_report.py).
export function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
