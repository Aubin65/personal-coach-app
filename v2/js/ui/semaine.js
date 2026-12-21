// Semaine « G · Créneaux » (VERDICTS 3) : la semaine écrite sur la grille midi / soir.
// Toucher une séance : détail, ouvrir, déplacer (puis toucher une case libre).
// Toucher une case vide : libre ⇄ pris pour cette semaine.
import { weekGrid, moveSession } from "../domain/week-grid.js";
import { slotAllowed } from "../domain/placement.js";
import { composeWeek } from "../domain/week-template.js";
import { addDays, mondayOf, weekDates, dayShort, longDate, ddmm } from "../domain/dates.js";
import { plannedText } from "../domain/proposal.js";
import { currentBlock } from "./today.js";
import { prepareCard } from "./blocs.js";
import { blockOverview } from "../domain/block.js";
import { esc, flash } from "./common.js";
import { sessionPreview, sessionHint } from "./session-preview.js";

export const WEEK_SLOTS = "data/config/week-slots.json";
const SLOT = { m: "midi", s: "soir" };
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const range = (monday) => {
  const end = addDays(monday, 6);
  const m1 = MONTHS[Number(monday.slice(5, 7)) - 1], m2 = MONTHS[Number(end.slice(5, 7)) - 1];
  return `${Number(monday.slice(8))}${m1 === m2 ? "" : ` ${m1}`} – ${Number(end.slice(8))} ${m2}`;
};

/** Créneaux de la semaine : réglés pour cette semaine, sinon ceux de la semaine type. */
export async function weekSlots(ctx, monday) {
  const all = await ctx.repo.readJSON(WEEK_SLOTS, {});
  if (all[monday]) return all[monday];
  return (await ctx.template(monday)).slots;
}

let S = null;

function kindForRules(cell) {
  const s = cell.session;
  if (!s) return null;
  const heavy = (s.exercises || []).some((e) => /\b(back|front)\s*squat|deadlift|trap\s*bar/i.test(e.name));
  return { id: "x", kind: cell.kind === "cardio" ? "cardio" : "gym", heavy };
}

function tile(cell, i, slot) {
  if (cell.kind === "libre") return "";
  if (cell.kind === "pris") return `<span class="avl">pris</span>`;
  const short = cell.kind === "match" ? (slot === "m" ? "Match" : esc(cell.label)) : cell.kind === "club" ? "Club" : esc(shortName(cell.label));
  if (cell.fixed) return `<span class="tile k-${cell.kind} fixed">${short}</span>`;
  return `<button class="tile k-${cell.kind}${S.sel === `${i}|${slot}` ? " on" : ""}${S.moving === `${i}|${slot}` ? " moving" : ""}" data-tile="${i}|${slot}">${short}</button>`;
}
function shortName(name) {
  const n = String(name || "");
  if (/conditionnement|cardio|4\s*×\s*4/i.test(n)) return "Cardio";
  if (/bas du corps|jambes/i.test(n)) return "Force bas";
  if (/haut du corps/i.test(n)) return "Force haut";
  return n.split(/\s+/).slice(0, 2).join(" ");
}

function detail() {
  if (!S.sel) return "";
  const [i, slot] = S.sel.split("|");
  const cell = S.grid[i][slot];
  const s = cell.session;
  const date = S.grid[i].date;
  return `<div class="edet k-${cell.kind}"><div class="eyebrow">${esc(longDate(date))} · ${SLOT[slot]}</div>
    <h2>${esc(s.name || "Séance")}</h2>${(s.exercises || []).length ? `<p class="fmt">${esc(sessionHint(s))}</p>` : ""}${s.notes ? `<p class="s">${esc(s.notes)}</p>` : ""}
    <div class="chips">${(s.exercises || []).length ? `<button data-open="${date}">Voir la séance</button>` : ""}
      <button data-move="${S.sel}">Déplacer</button></div>
    ${(s.exercises || []).length ? sessionPreview(s) : ""}</div>`;
}

function paint() {
  const g = S.grid;
  const cls = (c) => `a-${c.fixed ? "fixe" : c.kind === "pris" ? "pris" : "libre"}`;
  const cell = (i, slot) => {
    const c = g[i][slot];
    const target = S.moving && c.kind === "libre" ? " target" : "";
    return `<div class="ecell ${cls(c)}${target}" ${c.fixed || (c.session && !S.moving) ? "" : `data-cell="${i}|${slot}"`}>${tile(c, i, slot)}</div>`;
  };
  const today = S.ctx.today;
  const block = S.block;
  const weekNo = block && block.start <= S.monday ? Math.floor((new Date(S.monday) - new Date(block.start)) / 604800000) + 1 : null;
  const eyebrow = block ? `${weekNo && weekNo <= block.weeks ? `S${weekNo}/${block.weeks} · ` : ""}bloc ${block.label}` : "Semaine";
  const sessionsN = g.reduce((n, d) => n + ["m", "s"].filter((k) => d[k].kind === "gym" || d[k].kind === "cardio").length, 0);
  const clubN = g.reduce((n, d) => n + (["m", "s"].some((k) => d[k].kind === "club") ? 1 : 0), 0);
  S.view.innerHTML = `<div class="top2"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${range(S.monday)}</h1></div>
      <div class="wknav"><button data-week="-7" aria-label="Semaine précédente">‹</button><button data-week="7" aria-label="Semaine suivante">›</button></div></div>
    <div class="coach1"><b>Coach</b> ${esc(S.coach)}</div>
    ${S.moving ? `<div class="fmsg">Touche une case libre pour y déplacer la séance. <button class="lnk" data-cancel>Annuler</button></div>` : S.msg ? `<div class="fmsg${S.msg.warn ? " warn" : ""}">${S.msg.warn ? "⚠ " : "✓ "}${esc(S.msg.t)}</div>` : ""}
    <div class="ve"><div class="egrid"><span></span>${g.map((d) => `<div class="eh${d.date === today ? " today" : ""}"><b>${dayShort(d.date)}</b><span class="num">${Number(d.date.slice(8))}</span></div>`).join("")}
      <span class="er">Midi</span>${g.map((d, i) => cell(i, "m")).join("")}
      <span class="er">Soir</span>${g.map((d, i) => cell(i, "s")).join("")}</div>
      <div class="glegend"><span><i class="a-libre"></i>libre</span><span><i class="a-pris"></i>pris</span><span>touche une case vide pour changer</span></div>
      ${detail()}</div>
    <p class="hint" style="margin:10px 18px 0">${sessionsN} séance${sessionsN > 1 ? "s" : ""} · ${clubN} club${S.pendingForge ? " · une semaine proposée attend dans la Forge" : ""}</p>
    ${forgeCta(g, today)}${S.blocta || ""}
    <div class="links">${forgeAlt(g, today)}<button data-nav="forge/type">Semaines types <small>saison, intersaison ›</small></button></div>`;
}

// Accès à la Forge : la semaine affichée si elle est à venir, ou si c'est la semaine en cours sans séance prévue d'ici dimanche
// (le lundi, on construit souvent la semaine qui commence) ; sinon la semaine prochaine. L'autre choix reste en lien dessous.
function forgeTargets(g, today) {
  const cur = mondayOf(today), next = addDays(cur, 7);
  const ahead = g.some((d) => d.date >= today && ["m", "s"].some((k) => d[k].kind === "gym" || d[k].kind === "cardio"));
  if (S.monday > cur) return { main: S.monday, alt: null };
  if (S.monday === cur && !ahead) return { main: cur, alt: next };
  return { main: next, alt: S.monday === cur ? cur : null };
}
function forgeCta(g, today) {
  const { main } = forgeTargets(g, today), cur = mondayOf(today);
  const label = main === cur ? "Construire cette semaine" : main === addDays(cur, 7) ? "Préparer la semaine prochaine" : `Construire la semaine du ${ddmm(main)}`;
  return `<button class="forgecta" data-nav="forge/${main}"><span>${label}<small>${S.pendingForge ? "une proposition du coach t'attend" : "créneaux, envies, puis le coach place les séances"}</small></span><span aria-hidden="true">›</span></button>`;
}
function forgeAlt(g, today) {
  const { alt } = forgeTargets(g, today), cur = mondayOf(today);
  if (!alt) return "";
  return alt === cur ? `<button data-nav="forge/${cur}">Refaire cette semaine <small>Forge ›</small></button>` : `<button data-nav="forge/${alt}">Préparer plutôt la semaine prochaine <small>Forge ›</small></button>`;
}

async function load(ctx, monday) {
  const [days, slots, played, summary, pending] = await Promise.all([
    Promise.all(weekDates(monday).map((d) => ctx.session(d).then((session) => ({ date: d, session })))),
    weekSlots(ctx, monday), ctx.played(), ctx.summary(), ctx.pending().catch(() => []),
  ]);
  const plan = await ctx.repo.client.get(`data/plans/${monday}.md`).catch(() => null);
  const intro = plan ? plan.content.split(/\n\s*\n/).map((p) => p.replace(/^#+.*$/gm, "").trim()).find((p) => p && !p.startsWith("|") && !p.startsWith("-")) : null;
  return { days, slots, played, block: currentBlock(summary, monday), pendingForge: pending.some((p) => p.kind === "forge" && p.monday === monday), coach: (intro || "Donne-moi tes créneaux libres, je place les séances.").replace(/[*_`]/g, "").slice(0, 220) };
}

export async function render(view, ctx, [mondayParam]) {
  const monday = mondayParam || mondayOf(ctx.today);
  const data = await load(ctx, monday);
  const o = blockOverview(await ctx.blocks().catch(() => []), ctx.today);
  S = { ctx, view, monday, blocta: o.prepare ? prepareCard(o) : "", ...data, grid: weekGrid({ days: data.days, slots: data.slots, played: data.played }), sel: null, moving: null, msg: null };
  view.onclick = onClick;
  paint();
}

async function refresh(msg) {
  S.ctx.invalidate("session");
  const data = await load(S.ctx, S.monday);
  Object.assign(S, data, { grid: weekGrid({ days: data.days, slots: data.slots, played: data.played }), sel: null, moving: null, msg });
  paint();
}

async function onClick(ev) {
  const el = ev.target.closest("button, [data-cell]");
  if (!el) return;
  const d = el.dataset;
  if (d.week) { location.hash = `semaine/${addDays(S.monday, Number(d.week))}`; return; }
  if (d.open) { location.hash = `seance/${d.open}`; return; }
  if (d.cancel !== undefined) { S.moving = null; return paint(); }
  if (d.tile) { S.sel = S.sel === d.tile ? null : d.tile; S.msg = null; return paint(); }
  if (d.move) { S.moving = d.move; S.sel = null; return paint(); }
  if (!d.cell) return;
  const [i, slot] = d.cell.split("|");
  if (S.moving) {
    const [fi, fslot] = S.moving.split("|");
    const fromCell = S.grid[fi][fslot];
    const to = { date: S.grid[i].date, slot };
    try {
      const plan = moveSession(S.days, S.grid[fi].date, to);
      const composed = composeWeek({ slots: S.slots }, S.played, S.monday);
      const rule = kindForRules(fromCell);
      const allowed = !rule || slotAllowed(composed, rule, Number(i), slot);
      const file = await S.ctx.repo.sessionFile(S.grid[fi].date);
      for (const [date, session] of Object.entries(plan.write)) await S.ctx.repo.saveSession(date, session, { weekLabel: file ? file.week_label : "app", message: `App : séance déplacée au ${date}` });
      for (const date of plan.remove) await S.ctx.repo.removeSession(date, `App : séance déplacée depuis le ${date}`);
      await refresh({ warn: !allowed, t: `${fromCell.label} → ${longDate(to.date)} ${SLOT[slot]}.${allowed ? "" : " Ça va contre une règle (trop près du match, ou jour de club) : gardé parce que tu l'as choisi."}` });
    } catch (err) { flash(err.message, { warn: true }); S.moving = null; paint(); }
    return;
  }
  // Case vide : libre ⇄ pris pour cette semaine seulement.
  const c = S.grid[i][slot];
  if (c.kind !== "libre" && c.kind !== "pris") return;
  const slots = S.slots.map((x) => ({ ...x }));
  slots[i][slot] = c.kind === "libre" ? "p" : "l";
  await S.ctx.repo.updateJSON(WEEK_SLOTS, {}, `App : créneaux de la semaine du ${S.monday}`, (all) => ({ ...all, [S.monday]: slots }));
  S.slots = slots;
  S.grid = weekGrid({ days: S.days, slots, played: S.played });
  S.msg = { warn: false, t: `${dayShort(S.grid[i].date)} ${ddmm(S.grid[i].date)} ${SLOT[slot]} : ${c.kind === "libre" ? "pris" : "libre"}. Le coach en tient compte pour la suite.` };
  paint();
}
