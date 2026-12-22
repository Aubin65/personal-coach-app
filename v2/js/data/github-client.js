// Client de l'API Contents de GitHub, sans backend (ADR-0017) — même dépôt,
// même jeton que app/ (clé localStorage partagée : déjà connecté si app/ l'est).
export const REPO = "Aubin65/personal_coach";
const API = "https://api.github.com";
export const TOKEN_KEY = "coach_gh_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\n/g, ""));
  return new TextDecoder("utf-8").decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
const encPath = (p) => p.split("/").map(encodeURIComponent).join("/");

// Dernière lecture gardée dans le navigateur : relue hors réseau (salle sans réception).
const CACHE = "coach-v2-data";
async function cachePut(key, value) {
  try { const c = await caches.open(CACHE); await c.put(`https://cache.local/${key}`, new Response(JSON.stringify(value))); } catch { /* filet seulement */ }
}
async function cacheGet(key) {
  try { const c = await caches.open(CACHE); const r = await c.match(`https://cache.local/${key}`); return r ? r.json() : undefined; } catch { return undefined; }
}

// Réseau trop faible (salle en sous-sol) : au bout d'un moment on abandonne, et la lecture prend la copie du téléphone.
const READ_MS = 9000, WRITE_MS = 25000;
const within = (ms) => (AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});

async function request(path, options = {}) {
  const isRead = !options.method || options.method === "GET";
  return fetch(`${API}/repos/${REPO}/contents/${encPath(path)}`, {
    ...within(isRead ? READ_MS : WRITE_MS),
    ...(isRead ? { cache: "no-cache" } : {}),
    ...options,
    headers: { Authorization: `Bearer ${getToken()}`, Accept: "application/vnd.github+json", ...(options.headers || {}) },
  });
}
async function httpError(res, verb, path) {
  let detail = "";
  try { detail = (await res.json()).message || ""; } catch { /* rien */ }
  const e = new Error(`GitHub ${res.status} en ${verb} ${path}${detail ? ` : ${detail}` : ""}`);
  e.status = res.status;
  return e;
}

export function githubClient() {
  const client = {
    async get(path) {
      let res;
      try { res = await request(path); }
      catch (err) { const hit = await cacheGet(path); if (hit !== undefined) return hit; throw err; }
      if (res.status === 404) return null;
      if (!res.ok) throw await httpError(res, "lisant", path);
      const data = await res.json();
      const file = { content: b64decode(data.content), sha: data.sha };
      cachePut(path, file);
      return file;
    },
    async list(dir) {
      let res;
      try { res = await request(dir); }
      catch (err) { const hit = await cacheGet(`${dir}/`); if (hit !== undefined) return hit; throw err; }
      if (res.status === 404) return [];
      if (!res.ok) throw await httpError(res, "listant", dir);
      const out = (await res.json()).map((e) => ({ name: e.name, path: e.path, type: e.type }));
      cachePut(`${dir}/`, out);
      return out;
    },
    async put(path, content, message, sha = null) {
      const res = await request(path, { method: "PUT", body: JSON.stringify({ message, content: b64encode(content), ...(sha ? { sha } : {}) }) });
      if (!res.ok) throw await httpError(res, "écrivant", path);
      return res.json();
    },
    async del(path, message, sha) {
      const res = await request(path, { method: "DELETE", body: JSON.stringify({ message, sha }) });
      if (!res.ok && res.status !== 404) throw await httpError(res, "supprimant", path);
    },
    async dispatch(workflow) {
      const res = await fetch(`${API}/repos/${REPO}/actions/workflows/${workflow}/dispatches`, {
        ...within(WRITE_MS),
        method: "POST",
        headers: { Authorization: `Bearer ${getToken()}`, Accept: "application/vnd.github+json" },
        body: JSON.stringify({ ref: "main" }),
      });
      if (!res.ok) throw await httpError(res, "déclenchant", workflow);
    },
  };
  return client;
}

export async function verifyToken(token) {
  const res = await fetch(`${API}/repos/${REPO}`, { ...within(READ_MS), headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
  if (!res.ok) return false;
  const data = await res.json();
  return !!(data.permissions && data.permissions.push);
}
