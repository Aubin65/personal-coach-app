// Aujourd'hui (DA D · cadran ; états validés dans Saisies le 21/12).
import { dayState, blockTrail } from "../domain/today.js";
import { addDays, daysBetween, longDate, ddmm, dayShort } from "../domain/dates.js";
import { groupBlocks, formatLabel } from "../domain/session-model.js";
import { plannedText, sessionChanges } from "../domain/proposal.js";
import { esc, kg, proposalHTML, flash } from "./common.js";

export const MOTTO = "Si l'on ne sait pas vers quel port on navigue, aucun vent n'est favorable.";

// Cadran Sillage (maquette DA Sillage, variante 1) : l'aiguille et, derrière elle sur l'anneau, une marque par séance
// faite du bloc (les anciennes s'effacent), un rond vide par séance manquée, et la suite en gris devant l'aiguille.
const NEEDLE = 32, STEP = 11, R = 86;
const rad = (d) => (d * Math.PI) / 180;
const pos = (deg) => [100 + Math.sin(rad(deg)) * R, 100 - Math.cos(rad(deg)) * R];
const fx = (n) => n.toFixed(1);
export function ring(trail = []) {
  const past = trail.filter((t) => t !== "a_venir").slice(-12), ahead = trail.filter((t) => t === "a_venir").slice(0, 6);
  let marks = "", arc = "";
  past.slice().reverse().forEach((t, k) => {
    const [x, y] = pos(NEEDLE - STEP * (k + 1));
    marks += t === "faite"
      ? '<circle cx="' + fx(x) + '" cy="' + fx(y) + '" r="' + fx(Math.max(2.4, 4.2 - k * .2)) + '" fill="var(--accent)" fill-opacity="' + (1 - k / (past.length + 1)).toFixed(2) + '" stroke="none"/>'
      : '<circle cx="' + fx(x) + '" cy="' + fx(y) + '" r="3.4" stroke-opacity=".45"/>';
  });
  ahead.forEach((_, k) => { const [x, y] = pos(NEEDLE + STEP * (k + 1)); marks += '<circle cx="' + fx(x) + '" cy="' + fx(y) + '" r="2.2" fill="currentColor" fill-opacity=".28" stroke="none"/>'; });
  if (past.length) {
    const [x0, y0] = pos(NEEDLE), [x1, y1] = pos(NEEDLE - STEP * past.length);
    arc = '<defs><linearGradient id="trail" gradientUnits="userSpaceOnUse" x1="' + fx(x0) + '" y1="' + fx(y0) + '" x2="' + fx(x1) + '" y2="' + fx(y1) + '"><stop offset="0" stop-color="var(--accent)"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>'
      + '<path d="M' + fx(x0) + ' ' + fx(y0) + ' A' + R + ' ' + R + ' 0 ' + (STEP * past.length > 180 ? 1 : 0) + ' 0 ' + fx(x1) + ' ' + fx(y1) + '" stroke="url(#trail)" stroke-width="2"/>';
  }
  const ticks = Array.from({ length: 36 }, (_, k) => { const an = rad(k * 10), r1 = k % 9 === 0 ? 62 : 67; return '<line x1="' + fx(100 + Math.cos(an) * r1) + '" y1="' + fx(100 + Math.sin(an) * r1) + '" x2="' + fx(100 + Math.cos(an) * 72) + '" y2="' + fx(100 + Math.sin(an) * 72) + '" stroke-opacity=".25"/>'; }).join("");
  return '<svg class="ring" viewBox="0 0 200 200" fill="none" stroke="currentColor"><circle cx="100" cy="100" r="72" stroke-opacity=".12"/>' + ticks + arc + marks
    + '<path d="M100 38 L108 100 L100 92 L92 100 Z" fill="var(--accent)" stroke="none" transform="rotate(' + NEEDLE + ' 100 100)"/></svg>';
}

/** Bloc en cours (summary.json › block_progress). */
export function currentBlock(summary, today) {
  const blocks = Object.values((summary && summary.block_progress) || {});
  return blocks.find((b) => b.start <= today && today <= b.end) || blocks.find((b) => b.status === "en_cours") || null;
}
export function blockLabel(block) {
  if (!block) return "";
  return `Bloc ${block.label}${block.week ? ` · semaine ${block.week}/${block.weeks}` : ""}`;
}
/** Étape : le premier objectif chiffré du bloc. */
function stepLeg(block, summary) {
  const lift = block && (block.objectives || []).find((o) => o.kind === "lift" && o.target);
  if (lift) {
    // Meilleure série depuis le début du bloc, charges à tirets comprises (le résumé ne lit pas les tirets).
    const hist = ((summary && summary.exercise_history) || {})[lift.exercise] || [];
    const best = hist.filter((e) => e.date >= block.start).flatMap((e) => String(e.load ?? "").split("-").map((x) => Number(x.replace(",", ".")))).filter(Number.isFinite);
    if (best.length) {
      const cur = Math.max(...best);
      lift.current = Math.max(cur, lift.current || 0);
      lift.pct = lift.target > lift.start ? (lift.current - lift.start) / (lift.target - lift.start) : 1;
    }
  }
  if (!lift) return `<div class="leg"><div class="k">Étape</div><div class="big num">${block ? esc(block.label) : "—"}</div><div class="s">${block ? `fin ${ddmm(block.end)}` : "pas de bloc en cours"}</div></div>`;
  const pct = Math.max(0, Math.min(100, Math.round((lift.pct || 0) * 100)));
  return `<div class="leg"><div class="k">Étape · ${esc(lift.exercise.toLowerCase())}</div><div class="big num">${kg(lift.current ?? lift.start)}<small> / ${kg(lift.target)} kg</small></div>
    <div class="bar"><i style="width:${pct}%"></i></div><div class="s">${pct >= 100 ? "Jalon atteint" : `${pct} % du jalon`}</div></div>`;
}
function dueLeg(next, today) {
  if (!next) return `<div class="leg"><div class="k">Échéance</div><div class="big num">—</div><div class="s">pas de match au calendrier</div></div>`;
  const n = daysBetween(today, next.date);
  const where = next.home_away === "Domicile" ? "dom." : next.home_away === "Extérieur" ? "ext." : "";
  return `<div class="leg"><div class="k">Échéance</div><div class="big num">${n}<small> j</small></div><div class="s">${esc(next.opponent)}${where ? ` (${where})` : ""} · ${n === 0 ? "aujourd'hui" : n === 1 ? "demain" : ddmm(next.date)}</div></div>`;
}
export function dial(block, next, today, summary) {
  return `<section class="dial">${ring()}<p class="motto">« ${MOTTO} »</p><div class="legs">${stepLeg(block, summary)}${dueLeg(next, today)}</div></section>`;
}
export const coachLine = (t) => `<div class="coach"><span class="av">C</span><p>${esc(t)}</p></div>`;

/** Lignes de la séance, supersets marqués. */
function exerciseLines(session, max = 8) {
  const ex = session.exercises || [];
  const lines = [];
  for (const b of groupBlocks(ex)) {
    if (b.kind === "circuit") {
      const first = ex[b.items[0]];
      const [label, ...rest] = formatLabel(first, b.items.length).split(" · ");
      lines.push(`<div class="li cx"><span>${esc(label)}</span><span class="p">${esc(rest.join(" · "))}</span></div>`);
      continue;
    }
    b.items.forEach((i, k) => lines.push(`<div class="li${b.kind === "superset" && k > 0 ? " ss" : ""}"><span>${esc(ex[i].name)}</span><span class="p">${esc(plannedText(ex[i]))}</span></div>`));
  }
  const more = lines.length > max ? `<div class="li"><span class="p">+ ${lines.length - max} exercices</span><span></span></div>` : "";
  return lines.slice(0, max).join("") + more;
}
const doneCount = (s) => (s.exercises || []).filter((e) => e.executed && e.executed.sets).length;

function sessionBox(state, date, { label } = {}) {
  const s = state.session;
  const done = state.kind === "faite";
  const k = done ? `✓ Faite${s.session_duration_min ? ` · ${s.session_duration_min} min` : ""}${s.session_rpe ? ` · RPE ${s.session_rpe}` : ""}` : label || `Aujourd'hui · ${s.slot || "séance"}`;
  return `<div class="box${done ? " done" : ""}"><div class="k">${esc(k)}</div><h2>${esc(s.name || "Séance")}</h2>
    ${s.notes ? `<div class="sub">${esc(s.notes)}</div>` : ""}${exerciseLines(s)}
    <button class="${done ? "ghost" : "cta"}" data-nav="seance/${date}">${done ? "Revoir la séance" : doneCount(s) ? "Reprendre" : "Démarrer"}</button></div>`;
}

function tomorrowChip(next) {
  if (!next.session && !next.match) return "";
  if (next.match) return `<div class="hd"><h2>Demain</h2><span>${dayShort(next.date).toLowerCase()}. ${ddmm(next.date)}</span></div>
    <div class="chip"><div class="t">Match · ${esc(next.match.opponent)}<small>${esc(next.match.home_away || "")}</small></div></div>`;
  const s = next.session;
  if (s.type === "repos") return "";
  const main = (s.exercises || [])[0];
  return `<div class="hd"><h2>Demain</h2><span>${dayShort(next.date).toLowerCase()}. ${ddmm(next.date)}${s.slot ? ` · ${s.slot}` : ""}</span></div>
    <div class="chip"><div class="t">${esc(s.name || "Séance")}<small>${main ? `${esc(main.name)} ${esc(plannedText(main))}` : esc(s.notes || "")}</small></div>${(s.exercises || []).length ? `<button class="ok" data-nav="seance/${next.date}">Voir</button>` : ""}</div>`;
}

export function phrase(state, tomorrow, alerts) {
  const t = tomorrow.session;
  const tName = t && t.type !== "repos" && t.name ? t.name.toLowerCase() : null;
  const alert = alerts.find((a) => a.category === "blessure");
  switch (state.kind) {
    case "match": return "Jour de match. Mange 3 h avant et échauffe-toi avec l'équipe. On en parle après.";
    case "veille": return `Demain, ${state.match.opponent}. Rien de lourd aujourd'hui, couche-toi tôt.`;
    case "double": return "Deux séances aujourd'hui : la salle d'abord, le club ensuite. Rien d'autre.";
    case "club": return `Club ${state.session && state.session.slot === "midi" ? "ce midi" : "ce soir"}.${alert ? " Contact progressif : l'alerte en cours court toujours." : ""}`;
    case "faite": return "Séance faite. Rien d'autre aujourd'hui.";
    case "seance": return `Aujourd'hui : ${(state.session.name || "séance").toLowerCase()}.${tName ? ` Demain : ${tName}.` : ""}`;
    default: return tName ? `Repos aujourd'hui. Demain : ${tName}.` : "Repos aujourd'hui. Rien à remplir.";
  }
}

export async function render(view, ctx) {
  const today = ctx.today;
  const [session, tomorrowSession, club, played, summary, alerts, pending] = await Promise.all([
    ctx.session(today), ctx.session(addDays(today, 1)), ctx.club(), ctx.played(), ctx.summary(), ctx.alerts(), ctx.pending().catch(() => []),
  ]);
  const state = dayState({ date: today, session, club, fixtures: played });
  const next = played.find((f) => f.date >= today) || null;
  const block = currentBlock(summary, today);
  const tomorrow = { date: addDays(today, 1), session: tomorrowSession, match: played.find((f) => f.date === addDays(today, 1)) || null };
  const n = next ? daysBetween(today, next.date) : null;
  const badge = n == null ? "" : `<span class="badge${n <= 1 ? " hot" : ""}">${n === 0 ? "Jour J" : `J−${n}`}</span>`;
  const head = `<header class="h"><div class="date">${esc(longDate(today)[0].toUpperCase() + longDate(today).slice(1))}<small>${esc(blockLabel(block))}</small></div>${badge}</header>`;

  let body = "";
  if (state.kind === "repos") {
    body = `<div class="box rest"><div class="k">Aujourd'hui · repos</div><h2>Rien de prévu</h2><div class="sub">${esc(session && session.notes ? session.notes : "Mobilité douce si tu en as envie. Rien à remplir.")}</div>
      <button class="ghost" data-plus>J'ai fait quelque chose quand même</button></div>`;
  } else if (state.kind === "seance" || state.kind === "faite") {
    body = sessionBox(state, today);
    if (state.kind === "faite" && !(session.session_rpe)) body += `<button class="cta" style="margin:10px 16px 0;width:calc(100% - 32px)" data-nav="saisie/fin/${today}">Fin de séance : RPE et ressenti</button>`;
  } else if (state.kind === "double") {
    const gym = state.parts[0];
    const midi = session.slot !== "soir";
    body = `<div class="hd"><h2>${midi ? "Midi" : "En premier"} · salle</h2><span>50-60 min</span></div>${sessionBox(gym, today, { label: "En premier" })}
      <div class="hd"><h2>${midi ? "Soir" : "Ensuite"} · club</h2><span></span></div>
      <div class="box"><div class="k">Après la salle</div><h2>Entraînement club</h2>
      <button class="ghost" data-nav="saisie/club/${today}">Après le club : c'était comment ?</button></div>`;
  } else if (state.kind === "club") {
    body = `<div class="box"><div class="k">${state.session && state.session.slot === "midi" ? "Ce midi" : "Ce soir"} · club</div><h2>Entraînement club</h2><div class="sub">Pas de muscu aujourd'hui. Pas de cardio avant le club.</div>
      <button class="cta" data-nav="saisie/club/${today}">Après le club : c'était comment ?</button></div>`;
  } else if (state.kind === "veille") {
    body = `<div class="box rest"><div class="k">Aujourd'hui · veille de match</div><h2>Rien de prévu</h2><div class="sub">Jambes fraîches pour demain. Mobilité douce si tu en as envie.</div></div>`;
  } else if (state.kind === "match") {
    const m = state.match;
    body = `<div class="box"><div class="k">Aujourd'hui · match</div><h2>${esc(m.opponent)}${m.home_away ? ` (${m.home_away === "Domicile" ? "domicile" : "extérieur"})` : ""}</h2>
      <div class="sub">${esc(m.team || "")}</div>
      ${m.performance ? `<div class="li"><span>✓ Match saisi</span><span class="p">${m.performance.minutes_played ?? "—"} min</span></div>` : `<button class="cta" data-nav="saisie/match/${today}">Après le match : raconte-moi</button>`}</div>`;
  }

  // À valider : propositions de séance en attente (adjust-<date>).
  const props = pending.filter((p) => p.kind === "seance");
  let valider = "";
  if (props.length) {
    const cards = await Promise.all(props.map(async (p, i) => {
      const before = await ctx.session(p.date);
      const diff = sessionChanges(before, p.session).map((c) => (c.to == null ? [["-", `${c.name} ${c.from}`]] : c.from == null ? [["+", `${c.name} ${c.to}`]] : [["-", `${c.name} ${c.from}`], ["+", `${c.name} ${c.to}`]])).flat();
      return proposalHTML({ title: `${longDate(p.date)} · ${p.session.name || "séance"}`, diff: diff.length ? diff : [["+", "Consignes retouchées, mêmes exercices"]], why: p.rationale }, { id: i });
    }));
    valider = `<div class="hd"><h2>À valider</h2><span>${props.length}</span></div>${cards.join("")}`;
  }

  view.innerHTML = `${head}${dial(block, next, today, summary)}${coachLine(phrase(state, tomorrow, alerts))}${body}${valider}${state.kind !== "veille" ? tomorrowChip(tomorrow) : tomorrowChip(tomorrow)}`;

  import("./blocs.js").then(async ({ prepareCard }) => {
    const { blockOverview } = await import("../domain/block.js");
    const o = blockOverview(await ctx.blocks(), today);
    if (o.prepare) view.querySelector(".dial")?.insertAdjacentHTML("afterend", prepareCard(o));
  }).catch(() => {});
  if (block) ctx.blockSessions(block).then((entries) => {
    const r = view.querySelector(".dial .ring");
    if (r) r.outerHTML = ring(blockTrail(entries, today));
  }).catch(() => { /* la traînée est un bonus : sans réseau, le cadran reste nu */ });

  view.onclick = async (ev) => {
    const ok = ev.target.closest("[data-pok]"), no = ev.target.closest("[data-pno]");
    if (!ok && !no) return;
    const p = props[Number((ok || no).dataset[ok ? "pok" : "pno"])];
    (ok || no).disabled = true;
    try {
      if (ok) await ctx.repo.acceptProposal(p); else await ctx.repo.rejectProposal(p);
      ctx.invalidate("pending", "session");
      flash(ok ? "Appliqué à ta semaine." : "Refusé : le plan ne change pas.");
      render(view, ctx);
    } catch (err) { flash(`Échec : ${err.message}`, { warn: true }); (ok || no).disabled = false; }
  };
}
