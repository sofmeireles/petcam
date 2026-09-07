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

// PUT/POST/DELETE with a JSON body — ActionController::API parses JSON bodies by default, no
// Rails-side config needed. Throws with any `errors`/`error` the API sent back (see e.g.
// Api::ScheduleController's 422 style) so callers can show it, not just "HTTP 422".
async function sendJSON(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res
      .json()
      .then((data) => (data.errors || [data.error]).filter(Boolean).join(", "))
      .catch(() => null);
    throw new Error(detail || `${path} → HTTP ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

const putJSON = (path, body) => sendJSON("PUT", path, body);
const postJSON = (path, body) => sendJSON("POST", path, body);
const deleteJSON = (path, body) => sendJSON("DELETE", path, body);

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

// --- Feeder schedule (Settings page) — see api/app/models/schedule_repository.rb ---

export function getSchedule() {
  return getJSON("/schedule");
}

// `entries` — the whole list, full-replace (same simple semantics as saveOverride below).
export function saveSchedule(entries) {
  return putJSON("/schedule", { meal_times: entries });
}

// --- Manual meal override (MealDetail's "corrigir à mão") — see
// api/app/models/override_repository.rb. Both return the recomputed meal so the caller can
// swap it straight into state without a second fetch. ---

export function saveOverride(date, time, { ate, diners, note }) {
  return putJSON(`/meals/${date}/${encodeURIComponent(time)}/override`, { ate, diners, note });
}

export function deleteOverride(date, time) {
  return deleteJSON(`/meals/${date}/${encodeURIComponent(time)}/override`);
}

// --- Web Push (missed-meal notifications) — see web/src/push.js for the subscribe flow that
// calls these. ---

export function getVapidPublicKey() {
  return getJSON("/push/vapid_public_key");
}

export function subscribeToPush(subscription) {
  return postJSON("/push/subscribe", subscription);
}

export function unsubscribeFromPush(endpoint) {
  return deleteJSON("/push/subscribe", { endpoint });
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
