// Forge (VERDICTS 6, retenue le 21/12) : 1 · Ma semaine (créneaux, matchs du planning,
// envies) → 2 · Squelette (placé par le coach, retouchable) → validée. Plus l'éditeur
// des semaines types (#forge/type).
import { composeWeek, templateFromWeek } from "../domain/week-template.js";
import { forgeRequest, skeletonSessions, objectiveTags, weekToWrite, paintCell, initialPlacement } from "../domain/forge.js";
import { placeSessions, slotReason, slotAllowed } from "../domain/placement.js";
import { addDays, mondayOf, weekDates, dayShort, ddmm, localStamp } from "../domain/dates.js";
import { plannedText } from "../domain/proposal.js";
import { TEMPLATES_PATH } from "../ctx.js";
import { WEEK_SLOTS } from "./semaine.js";
import { currentBlock } from "./today.js";
import { blockOverview, weekForm } from "../domain/block.js";
import { esc, flash } from "./common.js";
import { openAdjust } from "./adjust.js";

const ADJUST_WEEK = ["Moins de volume", "Plus de volume", "Séances plus courtes", "Plus de cardio", "Plus de haut du corps", "Rien de lourd la veille du club", "Changer un exercice", "Une séance de moins", "Une séance de plus"];
import { groupBlocks, formatLabel } from "../domain/session-model.js";

const NOTES_PATH = "data/config/forge-week-notes.json";
const TOOLS = [["club", "Club", "entraînement, le soir"], ["match", "Match", "toute la journée"], ["p", "Pris", "perso, boulot"], ["l", "Libre", "effacer"]];
const ENVIES = ["Plus de souffle", "Semaine légère"];
const POLL_MS = 20000;
const LOCAL = (monday) => `cap_forge_${monday}`;

let S = null;
let pollTimer = null;

const prog = (n) => `<div class="prog"><span>Étape ${n} sur 2</span><div class="bar"><i style="width:${n * 50}%"></i></div></div>`;
const head = () => `<div class="head"><span></span><span>Midi</span><span>Soir</span></div>`;
const dn = (w, i) => `<div class="dn${w[i].m === "match" ? " match" : ""}">${dayShort(w[i].date)}${w[i].date ? `<small>${ddmm(w[i].date)}</small>` : ""}</div>`;
const strip = (w) => w.map(({ m, s }) => ({ m, s }));
const same = (a, b) => JSON.stringify(strip(a)) === JSON.stringify(strip(b));
const toolsBar = (noMatch) => `<div class="tools${noMatch ? " three" : ""}">${TOOLS.filter((t) => !(noMatch && t[0] === "match")).map(([k, l, sub]) => `<button class="tool t-${k}${S.tool === k ? " on" : ""}" data-tool="${k}"><i></i><b>${l}</b><small>${sub}</small></button>`).join("")}</div>`;

function grid(w, attr, isType) {
  return w.map((day, i) => {
    const dl = isType ? `<div class="dn">${["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"][i]}</div>` : dn(w, i);
    if (day.m === "match") return `<div class="day">${dl}<button class="cell match wide" data-${attr}="${i}|m"><b>Match</b><small>${day.match && !day.match.added ? `${esc(day.match.opponent)}${day.match.home_away ? ` · ${day.match.home_away === "Domicile" ? "domicile" : "extérieur"}` : ""}` : "ajouté par toi"}</small></button></div>`;
    return `<div class="day">${dl}${["m", "s"].map((s) => {
      const v = day[s];
      const inner = v === "club" ? "<b>Club</b><small>entraînement</small>" : v === "p" ? "pris" : "<small>libre</small>";
      return `<button class="cell ${v === "club" ? "fix" : v === "p" ? "pris" : "empty"}" data-${attr}="${i}|${s}">${inner}</button>`;
    }).join("")}</div>`;
  }).join("");
}

// ---------------------------------------------------------------------------
// Étape 1 · Ma semaine
// ---------------------------------------------------------------------------
function s1() {
  const base = S.template;
  const composed = composeWeek(base, S.played, S.monday);
  const match = S.w.find((d) => d.match && !d.match.added);
  return `<div class="top"><div class="eyebrow">Forge · semaine du ${ddmm(S.monday)}</div><h1>Ma semaine</h1><p>Choisis ce que tu ajoutes, puis touche les cases.</p></div>${prog(1)}
    <div class="wkpick"><button data-wk="-7" aria-label="Semaine précédente">‹</button><span>Semaine du <b>${ddmm(S.monday)}</b><small>${match ? `Match : ${esc(match.match.opponent)} · ${dayShort(match.date).toLowerCase()}.` : "Pas de match au planning"}</small></span><button data-wk="7" aria-label="Semaine suivante">›</button></div>
    <button class="from" data-type><span>Pré-remplie depuis <b>${esc(base.name)}</b> et le planning des matchs</span><span>Semaine type ›</span></button>
    ${toolsBar()}${head()}<div class="days" style="margin-top:4px">${grid(S.w, "paint", false)}</div>
    <p class="hint">Un match prend la journée. Toucher une case déjà remplie avec le même choix la vide.</p>
    ${same(S.w, composed) ? "" : `<div class="diffbar"><span>Cette semaine s'écarte de « ${esc(base.name)} ».</span><button data-resetw>Revenir à la semaine type</button><button data-savetype>En faire ma semaine type</button></div>`}
    <div class="mini"><b>Envies particulières <span style="font-weight:400;color:var(--muted)">facultatif</span></b><div class="chips">${ENVIES.map((c) => `<button class="${S.envies.includes(c) ? "on" : ""}" data-envie="${c}">${c}</button>`).join("")}</div>
      <textarea class="envie" data-consigne rows="2" placeholder="Autre chose ? Ex. : plus de gainage, rien de lourd vendredi">${esc(S.consigne)}</textarea></div>
    <div class="foot" style="grid-template-columns:1fr"><button class="main" data-build>${S.pending ? "Refaire le squelette" : "Construire ma semaine"}</button>
      ${S.pending ? `<button class="sec2" data-step2>Voir le squelette proposé ›</button>` : ""}</div>`;
}

// ---------------------------------------------------------------------------
// Étape 2 · Squelette
// ---------------------------------------------------------------------------
function objCard() {
  const obj = S.objectives;
  if (!obj.length) return "";
  return `<div class="objs"><button class="oh" data-objopen><span><b>Objectifs du bloc ${esc(S.block.label)}</b><small>${obj.length} objectifs · ${S.objOpen ? "masquer" : "voir"}</small></span><span>${S.objOpen ? "−" : "+"}</span></button>
    ${S.objOpen ? obj.map((o, i) => `<div class="ob"><span class="t">${esc(o.text.split(" (")[0])}</span><span class="src">${S.sessions.filter((se) => S.P[se.id] && objectiveTags(se, obj).includes(i)).length} séance(s)</span></div>`).join("") : ""}</div>`;
}
// Aperçu d'une séance proposée : les blocs tels qu'ils se feront (circuit, superset…), et pour chaque exercice
// la raison donnée par le coach (`why`, sinon ses notes).
function preview(session) {
  const ex = session.exercises || [];
  return `<div class="prev">${groupBlocks(ex).map((b) => {
    const head = formatLabel(ex[b.items[0]], b.items.length);
    const items = b.items.map((i) => {
      const e = ex[i], why = e.why || e.notes;
      return `<div class="pe"><div class="pl"><b>${esc(e.name)}</b><span>${esc(plannedText(e))}</span></div>${why ? `<small>${esc(why)}</small>` : ""}</div>`;
    }).join("");
    return head ? `<div class="pb"><div class="ph">${esc(head)}</div>${items}</div>` : items;
  }).join("")}</div>`;
}
// Sous-titre d'une case du squelette : le format marquant de la séance, sinon son nombre d'exercices (pas de durée).
function sessionHint(session) {
  const ex = session.exercises || [];
  const block = groupBlocks(ex).find((b) => b.kind === "circuit") || groupBlocks(ex).find((b) => b.kind === "superset");
  if (block) return block.kind === "circuit" ? `avec ${(formatLabel(ex[block.items[0]], 1) || "circuit").split(" · ")[0].toLowerCase()}` : "avec supersets";
  return `${ex.length} exercice${ex.length > 1 ? "s" : ""}`;
}

function waiting() {
  return `<div class="top"><div class="eyebrow">Forge · semaine du ${ddmm(S.monday)}</div><h1>Squelette</h1></div>${prog(2)}
    <div class="load"><div class="spin"></div><p>Le coach place tes séances…</p><small>En général quelques minutes. Tu peux quitter l'app : la proposition t'attendra ici.</small></div>
    <div class="foot"><button class="sec2" data-step1>‹ Ma semaine</button><button class="main" data-refresh>Actualiser</button></div>`;
}
function s2() {
  if (!S.pending) return waiting();
  const P = S.P, at = {};
  Object.entries(P).forEach(([id, k]) => (at[k] = S.sessions.find((x) => x.id === id)));
  const selSe = S.sel && S.sessions.find((x) => x.id === S.sel);
  const rows = S.week.map((day, i) => {
    if (day.m === "match") return `<div class="day">${dn(S.week, i)}<div class="cell match wide"><b>Match</b><small>${esc(day.match ? day.match.opponent : "")}</small></div></div>`;
    return `<div class="day">${dn(S.week, i)}${["m", "s"].map((s) => {
      const k = `${i}|${s}`, se = at[k];
      if (se) return `<button class="cell sess ${se.kind}${S.sel === se.id ? " sel" : ""}${S.pins[se.id] ? " pin" : ""}" data-pick="${se.id}"><b>${esc(shortName(se.name))}</b><small>${esc(sessionHint(se.session))}</small></button>`;
      if (day[s] === "club") return `<div class="cell fix"><b>Club</b><small>entraînement</small></div>`;
      if (day[s] === "p") return `<div class="cell pris">pris</div>`;
      if (selSe) return `<button class="cell target" data-drop="${k}"><b>Ici</b><small>${slotAllowed(S.week, selSe, i, s) ? "possible" : "contre une règle"}</small></button>`;
      return `<div class="cell empty"><small>libre</small></div>`;
    }).join("")}</div>`;
  }).join("");
  const order = S.sessions.filter((x) => P[x.id]).sort((a, b) => P[a.id].localeCompare(P[b.id]));
  const missing = S.sessions.filter((x) => !P[x.id]);
  const msg = S.msg || `${order.length} séance${order.length > 1 ? "s" : ""} placée${order.length > 1 ? "s" : ""}${missing.length ? `. Pas de place pour : ${missing.map((m) => m.name).join(", ")}. Libère un créneau.` : ". Chacune sert un objectif du bloc, c'est expliqué dessous."}`;
  return `<div class="top"><div class="eyebrow">Forge · semaine du ${ddmm(S.monday)}</div><h1>Ton squelette</h1></div>${prog(2)}
    <div class="coach${missing.length || S.warn ? " warn" : ""}"><span class="av">C</span><p>${esc(msg)}${S.pending.rationale ? `<br><small class="rat${S.ratOpen ? " open" : ""}">${esc(S.pending.rationale)}</small><button class="lnk" data-rat>${S.ratOpen ? "Moins" : "Pourquoi ?"}</button>` : ""}</p></div>
    ${objCard()}
    ${selSe ? `<div class="selbar"><span><b>${esc(selSe.name)}</b> : touche un créneau pour la déplacer.</span>${S.pins[selSe.id] ? `<button data-unpin="${selSe.id}">Désépingler</button>` : ""}<button data-cancel>Annuler</button></div>` : ""}
    ${head()}<div class="days" style="margin-top:4px">${rows}</div>
    <div class="sec">Pourquoi ces choix</div>
    <div class="why">${order.map((se) => {
      const [d, s] = P[se.id].split("|");
      const tags = objectiveTags(se, S.objectives).map((i) => `<em>${esc(S.objectives[i].text.split(" (")[0].split(" : ")[0])}</em>`).join("");
      return `<div class="wy"><span class="d">${dayShort(S.week[d].date)} ${s === "m" ? "midi" : "soir"}</span><span><b>${esc(se.name)}</b><span class="tags">${tags}</span>${esc(slotReason(S.week, se, P[se.id], { pinned: !!S.pins[se.id] }))}
        <button class="open" data-open="${se.id}">${S.open === se.id ? "Masquer le contenu" : "Voir le contenu ›"}</button>
        ${S.open === se.id ? preview(se.session) : ""}</span></div>`;
    }).join("")}</div>
    <button class="adjbtn" data-adjust><span aria-hidden="true">✎</span><span><b>Retoucher avec le coach</b><small>une séance, le volume, un jour à éviter… dis-le, il refait le squelette</small></span></button>
    <p class="hint">Pour déplacer une séance toi-même, touche-la dans la grille. Tes séances épinglées (●) restent en place quand le coach refait le squelette.</p>
    <div class="foot"><button class="sec2" data-step1>‹ Ma semaine</button><button class="main" data-validate>Valider</button></div>`;
}
function shortName(n) {
  if (/conditionnement|cardio|4\s*×\s*4|souffle|sprint/i.test(n)) return "Cardio";
  if (/bas du corps|jambes/i.test(n)) return "Force bas";
  if (/haut du corps/i.test(n)) return "Force haut";
  return n.split(/\s+/).slice(0, 2).join(" ");
}
function done() {
  const items = [];
  Object.entries(S.written || {}).forEach(([date, s]) => {
    const day = S.week.find((d) => d.date === date);
    const name = s.type === "rugby" && /match/i.test(s.name) && day && day.match && !day.match.added ? `Match · ${day.match.opponent}` : s.name;
    items.push([date, s.slot ? ` · ${s.slot}` : "", name]);
    if (s.secondary) items.push([date, " · soir", s.secondary.name]);
  });
  items.sort((a, b) => a[0].localeCompare(b[0]));
  return `<div class="done"><div class="eyebrow">Forge · semaine du ${ddmm(S.monday)}</div><h2>Semaine validée.</h2><p>Les séances sont dans ta semaine, avec leurs exercices et leurs charges. Tu pourras toujours en bouger une dans l'onglet Semaine.</p></div>
    <div class="sum">${items.map(([d, slot, t]) => `<div><span>${esc(t)}</span><span>${dayShort(d)} ${ddmm(d)}${slot}</span></div>`).join("")}</div>
    <div class="foot" style="grid-template-columns:1fr"><button class="main" data-nav="semaine/${S.monday}">Voir la semaine</button></div>`;
}

// ---------------------------------------------------------------------------
// Semaines types
// ---------------------------------------------------------------------------
function typeScreen() {
  const cfg = S.cfg, t = cfg.templates[S.edit];
  const w = t.slots.map((x) => ({ ...x }));
  return `<div class="top"><button class="back" data-back>‹ Ma semaine</button><div class="eyebrow" style="margin-top:10px">Réglages · planning par défaut</div><h1>Semaine type</h1><p>Chaque Forge part de la semaine type active. Change-la quand ta saison change.</p></div>
    <div class="seg">${Object.entries(cfg.templates).map(([k, x]) => `<button class="${S.edit === k ? "on" : ""}" data-edit="${k}">${esc(x.name)}${S.activeKey === k ? " ●" : ""}</button>`).join("")}<button data-newtype>+ Nouvelle</button></div>
    <div class="act">${S.activeKey === S.edit ? `<span class="on">● Active en ce moment</span>` : `<span>Pas active</span><button data-activate="${S.edit}">Utiliser celle-ci</button>`}</div>
    ${toolsBar(true)}${head()}<div class="days" style="margin-top:4px">${grid(w, "tpaint", true)}</div>
    <p class="hint">Enregistré tout de suite. Les matchs ne vont pas ici : la Forge les reprend du planning, semaine par semaine.</p>
    <div class="mini"><b>Changer de semaine type</b><div class="chips"><button class="${cfg.auto ? "on" : ""}" data-auto="1">Selon les dates</button><button class="${cfg.auto ? "" : "on"}" data-auto="0">À la main</button></div>
      ${cfg.auto ? `<div class="per">${Object.values(cfg.templates).filter((x) => x.from).map((x) => `<div><span>${esc(x.name)}</span><span class="num">du ${x.from.split("-").reverse().join("/")} au ${x.to.split("-").reverse().join("/")}</span></div>`).join("")}</div>` : `<p class="help2">La semaine type active ne change que si tu touches « Utiliser celle-ci ».</p>`}</div>
    <div class="foot" style="grid-template-columns:1fr"><button class="main" data-back>Terminé</button></div>`;
}

// ---------------------------------------------------------------------------
function paint() {
  S.view.innerHTML = S.screen === "type" ? typeScreen() : S.screen === "done" ? done() : S.screen === "s2" ? s2() : s1();
}

async function loadPending() {
  const f = await S.ctx.repo.client.get(`data/training/app-log/pending/${S.monday}.json`);
  if (!f) return null;
  try { return { ...JSON.parse(f.content), _sha: f.sha }; } catch { return null; }
}
function setupSkeleton() {
  S.sessions = skeletonSessions(S.pending);
  S.week = composeWeek({ slots: strip(S.w) }, S.played, S.monday).map((d, i) => ({ ...d, m: S.w[i].m, s: S.w[i].s, match: S.w[i].match || d.match }));
  const saved = JSON.parse(localStorage.getItem(LOCAL(S.monday)) || "null");
  S.pins = saved && saved.pins ? saved.pins : {};
  S.P = initialPlacement(S.week, S.sessions, S.pins);
}
function keepLocal() { localStorage.setItem(LOCAL(S.monday), JSON.stringify({ pins: S.pins })); }

function startPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(async () => {
    if (!S || S.pending || S.screen !== "s2") return clearInterval(pollTimer);
    const p = await loadPending().catch(() => null);
    if (p) { S.pending = p; setupSkeleton(); S.msg = null; paint(); clearInterval(pollTimer); }
  }, POLL_MS);
}

export async function render(view, ctx, [sub]) {
  // forge/<date> ouvre la semaine de cette date (depuis l'onglet Semaine) ; sinon la dernière ouverte, ou la suivante.
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(sub || "") ? mondayOf(sub) : null;
  const monday = asked || ((S && S.monday && S.ctx === ctx) ? S.monday : addDays(mondayOf(ctx.today), 7));
  if (asked) sub = undefined;
  const [cfg, played, summary, notes, weekSlotsAll] = await Promise.all([ctx.templates(), ctx.played(), ctx.summary(), ctx.repo.readJSON(NOTES_PATH, {}), ctx.repo.readJSON(WEEK_SLOTS, {})]);
  const block = currentBlock(summary, monday) || currentBlock(summary, ctx.today);
  S = { ctx, view, monday, cfg: structuredClone(cfg), played, block, objectives: block ? block.objectives || [] : [], notesAll: notes, weekSlotsAll, tool: "club", envies: [], consigne: "", draft: "", sel: null, open: null, objOpen: false, msg: null, warn: false, pins: {}, screen: sub === "type" ? "type" : "s1" };
  await loadWeek();
  // Demande déjà envoyée, pas encore de réponse : on rouvre sur l'attente de l'étape 2.
  if (S.pending && S.screen === "s1") S.screen = "s2"; // une proposition attend : on l'ouvre
  else if (!S.pending && S.screen === "s1") {
    const conv = await ctx.conversation().catch(() => []);
    const lastA = conv.map((m) => m.role).lastIndexOf("assistant");
    if (conv.slice(lastA + 1).some((m) => m.role === "user" && String(m.text).startsWith(`[Forge] Squelette IA pour la semaine du ${S.monday}`))) { S.screen = "s2"; startPolling(); }
  }
  view.onclick = onClick;
  view.oninput = (ev) => {
    if (ev.target.matches("[data-consigne]")) S.consigne = ev.target.value;
    if (ev.target.matches("[data-draft]")) S.draft = ev.target.value;
  };
  paint();
}

async function loadWeek() {
  const { activeTemplate } = await import("../domain/week-template.js");
  S.template = activeTemplate(S.cfg, S.monday);
  S.activeKey = Object.entries(S.cfg.templates).find(([, t]) => t === S.template)?.[0];
  S.edit = S.edit || S.activeKey;
  const saved = S.weekSlotsAll[S.monday];
  const composed = composeWeek(S.template, S.played, S.monday);
  S.w = saved ? composed.map((d, i) => (d.match ? d : { ...d, m: saved[i].m, s: saved[i].s })) : composed;
  const note = String(S.notesAll[S.monday] || "");
  const m = note.match(/^Envies : ([^.]*)\.\s*/);
  S.envies = m ? m[1].split(", ").filter((x) => ENVIES.includes(x)) : [];
  S.consigne = m ? note.slice(m[0].length) : note;
  S.pending = await loadPending().catch(() => null);
  if (S.pending) setupSkeleton();
}

async function saveTemplates() {
  await S.ctx.repo.updateJSON(TEMPLATES_PATH, S.cfg, "App : semaines types", () => S.cfg);
  S.ctx.invalidate("templates");
}

async function onClick(ev) {
  const el = ev.target.closest("button");
  if (!el) return;
  const d = el.dataset;
  try {
    if (d.tool) { S.tool = d.tool; return paint(); }
    if (d.paint) { const [i, s] = d.paint.split("|"); S.w = paintCell(S.w, Number(i), s, S.tool); return paint(); }
    if (d.wk) { S.monday = addDays(S.monday, Number(d.wk)); S.screen = "s1"; await loadWeek(); return paint(); }
    if (d.envie) { S.envies = S.envies.includes(d.envie) ? S.envies.filter((x) => x !== d.envie) : [...S.envies, d.envie]; return paint(); }
    if (d.resetw !== undefined) { S.w = composeWeek(S.template, S.played, S.monday); return paint(); }
    if (d.savetype !== undefined) {
      S.cfg.templates[S.activeKey].slots = templateFromWeek(S.w).slots;
      await saveTemplates(); S.template = S.cfg.templates[S.activeKey];
      flash(`« ${S.template.name} » mise à jour (sans le match).`); return paint();
    }
    if (d.type !== undefined) { S.screen = "type"; S.edit = S.activeKey; S.tool = "club"; return paint(); }
    if (d.back !== undefined) { S.screen = "s1"; await loadWeek(); return paint(); }
    if (d.step1 !== undefined) { S.screen = "s1"; return paint(); }
    if (d.step2 !== undefined) { S.screen = "s2"; return paint(); }
    if (d.refresh !== undefined) { S.pending = await loadPending(); if (S.pending) setupSkeleton(); else flash("Pas encore de réponse du coach."); return paint(); }
    if (d.build !== undefined) return await build(el);
    if (d.rat !== undefined) { S.ratOpen = !S.ratOpen; return paint(); }
    if (d.objopen !== undefined) { S.objOpen = !S.objOpen; return paint(); }
    if (d.open) { S.open = S.open === d.open ? null : d.open; return paint(); }
    if (d.pick) { S.sel = S.sel === d.pick ? null : d.pick; return paint(); }
    if (d.cancel !== undefined) { S.sel = null; return paint(); }
    if (d.unpin) { delete S.pins[d.unpin]; S.P = initialPlacement(S.week, S.sessions, S.pins); S.sel = null; keepLocal(); return paint(); }
    if (d.drop) {
      const se = S.sessions.find((x) => x.id === S.sel);
      const [i, s] = d.drop.split("|");
      const ok = slotAllowed(S.week, se, Number(i), s);
      // Les autres gardent leur place ; la séance déplacée est épinglée.
      const pins = { ...Object.fromEntries(Object.entries(S.P).filter(([id]) => id !== se.id)), [se.id]: d.drop };
      S.pins[se.id] = d.drop;
      S.P = placeSessions(S.week, S.sessions, pins);
      S.sel = null; S.warn = !ok;
      S.msg = ok ? `${se.name} déplacée et épinglée (●).` : `${se.name} va contre une règle à cet endroit (trop près du match ou jour de club). Gardée parce que tu l'as choisie.`;
      keepLocal(); return paint();
    }
    if (d.adjust !== undefined) {
      const pinned = Object.entries(S.pins).map(([id, k]) => { const se = S.sessions.find((x) => x.id === id); const [di, s] = k.split("|"); return se ? `${se.name} épinglée ${dayShort(S.week[di].date).toLowerCase()}. ${s === "m" ? "midi" : "soir"}` : null; }).filter(Boolean);
      const targets = S.sessions.filter((x) => S.P[x.id]).sort((a, b) => S.P[a.id].localeCompare(S.P[b.id])).map((se) => { const [di, s] = S.P[se.id].split("|"); return `${dayShort(S.week[di].date)} ${s === "m" ? "midi" : "soir"} · ${shortName(se.name)}`; });
      return openAdjust({ title: "Retoucher le squelette", lede: "Choisis la ou les séances concernées, touche ce que tu veux changer, ou dis-le avec tes mots.",
        targets, chips: ADJUST_WEEK, keep: pinned, send: "Envoyer au coach",
        onSend: async (text) => {
          await S.ctx.repo.postMessage(`[Affiner Forge ${S.monday}] ${text}${pinned.length ? ` (À garder : ${pinned.join(", ")}.)` : ""}`, localStamp());
          S.ctx.invalidate("conversation");
          S.msg = "C'est noté : le coach retouche le squelette. Tu reçois une notification quand c'est prêt."; paint();
        } });
    }
    if (d.validate !== undefined) return await validate(el);
    // Semaines types
    if (d.edit) { S.edit = d.edit; return paint(); }
    if (d.tpaint) {
      const [i, s] = d.tpaint.split("|");
      const t = S.cfg.templates[S.edit];
      const w = paintCell(t.slots.map((x) => ({ ...x, date: "" })), Number(i), s, S.tool);
      t.slots = w.map(({ m, s: so }) => ({ m, s: so }));
      await saveTemplates(); return paint();
    }
    if (d.activate) { S.cfg.active = d.activate; S.cfg.auto = false; S.activeKey = d.activate; await saveTemplates(); return paint(); }
    if (d.auto) { S.cfg.auto = d.auto === "1"; await saveTemplates(); await loadWeek(); return paint(); }
    if (d.newtype !== undefined) {
      const name = prompt("Nom de la semaine type ?", "Nouvelle");
      if (!name) return;
      const key = name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `type-${Date.now()}`;
      S.cfg.templates[key] = { name, slots: S.cfg.templates[S.edit].slots.map((x) => ({ ...x })) };
      S.edit = key; await saveTemplates(); return paint();
    }
  } catch (err) { flash(`Échec : ${err.message}`, { warn: true }); el.disabled = false; }
}

async function build(el) {
  el.disabled = true;
  const repo = S.ctx.repo;
  await repo.updateJSON(WEEK_SLOTS, {}, `App : créneaux de la semaine du ${S.monday}`, (all) => ({ ...all, [S.monday]: strip(S.w) }));
  const note = `${S.envies.length ? `Envies : ${S.envies.join(", ")}. ` : ""}${S.consigne.trim()}`.trim();
  await repo.updateJSON(NOTES_PATH, {}, `App : consigne Forge ${S.monday}`, (all) => { const next = { ...all }; if (note) next[S.monday] = note; else delete next[S.monday]; return next; });
  if (S.pending) await repo.client.del(`data/training/app-log/pending/${S.monday}.json`, `Squelette Forge refait : ${S.monday}`, S.pending._sha);
  const o = blockOverview(await S.ctx.blocks().catch(() => []), S.ctx.today);
  const blk = [o.current, o.upcoming, ...o.past].find((b) => b && b.start <= S.monday && S.monday <= b.end);
  const wf = blk && weekForm(blk, S.monday);
  const forme = wf ? { block: blk.label, ...wf } : null;
  const out = await repo.postMessage(forgeRequest({ monday: S.monday, week: S.w, envies: S.envies, consigne: S.consigne, forme }), localStamp());
  S.ctx.invalidate("pending", "conversation");
  S.pending = null; S.screen = "s2";
  if (!out.dispatched) flash("Le coach n'a pas pu être réveillé tout de suite : la réponse viendra au prochain passage automatique.", { warn: true, ms: 5000 });
  paint();
  startPolling();
}

async function validate(el) {
  el.disabled = true;
  const repo = S.ctx.repo;
  const write = weekToWrite(S.week, S.sessions, S.P);
  // Séances encore prévues (pas commencées) que la nouvelle semaine ne garde pas : retirées.
  for (const date of weekDates(S.monday)) {
    if (write[date]) continue;
    const old = await repo.session(date);
    const started = old && (old.exercises || []).some((e) => e.executed && e.executed.sets);
    if (old && !started && old.type !== "repos") await repo.removeSession(date, `Forge : semaine du ${S.monday} validée`);
  }
  for (const [date, session] of Object.entries(write)) await repo.saveSession(date, session, { weekLabel: S.block ? `${S.block.label}-S${Math.floor((new Date(S.monday) - new Date(S.block.start)) / 604800000) + 1}` : "app", message: `Forge : séance du ${date}` });
  await repo.updateJSON(WEEK_SLOTS, {}, `App : créneaux de la semaine du ${S.monday}`, (all) => ({ ...all, [S.monday]: strip(S.week) }));
  await repo.client.del(`data/training/app-log/pending/${S.monday}.json`, `Squelette Forge validé : ${S.monday}`, S.pending._sha);
  localStorage.removeItem(LOCAL(S.monday));
  S.ctx.invalidate("session", "pending");
  S.written = write; S.screen = "done";
  paint();
}

export function leave() { clearInterval(pollTimer); }
