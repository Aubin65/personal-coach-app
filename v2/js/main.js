// Point d'entrée : connexion, thème, navigation par hash, barre du bas, reprise après une mise en veille.
import { githubClient, getToken, setToken, verifyToken } from "./data/github-client.js";
import { mockClient } from "./data/mock-client.js";
import { createDrafts } from "./data/drafts.js";
import { createCtx } from "./ctx.js";
import { ICON, esc, errorText, flash } from "./ui/common.js";
import { watchViewport, isTyping } from "./ui/viewport.js";
import { todayISO } from "./domain/dates.js";
import { deepLinkRoute } from "./domain/deeplink.js";

const SCREENS = {
  aujourdhui: () => import("./ui/today.js"),
  seance: () => import("./ui/seance.js"),
  semaine: () => import("./ui/semaine.js"),
  forge: () => import("./ui/forge.js"),
  progres: () => import("./ui/progres.js"),
  blocs: () => import("./ui/blocs.js"),
  coach: () => import("./ui/coach.js"),
  saisie: () => import("./ui/saisies.js"),
};
const TAB_OF = { aujourdhui: "aujourdhui", saisie: "aujourdhui", seance: "aujourdhui", semaine: "semaine", forge: "semaine", progres: "progres", blocs: "progres", coach: "coach" };
const VIEW_CLASS = { aujourdhui: "v-today", saisie: "v-today", coach: "v-progres v-coach", blocs: "v-progres v-blocs" };
// Écrans où l'on fait une seule chose, avec son bouton en bas : pas de barre d'onglets, un retour en haut.
const isTask = ({ name, params }) => ["seance", "saisie", "forge"].includes(name) || (name === "blocs" && ["preparer", "retouche"].includes(params[0])) || (name === "coach" && params[0] === "chat");
// Écrans de lecture, relus tout seuls au retour dans l'app.
const isReading = ({ name, params }) => ["aujourdhui", "semaine", "progres", "coach"].includes(name) || (name === "blocs" && !params.length);

const query = new URLSearchParams(location.search);
const mock = query.has("mock");
const app = document.getElementById("app");
const drafts = createDrafts(localStorage);
let ctx = null, current = null, building = null, turn = 0;

// ---------------------------------------------------------------------------
// Thème : auto (jour la journée, salle le soir et en séance), ou forcé dans Réglages.
// ---------------------------------------------------------------------------
function applyTheme(route = parseRoute().name) {
  const pref = localStorage.getItem("cap_theme") || "auto";
  const h = new Date().getHours();
  const salle = pref === "salle" || (pref === "auto" && (route === "seance" || h >= 19 || h < 7));
  document.documentElement.className = salle ? "t-salle" : "t-jour";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", salle ? "#0b0c0b" : "#eceae4");
}

// ---------------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------------
function parseRoute() {
  const [name, ...rest] = (location.hash.slice(1) || "aujourdhui").split("/");
  return { name: SCREENS[name] ? name : "aujourdhui", params: rest.map(decodeURIComponent) };
}
function go(hash) { if (location.hash.slice(1) === hash) render(); else location.hash = hash; }

// Position de défilement : revenir à l'écran d'avant le rend où on l'avait laissé.
const trail = [], scrolls = new Map();
function scrollFor(hash) {
  if (trail[trail.length - 1] === hash) return null;
  if (trail[trail.length - 2] === hash) { trail.pop(); return scrolls.get(hash) || 0; }
  trail.push(hash);
  return 0;
}

const setTabs = (visible) => app.classList.toggle("no-tabs", !visible);
function paintTabs(active) {
  const nav = app.querySelector(".tabbar");
  nav.querySelectorAll(".tab").forEach((b) => { const on = b.dataset.nav === active; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
}
async function paintDot() {
  const pending = await ctx.pending().catch(() => []);
  app.querySelector('.tab[data-nav="coach"]')?.classList.toggle("due", pending.length > 0);
}
function shell() {
  const tab = (key, icon, label) => `<button class="tab" data-nav="${key}"><span class="ti">${icon}</span>${label}</button>`;
  app.innerHTML = `<main class="phone"></main><nav class="tabbar" aria-label="Navigation">${tab("aujourdhui", ICON.today, "Aujourd'hui")}${tab("semaine", ICON.week, "Semaine")}
    <button class="tab-add" data-plus aria-label="Ajouter">${ICON.plus}</button>
    ${tab("progres", ICON.prog, "Progrès")}${tab("coach", ICON.coach, "Coach")}</nav>${mock ? '<span class="mock-flag">MOCK · rien n\'est écrit</span>' : ""}`;
}

function mount(view, route, scroll) {
  // Un panneau ouvert (ajout, retouche, chrono) ne survit pas à un changement d'écran.
  app.querySelectorAll(".layer").forEach((l) => (l.close ? l.close() : l.remove()));
  applyTheme(route.name);
  setTabs(!isTask(route));
  app.querySelector(".phone").replaceWith(view);
  if (scroll) view.scrollTop = scroll;
}
const newView = (route) => { const v = document.createElement("main"); v.className = `phone ${VIEW_CLASS[route.name] || `v-${route.name}`}`; return v; };
const SKELETON = '<div class="skel" aria-label="Chargement"><i class="t"></i><i></i><i class="s"></i><i class="s"></i></div>';

/** Le nouvel écran se prépare à part, puis remplace l'ancien d'un coup ; un rendu dépassé par un autre est abandonné. */
async function render({ refresh = false } = {}) {
  const n = ++turn, route = parseRoute(), hash = location.hash.slice(1) || "aujourdhui";
  const old = app.querySelector(".phone");
  if (!old) shell();
  else if (trail.length) scrolls.set(trail[trail.length - 1], old.scrollTop);
  const scroll = refresh && old ? old.scrollTop : scrollFor(hash);
  ctx.today = (mock && query.get("today")) || todayISO();
  if (current && current.leave) current.leave();
  if (building) building.stale = true;
  const view = (building = newView(route));
  if (!isTask(route)) paintTabs(TAB_OF[route.name]);
  const slow = refresh ? null : setTimeout(() => { const wait = newView(route); wait.innerHTML = SKELETON; mount(wait, route); }, 220);
  try {
    const mod = await SCREENS[route.name]();
    if (n !== turn) return;
    current = mod;
    await mod.render(view, ctx, route.params);
    if (n !== turn) return;
    clearTimeout(slow);
    mount(view, route, scroll);
    if (mod.mounted) mod.mounted();
  } catch (err) {
    if (n !== turn) return;
    console.error(err);
    if (refresh) return; // on garde l'écran déjà affiché
    view.onclick = null;
    view.innerHTML = `<div class="error-box"><h2>Impossible de charger</h2><p>${esc(errorText(err))}</p><button data-retry>Réessayer</button>${err.status === 401 ? '<button class="alt" data-login>Changer le jeton</button>' : ""}</div>`;
    mount(view, route);
    setTabs(true);
  } finally { clearTimeout(slow); }
  paintDot();
}

app.addEventListener("click", async (ev) => {
  const nav = ev.target.closest("[data-nav]");
  if (nav) {
    // Toucher l'onglet déjà ouvert remonte en haut.
    if (nav.classList.contains("tab") && nav.dataset.nav === (location.hash.slice(1) || "aujourdhui")) { app.querySelector(".phone").scrollTo({ top: 0, behavior: "smooth" }); return; }
    go(nav.dataset.nav);
    return;
  }
  if (ev.target.closest("[data-plus]")) { (await import("./ui/saisies.js")).openPlus(ctx); return; }
  if (ev.target.closest("[data-login]")) { loginScreen(); return; }
  if (ev.target.closest("[data-retry]")) { ctx.invalidate(); render(); }
});

// ---------------------------------------------------------------------------
// Connexion
// ---------------------------------------------------------------------------
function loginScreen(error = "", value = "") {
  applyTheme("aujourdhui");
  setTabs(false);
  app.innerHTML = `<main class="phone"><form class="login"><h1>Sillage</h1>
    <p>Colle ton jeton GitHub (le même que pour l'app actuelle) : il reste sur ce téléphone.</p>
    <input name="token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" value="${esc(value)}" aria-label="Jeton GitHub">
    ${error ? `<p class="err">${esc(error)}</p>` : ""}<button>Se connecter</button></form></main>`;
  app.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const token = e.target.token.value.trim();
    if (!token) return;
    e.target.querySelector("button").disabled = true;
    try {
      if (!(await verifyToken(token))) return loginScreen("Jeton refusé, ou sans droit d'écriture sur le dépôt.");
    } catch { return loginScreen("Pas de réseau : le jeton n'a pas pu être vérifié. Réessaie dans un instant.", token); }
    setToken(token);
    start();
  });
}

/** Ouvre l'écran d'un lien de notification et retire ?go=… de l'adresse (le reste, ?mock=1 compris, est gardé). */
function followDeepLink(search) {
  const route = deepLinkRoute(search, ctx ? ctx.today : todayISO());
  if (!route) return false;
  const q = new URLSearchParams(location.search);
  for (const k of ["go", "date", "slot"]) q.delete(k);
  history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}#${route}`);
  ctx.invalidate();
  render();
  return true;
}

// ---------------------------------------------------------------------------
// Saisies gardées hors réseau, et données fraîches au retour dans l'app
// ---------------------------------------------------------------------------
let syncing = false;
async function syncDrafts() {
  if (syncing || !ctx || parseRoute().name === "seance") return; // la séance ouverte s'envoie elle-même
  syncing = true;
  try {
    const { sent } = await drafts.sync(ctx.repo);
    if (!sent) return;
    ctx.invalidate("session", "conversation");
    flash("Ce que tu avais saisi sans réseau vient d'être envoyé.");
    if (isReading(parseRoute()) && !isTyping() && !app.querySelector(".layer")) render({ refresh: true });
  } finally { syncing = false; }
}
const STALE_MS = 60000;
let hiddenAt = 0;
function onVisible() {
  if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
  if (!ctx || !hiddenAt || Date.now() - hiddenAt < STALE_MS) return;
  hiddenAt = 0;
  // Le coach a pu écrire entre-temps, et le jour a pu changer.
  ctx.invalidate();
  if (isReading(parseRoute()) && !isTyping() && !app.querySelector(".layer")) render({ refresh: true });
  syncDrafts();
}

let started = false;
function start() {
  ctx = createCtx(mock ? mockClient() : githubClient(), { mock });
  ctx.drafts = drafts;
  ctx.nav = { go, back: (fallback) => (trail.length > 1 ? history.back() : go(fallback)), tabs: setTabs, theme: applyTheme };
  if (mock) window.capCtx = ctx; // vérifications locales uniquement
  app.innerHTML = "";
  if (!started) {
    started = true;
    window.addEventListener("hashchange", () => render());
    window.addEventListener("online", syncDrafts);
    document.addEventListener("visibilitychange", onVisible);
  }
  if (!followDeepLink(location.search)) render();
  setTimeout(syncDrafts, 2500);
}

watchViewport();
if (!mock && !getToken()) loginScreen(); else start();

// Pas de zoom : iOS ignore user-scalable=no, on bloque le pincement ici (le double-tap est coupé en CSS).
for (const ev of ["gesturestart", "gesturechange"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
if ("serviceWorker" in navigator && !mock) {
  const reg = navigator.serviceWorker.register("service-worker.js").catch(() => null);
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "visible") (await reg)?.update().catch(() => {}); });
  // Une nouvelle version vient de s'installer : on recharge, sauf au milieu d'une saisie (ce sera à la prochaine ouverture).
  let first = !navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (first) { first = false; return; }
    if (!ctx || (isReading(parseRoute()) && !isTyping() && !app.querySelector(".layer"))) location.reload();
  });
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "deeplink" && ctx) followDeepLink(new URL(e.data.url).search); });
}
