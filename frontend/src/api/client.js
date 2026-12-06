/**
 * API client — all calls go through this module.
 *
 * URL resolution strategy:
 *  - Docker (production build): VITE_API_BASE_URL is not set at build time,
 *    so BASE = "/api". Nginx rewrites /api/* → http://backend:8000/*.
 *  - Local dev (vite dev server): BASE = "/api". Vite proxy rewrites
 *    /api/* → http://localhost:8000/*.
 *  - Override: set VITE_API_BASE_URL=http://localhost:8000 in .env.local
 *    to skip the proxy and call the backend directly (no /api prefix needed).
 */

// If VITE_API_BASE_URL ends with a slash or contains a full origin,
// we use it verbatim (no /api prefix). Otherwise fall back to /api.
const _envUrl = import.meta.env.VITE_API_BASE_URL;
const BASE = _envUrl ? _envUrl.replace(/\/$/, "") : "/api";

async function request(method, path, body) {
  const opts = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);

  const res = await fetch(`${BASE}${path}`, opts);

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      msg = err.detail || err.message || msg;
    } catch (_) {}
    throw new Error(msg);
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

// ── Health ──────────────────────────────────────────────────────────────────
export const fetchHealth = () => request("GET", "/health");

// ── Records ─────────────────────────────────────────────────────────────────
export const fetchRecords = () => request("GET", "/records");
export const fetchRecord = (id) => request("GET", `/records/${id}`);
export const createRecord = (payload) => request("POST", "/records", payload);

// ── Admin ───────────────────────────────────────────────────────────────────
export const rotateKey = () => request("POST", "/admin/rotate-key");
export const fetchKeyInfo = () => request("GET", "/admin/key-info");

// ── Logs ────────────────────────────────────────────────────────────────────
export const fetchLogs = (limit = 100) => request("GET", `/logs?limit=${limit}`);
