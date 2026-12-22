// Point d'entrée : connexion, thème, navigation par hash, barre du bas.
import { githubClient, getToken, setToken, verifyToken } from "./data/github-client.js";
import { mockClient } from "./data/mock-client.js";
import { createCtx } from "./ctx.js";
import { ICON, esc } from "./ui/common.js";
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

const mock = new URLSearchParams(location.search).has("mock");
const app = document.getElementById("app");
let ctx = null;
let current = null;

// Thème : réglage auto (jour la journée, salle le soir et en séance), ou forcé.
export function applyTheme(route) {
  const pref = localStorage.getItem("cap_theme") || "auto";
  const h = new Date().getHours();
  const salle = pref === "salle" || (pref === "auto" && (route === "seance" || h >= 19 || h < 7));
  app.className = salle ? "t-salle" : "t-jour";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", salle ? "#0b0c0b" : "#eceae4");
  app.classList.toggle("in-session", route === "seance");
}

function parseRoute() {
  const [name, ...rest] = (location.hash.slice(1) || "aujourdhui").split("/");
  return { name: SCREENS[name] ? name : "aujourdhui", params: rest.map(decodeURIComponent) };
}

export function go(hash) { if (location.hash.slice(1) === hash) render(); else location.hash = hash; }

function tabbar(active, pendingCount) {
  const tab = (key, icon, label) => `<button class="tab${active === key ? " on" : ""}" data-nav="${key}">${icon}${label}${key === "coach" && pendingCount ? '<i class="dot"></i>' : ""}</button>`;
  return `<nav class="tabbar">${tab("aujourdhui", ICON.today, "Aujourd'hui")}${tab("semaine", ICON.week, "Semaine")}
    <button class="tab-add" data-plus aria-label="Ajouter">${ICON.plus}</button>
    ${tab("progres", ICON.prog, "Progrès")}${tab("coach", ICON.coach, "Coach")}</nav>`;
}

async function render() {
  const route = parseRoute();
  applyTheme(route.name);
  ctx.today = (mock && new URLSearchParams(location.search).get("today")) || todayISO();
  if (current && current.leave) current.leave();
  document.body.classList.remove("chat-open");
  app.innerHTML = `<div class="phone v-${route.name === "aujourdhui" || route.name === "saisie" ? "today" : route.name === "coach" ? "progres" : route.name === "blocs" ? "progres v-blocs" : route.name}"><div class="loading">…</div></div>${tabbar(TAB_OF[route.name])}${mock ? '<span class="mock-flag">MOCK · rien n\'est écrit</span>' : ""}`;
  try {
    const mod = await SCREENS[route.name]();
    current = mod;
    const view = app.querySelector(".phone");
    await mod.render(view, ctx, route.params);
    ctx.pending().then((p) => {
      const dot = p.length && !app.querySelector('.tab[data-nav="coach"] .dot');
      if (dot) app.querySelector('.tab[data-nav="coach"]')?.insertAdjacentHTML("beforeend", '<i class="dot"></i>');
    }).catch(() => {});
  } catch (err) {
    console.error(err);
    app.querySelector(".phone").innerHTML = `<div class="error-box"><h2>Impossible de charger</h2><p>${esc(err.message)}</p><button data-retry>Réessayer</button></div>`;
  }
}

app.addEventListener("click", async (ev) => {
  const nav = ev.target.closest("[data-nav]");
  if (nav) { go(nav.dataset.nav); return; }
  if (ev.target.closest("[data-plus]")) { (await import("./ui/saisies.js")).openPlus(ctx); return; }
  if (ev.target.closest("[data-retry]")) { ctx.invalidate(); render(); }
});

function loginScreen(errorText = "") {
  applyTheme("aujourdhui");
  app.innerHTML = `<div class="phone"><form class="login"><h1>Sillage</h1>
    <p>Colle ton jeton GitHub (le même que pour l'app actuelle) : il reste sur ce téléphone.</p>
    <input name="token" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…">
    ${errorText ? `<p class="err">${esc(errorText)}</p>` : ""}<button>Se connecter</button></form></div>`;
  app.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const token = e.target.token.value.trim();
    if (!token) return;
    if (!(await verifyToken(token).catch(() => false))) { loginScreen("Jeton refusé, ou sans droit d'écriture sur le dépôt."); return; }
    setToken(token);
    start();
  });
}

/** Ouvre l'écran d'un lien de notification et retire ?go=… de l'adresse (le reste, ?mock=1 compris, est gardé). */
function followDeepLink(search) {
  const route = deepLinkRoute(search, ctx ? ctx.today : todayISO());
  if (!route) return;
  const q = new URLSearchParams(location.search);
  for (const k of ["go", "date", "slot"]) q.delete(k);
  history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}#${route}`);
  render();
}

function start() {
  ctx = createCtx(mock ? mockClient() : githubClient(), { mock });
  if (deepLinkRoute(location.search, ctx.today)) { followDeepLink(location.search); window.addEventListener("hashchange", render); return; }
  if (mock) window.capCtx = ctx; // vérifications locales uniquement
  window.addEventListener("hashchange", render);
  render();
}

if (!mock && !getToken()) loginScreen(); else start();

// Pas de zoom : iOS ignore user-scalable=no, on bloque le pincement ici (le double-tap est coupé en CSS).
for (const ev of ["gesturestart", "gesturechange"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
if ("serviceWorker" in navigator && !mock) {
  navigator.serviceWorker.register("service-worker.js").catch(() => {});
  navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "deeplink" && ctx) followDeepLink(new URL(e.data.url).search); });
}

// Clavier du téléphone. Deux cas sur iPhone : soit la page rétrécit (app sur
// l'écran d'accueil), soit le clavier passe par-dessus (Safari). On le repère
// au champ de saisie actif, et on mesure ce qu'il cache encore (--kb, souvent 0).
// Clavier ouvert : la barre d'onglets se retire, la zone de texte se pose en bas
// de la partie visible.
const isField = (el) => el && el.matches && el.matches("input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable]");
// Défaut d'iOS 26 (app sur l'écran d'accueil) : une fois le clavier fermé, la page
// ne reprend pas toute la hauteur et la barre d'onglets reste en l'air, au milieu
// de l'écran. Parade connue : masquer puis réafficher la page, ce qui force iOS à
// remesurer l'écran. On garde la position de défilement.
let kbWasOpen = false;
function remeasure() {
  const y = window.scrollY;
  document.body.style.display = "none";
  void document.body.offsetHeight;
  document.body.style.display = "";
  window.scrollTo(0, y);
}
function onKb(target) {
  const vv = window.visualViewport;
  const open = isField(target && target.nodeType ? target : document.activeElement);
  if (kbWasOpen && !open) setTimeout(remeasure, 300);
  kbWasOpen = open;
  const kb = open && vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
  document.documentElement.style.setProperty("--kb", `${kb}px`);
  document.body.classList.toggle("kb-open", open);
}
document.addEventListener("focusin", (e) => {
  onKb(e.target);
  if (e.target.matches && e.target.matches("[data-draft]")) setTimeout(() => { onKb(); window.scrollTo(0, document.body.scrollHeight); }, 350);
});
document.addEventListener("focusout", () => setTimeout(() => onKb(), 50));
if (window.visualViewport) { window.visualViewport.addEventListener("resize", () => onKb()); window.visualViewport.addEventListener("scroll", () => onKb()); }
