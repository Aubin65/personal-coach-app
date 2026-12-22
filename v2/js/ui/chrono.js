// Chrono plein écran (prototype/chrono.prototype.html, variante A, retenue le 21/12) :
// for time, AMRAP, EMOM, circuit avec repos. Très gros chiffres, un gros bouton,
// bips (pas de vibration sur iPhone), écran gardé allumé, état gardé dans le
// téléphone : on peut fermer, verrouiller, revenir, le temps a continué.
import { startChrono, pauseChrono, resumeChrono, chronoStatus, chronoElapsed, lapChrono, addRound, addRest, skipRest, chronoResult, roundStart } from "../domain/chrono.js";
import { esc, ICON } from "./common.js";

const KEY = (k) => `cap_chrono_${k}`;
const COUNTDOWN_MS = 3000;
export const runningChrono = (key) => { try { return JSON.parse(localStorage.getItem(KEY(key)) || "null"); } catch { return null; } };

const fmt = (s, tenth = false) => {
  s = Math.max(0, s);
  const m = Math.floor(s / 60), r = s - m * 60;
  return `${String(m).padStart(2, "0")}:${String(Math.floor(r)).padStart(2, "0")}${tenth ? `<small>,${Math.floor((r % 1) * 10)}</small>` : ""}`;
};

let audio = null;
function beep(f = 880, d = 0.12) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.25, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + d);
    o.start(); o.stop(audio.currentTime + d);
  } catch { /* pas de son : tant pis */ }
}

/**
 * openChrono({ key, title, label, plan, stations: [[nom, prescription]], last, onDone(result) })
 * key : identifie le bloc (date + exercice) pour reprendre un chrono en cours.
 */
export function openChrono({ key, title, label, plan, stations = [], last = "", onDone }) {
  let c = runningChrono(key);
  if (c && JSON.stringify(c.plan) !== JSON.stringify(plan)) c = null;
  let extra = c ? c.extra || 0 : 0, lock = null, lastBeep = null, timer = null;
  document.querySelector(".chr-layer")?.remove();
  const layer = document.createElement("div");
  layer.className = "chr-layer layer";
  layer.innerHTML = `<div class="chr"><div class="chr-top"><div><div class="eyebrow">${esc(title)}</div><div class="fmt">${esc(label.replace(/ · \d+ stations$/, ""))}</div></div>
      <button class="chr-x" data-close aria-label="Fermer">${ICON.close}</button></div><div data-body></div><div data-ctl></div><p class="chr-note" data-note></p></div>`;
  document.getElementById("app").appendChild(layer);

  const keep = () => { if (c) localStorage.setItem(KEY(key), JSON.stringify(c)); else localStorage.removeItem(KEY(key)); };
  const wake = async () => { try { if (c && !lock && document.visibilityState === "visible") { lock = await navigator.wakeLock?.request("screen"); lock?.addEventListener?.("release", () => { lock = null; }); } } catch { lock = null; } };
  const onVis = () => { if (document.visibilityState === "visible") { wake(); paint(); } };
  document.addEventListener("visibilitychange", onVis);
  const close = () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVis); try { lock?.release(); } catch {} layer.remove(); };
  layer.close = close;

  const pips = (n, done, cur) => (n ? `<div class="chr-pips">${Array.from({ length: Math.min(n, 30) }, (_, i) => `<i class="${i < done ? "on" : i === done && cur ? "cur" : ""}"></i>`).join("")}</div>` : "");
  const stationList = (hi = -1) => stations.length ? `<div class="chr-st">${stations.map(([n, p], i) => `<div class="${i === hi ? "hi" : ""}"><span>${esc(n)}</span><span>${esc(p)}</span></div>`).join("")}</div>` : "";
  const lapsHTML = (laps) => {
    if (!laps.length) return "";
    const best = Math.min(...laps);
    return `<div class="chr-laps">${laps.map((x, i) => `<div class="${x === best && laps.length > 1 ? "best" : ""}"><small>TOUR ${i + 1}</small>${fmt(x)}</div>`).join("")}</div>`;
  };

  function sounds(st, now) {
    // Une clé par moment à signaler : un bip par moment, pas un par image.
    const sec = (v) => Math.ceil(v);
    let k = null, f = 880, d = 0.12;
    if (st.el < 0) { k = `cd${sec(-st.el)}`; if (sec(-st.el) === 0) { f = 1200; d = 0.3; } }
    else if (st.phase === "fini") { k = "fin"; f = 520; d = 0.6; }
    else if (c.plan.mode === "emom") { const m = st.minute; if (st.inLeft > c.plan.int_s - 0.4) { k = `m${m}`; f = 1200; d = 0.25; } else if (st.inLeft <= 3) k = `m${m}-${sec(st.inLeft)}`; }
    else if (st.phase === "repos" && st.restLeft <= 3) k = `r${c.laps.length}-${sec(st.restLeft)}`;
    else if (st.left != null && st.left <= 3 && st.left > 0) k = `l${sec(st.left)}`;
    if (st.el >= 0 && st.el < 0.4 && !k) { k = "go"; f = 1200; d = 0.3; }
    if (k && k !== lastBeep) { lastBeep = k; beep(f, d); }
  }

  function body(now) {
    const p = c.plan, st = chronoStatus(c, now);
    sounds(st, now);
    if (st.el < 0) return `<div class="chr-big"><div class="t">${Math.ceil(-st.el)}</div><div class="sub">Prêt…</div></div>${stationList()}`;
    if (st.phase === "fini") return finished(now, st);
    if (p.mode === "for_time") {
      const warn = st.left != null && st.left < 60;
      return `<div class="chr-big"><div class="t${warn ? " warn" : ""}">${fmt(st.el, true)}</div>
        <div class="sub">${st.phase === "pause" ? "En pause" : `Tour <b>${st.round}</b>${p.rounds ? ` sur ${p.rounds}` : ""}${st.left != null ? ` · reste ${fmt(st.left)} avant la limite` : ""}`}</div></div>
        ${pips(p.rounds, c.laps.length, true)}${stationList()}${lapsHTML(chronoResult(c, now).laps)}`;
    }
    if (p.mode === "amrap") return `<div class="chr-big"><div class="t${st.left < 60 ? " warn" : ""}">${fmt(st.left)}</div><div class="sub">${st.phase === "pause" ? "En pause" : "restant"} · <b>${c.rounds}</b> tour${c.rounds > 1 ? "s" : ""}</div></div>${stationList()}`;
    if (p.mode === "emom") {
      const hi = stations.length ? (st.minute - 1) % stations.length : -1;
      return `<div class="chr-big"><div class="t${st.inLeft <= 3 ? " warn" : ""}">${fmt(st.inLeft)}</div>
        <div class="sub">${st.phase === "pause" ? "En pause · " : ""}Minute <b>${st.minute}</b> sur ${p.n}${stations[hi] ? ` · ${esc(stations[hi][0])}` : ""}</div></div>
        ${pips(p.n, st.minute - 1, true)}${stationList(hi)}`;
    }
    if (st.phase === "repos") return `<div class="chr-big rest"><div class="t${st.restLeft <= 3 ? " warn" : ""}">${fmt(st.restLeft)}</div><div class="sub">Repos · tour <b>${st.round}</b>${p.rounds ? ` sur ${p.rounds}` : ""} ensuite</div></div>${pips(p.rounds, c.laps.length, false)}${stationList()}`;
    return `<div class="chr-big"><div class="t">${fmt(st.el - roundStart(c))}</div><div class="sub">${st.phase === "pause" ? "En pause · " : ""}Tour <b>${st.round}</b>${p.rounds ? ` sur ${p.rounds}` : ""} · total ${fmt(st.el)}</div></div>
      ${pips(p.rounds, c.laps.length, true)}${stationList()}${lapsHTML(chronoResult(c, now).laps)}`;
  }

  function finished(now, st) {
    const r = chronoResult({ ...c, extra }, now);
    const title2 = c.plan.mode === "amrap" ? "Temps écoulé" : st.capped ? "Limite atteinte" : "Terminé";
    const best = r.laps.length ? fmt(Math.min(...r.laps)) : "—";
    return `<div class="chr-big"><div class="t done">${fmt(st.el)}</div><div class="sub"><b>${title2}</b></div></div>
      <div class="chr-res"><div class="grid">
        <div><div class="k">${c.plan.mode === "amrap" ? "Score" : "Temps"}</div><div class="v">${c.plan.mode === "amrap" ? `${r.m_tours}${extra ? `+${extra}` : ""}` : fmt(r.m_time)}</div></div>
        <div><div class="k">Tours</div><div class="v">${r.m_tours}${c.plan.rounds ? `/${c.plan.rounds}` : c.plan.n ? `/${c.plan.n}` : ""}</div></div>
        ${r.laps.length ? `<div><div class="k">Meilleur tour</div><div class="v">${best}</div></div>` : ""}
        ${last ? `<div class="wide"><div class="k">Dernière fois</div><div class="v sm">${esc(last)}</div></div>` : ""}</div>
        ${c.plan.mode === "amrap" ? `<div class="chr-extra"><span>Répétitions du tour entamé</span><button data-x="-1">−</button><b>${extra}</b><button data-x="1">+</button></div>` : ""}
        ${lapsHTML(r.laps)}
        <p>Enregistré dans la séance : ${c.plan.mode === "amrap" ? "le score" : "le temps et les tours"}${r.laps.length ? ", et le temps de chaque tour" : ""}. Le coach le lit pour la suite.</p></div>`;
  }

  function controls(now) {
    if (!c) return `<div class="chr-ctl one"><button class="main" data-go>Démarrer<small>3 · 2 · 1, puis c'est parti</small></button></div>`;
    const p = c.plan, st = chronoStatus(c, now);
    if (st.phase === "fini") return `<div class="chr-ctl"><button class="side txt" data-reset>Refaire</button><button class="main" data-save>Enregistrer<small>dans la séance</small></button></div>`;
    if (st.el < 0) return `<div class="chr-ctl one"><button class="main stop" data-reset>Annuler</button></div>`;
    const paused = st.phase === "pause";
    const side = st.phase === "repos" ? `<button class="side" data-more>+15</button>` : `<button class="side" data-pause aria-label="${paused ? "Reprendre" : "Pause"}">${paused ? ICON.play : ICON.pause}</button>`;
    if (paused) return `<div class="chr-ctl">${side}<button class="main" data-pause>Reprendre</button></div>`;
    if (p.mode === "amrap") return `<div class="chr-ctl">${side}<button class="main" data-round>+1 tour<small>les répétitions en plus, à la fin</small></button></div>`;
    if (p.mode === "emom") return `<div class="chr-ctl one"><button class="main stop" data-pause>Pause</button></div>`;
    if (st.phase === "repos") return `<div class="chr-ctl">${side}<button class="main" data-skip>Repartir<small>passer le repos</small></button></div>`;
    const lastRound = p.rounds && st.round === p.rounds;
    return `<div class="chr-ctl">${side}<button class="main" data-lap>Tour ${st.round} fait<small>${lastRound ? "dernier tour" : p.mode === "circuit" && p.rest_s ? `puis ${p.rest_s} s de repos` : "touche n'importe où dans ce bouton"}</small></button></div>`;
  }

  // N'écrit que ce qui change : un bouton remplacé pendant qu'on appuie dessus perdrait l'appui.
  const shown = {};
  function put(sel, html) { if (shown[sel] === html) return; shown[sel] = html; layer.querySelector(sel).innerHTML = html; }
  function paint() {
    const now = Date.now();
    put("[data-body]", c ? body(now) : `<div class="chr-big"><div class="t">${c === null && plan.mode === "amrap" ? fmt(plan.dur_s) : plan.mode === "emom" ? fmt(plan.int_s) : "00:00"}</div><div class="sub">${esc(intro())}</div></div>${stationList()}`);
    put("[data-ctl]", controls(now));
    put("[data-note]", c && chronoStatus(c, now).phase !== "fini" ? "Le temps continue si tu fermes ou verrouilles le téléphone. Écran gardé allumé ; bips si le téléphone n'est pas en silencieux." : "");
  }
  function intro() {
    const p = plan;
    if (p.mode === "for_time") return `${p.rounds ? `${p.rounds} tours` : "Tous les tours"}, le plus vite possible${p.cap_s ? ` · limite ${p.cap_s / 60} min` : ""}`;
    if (p.mode === "amrap") return `${p.dur_s / 60} min : le plus de tours possible`;
    if (p.mode === "emom") return `${p.n} × ${p.int_s} s : une station au début de chaque intervalle`;
    return `${p.rounds ? `${p.rounds} tours` : "Tours"}${p.rest_s ? ` · ${p.rest_s} s de repos entre les tours` : ""}`;
  }

  layer.addEventListener("click", (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    const now = Date.now();
    if (b.dataset.close !== undefined) return close();
    if (b.dataset.go !== undefined) { beep(660, 0.05); c = startChrono(plan, now + COUNTDOWN_MS); extra = 0; lastBeep = null; wake(); }
    else if (b.dataset.reset !== undefined) { if (c && chronoElapsed(c, now) > 5 && !confirm("Effacer ce chrono et recommencer ?")) return; c = null; extra = 0; }
    else if (b.dataset.pause !== undefined) c = c.pausedAt != null ? resumeChrono(c, now) : pauseChrono(c, now);
    else if (b.dataset.lap !== undefined) { c = lapChrono(c, now); beep(990, 0.15); }
    else if (b.dataset.round !== undefined) { c = addRound(c, now); beep(990, 0.15); }
    else if (b.dataset.skip !== undefined) c = skipRest(c, now);
    else if (b.dataset.more !== undefined) c = addRest(c, 15);
    else if (b.dataset.x) { extra = Math.max(0, extra + Number(b.dataset.x)); c = { ...c, extra }; }
    else if (b.dataset.save !== undefined) { const r = chronoResult({ ...c, extra }, now); c = null; keep(); close(); onDone(r); return; }
    keep(); paint();
  });
  timer = setInterval(() => { if (c && layer.isConnected) { const st = chronoStatus(c, Date.now()); if (st.phase !== "fini" || !layer.querySelector(".chr-res")) paint(); } }, 200);
  if (c) wake();
  paint();
}
