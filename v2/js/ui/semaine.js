// Semaine « G · Créneaux » (VERDICTS 3) : la semaine écrite sur la grille midi / soir.
// Grille : où tombent les séances ; liste dessous : lesquelles, avec leur contenu.
// Toucher une séance : détail, ouvrir, déplacer (puis toucher une case libre).
// Toucher une case vide : libre ⇄ pris pour cette semaine.
import { weekGrid, moveSession, weekPhrase } from "../domain/week-grid.js";
import { WEEK_SLOTS } from "../ctx.js";
import { slotAllowed } from "../domain/placement.js";
import { composeWeek } from "../domain/week-template.js";
import { addDays, mondayOf, weekDates, dayShort, longDate, ddmm, localStamp } from "../domain/dates.js";
import { currentBlock } from "../domain/today.js";
import { prepareCard } from "./blocs.js";
import { blockOverview } from "../domain/block.js";
import { esc, flash, flashError, ICON } from "./common.js";
import { openAdjust } from "./adjust.js";
import { sessionPreview, sessionHint } from "./session-preview.js";

const SLOT = { m: "midi", s: "soir" };
const ADJUST = ["Moins de volume", "Plus de volume", "Plus de cardio", "Rien de lourd la veille du club", "Une séance de moins", "Une séance de plus"];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const range = (monday) => {
  const end = addDays(monday, 6);
  const m1 = MONTHS[Number(monday.slice(5, 7)) - 1], m2 = MONTHS[Number(end.slice(5, 7)) - 1];
  return `${Number(monday.slice(8))}${m1 === m2 ? "" : ` ${m1}`} – ${Number(end.slice(8))} ${m2}`;
};

/** Créneaux de la semaine : réglés pour cette semaine, sinon ceux de la semaine type. */
export async function weekSlots(ctx, monday) {
  const all = await ctx.weekSlots();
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

const GLYPH = { gym: ICON.extra, autre: ICON.extra, cardio: ICON.pulse, club: ICON.match, match: ICON.match };
const movable = (c) => !!c.session && !c.fixed && c.stage !== "faite";

/** La grille montre où tombent les séances (un signe par type) ; les noms sont dans la liste dessous. */
function tile(cell, i, slot) {
  if (cell.kind === "libre" || cell.kind === "pris") return "";
  const done = cell.stage === "faite", k = `${i}|${slot}`;
  const cls = `tile k-${cell.kind}${done ? " done" : ""}${S.sel === k ? " on" : ""}${S.moving === k ? " moving" : ""}`;
  const icon = done ? ICON.check : GLYPH[cell.kind] || ICON.extra;
  if (cell.fixed) return `<span class="${cls}" aria-label="${esc(cell.label)}">${icon}</span>`;
  return `<button class="${cls}" data-tile="${k}" aria-label="${esc(cell.label)}, ${dayShort(cell.date || S.grid[i].date)} ${SLOT[slot]}">${icon}</button>`;
}

/** Une ligne par séance, club ou match ; toucher une séance déroule son contenu et ses gestes. */
function agenda() {
  const rows = S.grid.flatMap((d, i) => ["m", "s"].filter((slot) => !["libre", "pris"].includes(d[slot].kind) && !(d[slot].kind === "match" && slot === "s")).map((slot) => ({ d, i, slot, c: d[slot] })));
  if (!rows.length) return '<div class="agenda"><p class="none">Rien de prévu cette semaine.</p></div>';
  return `<div class="agenda">${rows.map(({ d, i, slot, c }) => {
    const k = `${i}|${slot}`, open = S.sel === k, s = c.session;
    const ex = (s && s.exercises) || [];
    const missed = c.stage === "prevue" && d.date < S.ctx.today && ex.length;
    const sub = c.kind === "match" ? "match" : c.kind === "club" ? "entraînement club" : [c.stage === "faite" ? `faite${s.session_rpe ? ` · RPE ${s.session_rpe}` : ""}` : c.stage === "en_cours" ? "commencée" : missed ? "pas faite" : "", ex.length ? sessionHint(s) : ""].filter(Boolean).join(" · ");
    const when = c.kind === "match" ? "" : SLOT[slot];
    const head = `<span class="ad${d.date === S.ctx.today ? " today" : ""}"><b>${dayShort(d.date)}</b><span class="num">${Number(d.date.slice(8))}</span></span>
      <span class="at"><b>${esc(c.kind === "club" ? "Club" : c.label)}</b><small>${[when, sub].filter(Boolean).join(" · ")}</small></span>`;
    if (!s || !ex.length && c.kind === "club") return `<div class="ag k-${c.kind}"><div class="ah">${head}</div></div>`;
    return `<div class="ag k-${c.kind}${c.stage === "faite" ? " done" : ""}${open ? " open" : ""}" id="ag-${i}-${slot}"><button class="ah" data-tile="${k}" aria-expanded="${open}">${head}<span class="chev">${c.stage === "faite" && !open ? ICON.check : ICON.chev}</span></button>
      ${open ? `<div class="abody">${s.notes ? `<p class="s">${esc(s.notes)}</p>` : ""}${ex.length ? sessionPreview(s) : ""}
        <div class="aacts">${ex.length ? `<button class="go" data-open="${d.date}">${c.stage === "faite" ? "Revoir" : c.stage === "en_cours" ? "Reprendre" : "Ouvrir la séance"}</button>` : ""}${movable(c) ? `<button data-move="${k}">Déplacer</button>` : ""}</div></div>` : ""}</div>`;
  }).join("")}</div>`;
}

function paint() {
  const g = S.grid, today = S.ctx.today;
  const cls = (c) => `a-${c.fixed ? "fixe" : c.kind === "pris" ? "pris" : "libre"}`;
  const cell = (i, slot) => {
    const c = g[i][slot];
    const past = g[i].date < today;
    const target = S.moving && c.kind === "libre" && !past;
    const tap = !past && !c.fixed && !c.session;
    if (!tap) return `<div class="ecell ${cls(c)}${past ? " past" : ""}">${tile(c, i, slot)}</div>`;
    return `<button class="ecell ${cls(c)}${target ? " target" : ""}" data-cell="${i}|${slot}" aria-label="${dayShort(g[i].date)} ${SLOT[slot]} : ${target ? "déplacer ici" : c.kind}"></button>`;
  };
  const block = S.block;
  const weekNo = block && block.start <= S.monday ? Math.floor((new Date(S.monday) - new Date(block.start)) / 604800000) + 1 : null;
  const eyebrow = block ? `${weekNo && weekNo <= block.weeks ? `S${weekNo}/${block.weeks} · ` : ""}bloc ${block.label}` : "Semaine";
  const sessionsN = g.reduce((n, d) => n + ["m", "s"].filter((k) => d[k].kind === "gym" || d[k].kind === "cardio").length, 0);
  const clubN = g.reduce((n, d) => n + (["m", "s"].some((k) => d[k].kind === "club") ? 1 : 0), 0);
  S.view.innerHTML = `<div class="top"><div><div class="eyebrow">${esc(eyebrow)}</div><h1>${range(S.monday)}</h1></div>
      <div class="wknav"><button data-week="-7" aria-label="Semaine précédente">${ICON.back}</button>${S.monday === mondayOf(today) ? "" : '<button class="now" data-thisweek>Auj.</button>'}<button data-week="7" aria-label="Semaine suivante">${ICON.chev}</button></div></div>
    <p class="coach1">${esc(weekPhrase(g, today))}</p>
    ${S.moving ? `<div class="fmsg">Touche une case libre pour y déplacer la séance. <button class="lnk" data-cancel>Annuler</button></div>` : S.msg ? `<div class="fmsg${S.msg.warn ? " warn" : ""}">${S.msg.warn ? "⚠ " : "✓ "}${esc(S.msg.t)}</div>` : ""}
    <div class="ve"><div class="egrid"><span></span>${g.map((d) => `<div class="eh${d.date === today ? " today" : ""}"><b>${dayShort(d.date)}</b><span class="num">${Number(d.date.slice(8))}</span></div>`).join("")}
      <span class="er">Midi</span>${g.map((d, i) => cell(i, "m")).join("")}
      <span class="er">Soir</span>${g.map((d, i) => cell(i, "s")).join("")}</div>
      <div class="glegend"><span><i class="a-libre"></i>libre</span><span><i class="a-pris"></i>pris</span><span>touche une case vide pour changer</span></div></div>
    <div class="sec">${sessionsN} séance${sessionsN > 1 ? "s" : ""}${clubN ? ` · ${clubN} club` : ""}</div>${agenda()}
    ${forgeCta(g, today)}${S.blocta || ""}
    <div class="links"><button data-adjust>Retoucher avec le coach <small>${ICON.chev}</small></button>${forgeAlt(g, today)}<button data-nav="forge/type">Semaines types <small>saison, intersaison ${ICON.chev}</small></button></div>`;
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
  return `<button class="forgecta" data-nav="forge/${main}"><span>${label}<small>${S.pendingForge ? "une proposition du coach t'attend" : "créneaux, envies, puis le coach place les séances"}</small></span><span aria-hidden="true">${ICON.chev}</span></button>`;
}
function forgeAlt(g, today) {
  const { alt } = forgeTargets(g, today), cur = mondayOf(today);
  if (!alt) return "";
  return alt === cur ? `<button data-nav="forge/${cur}">Refaire cette semaine <small>Forge ${ICON.chev}</small></button>` : `<button data-nav="forge/${alt}">Préparer plutôt la semaine prochaine <small>Forge ${ICON.chev}</small></button>`;
}

async function load(ctx, monday) {
  const [days, slots, played, summary, pending] = await Promise.all([
    Promise.all(weekDates(monday).map((d) => ctx.session(d).then((session) => ({ date: d, session })))),
    weekSlots(ctx, monday), ctx.played(), ctx.summary(), ctx.pending().catch(() => []),
  ]);
  return { days, slots, played, block: currentBlock(summary, monday), pendingForge: pending.some((p) => p.kind === "forge" && p.monday === monday) };
}

export async function render(view, ctx, [mondayParam]) {
  const monday = mondayParam || mondayOf(ctx.today);
  const data = await load(ctx, monday);
  const o = blockOverview(await ctx.blocks().catch(() => []), ctx.today);
  if (view.stale) return;
  S = { ctx, view, monday, blocta: o.prepare ? prepareCard(o, "blocta quiet") : "", ...data, grid: weekGrid({ days: data.days, slots: data.slots, played: data.played }), sel: null, moving: null, msg: null };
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
  if (d.thisweek !== undefined) { location.hash = "semaine"; return; }
  if (d.open) return S.ctx.nav.go(`seance/${d.open}`);
  if (d.adjust !== undefined) return adjustWeek();
  if (d.cancel !== undefined) { S.moving = null; return paint(); }
  if (d.tile) {
    S.sel = S.sel === d.tile ? null : d.tile; S.msg = null; S.moving = null; paint();
    if (S.sel && el.classList.contains("tile")) S.view.querySelector(`#ag-${S.sel.replace("|", "-")}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  if (d.move) { S.moving = d.move; S.sel = null; paint(); S.view.scrollTop = 0; return; }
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
    } catch (err) { flashError(err, "Pas déplacée"); S.moving = null; paint(); }
    return;
  }
  // Case vide : libre ⇄ pris pour cette semaine seulement.
  const c = S.grid[i][slot];
  if (c.kind !== "libre" && c.kind !== "pris") return;
  const st = S, before = S.slots, value = c.kind === "libre" ? "p" : "l";
  const show = (slots) => { st.slots = slots; st.grid = weekGrid({ days: st.days, slots, played: st.played }); if (S === st) paint(); };
  show(before.map((x, k) => (k === Number(i) ? { ...x, [slot]: value } : { ...x })));
  try {
    // Seule cette case change : deux touches rapprochées ne s'effacent pas l'une l'autre.
    await st.ctx.repo.updateJSON(WEEK_SLOTS, {}, `App : créneaux de la semaine du ${st.monday}`, (all) => ({ ...all, [st.monday]: (all[st.monday] || before).map((x, k) => (k === Number(i) ? { ...x, [slot]: value } : x)) }));
    st.ctx.invalidate("slots");
  } catch (err) {
    show(st.slots.map((x, k) => (k === Number(i) ? { ...x, [slot]: value === "p" ? "l" : "p" } : x)));
    flashError(err, "Créneau non enregistré");
  }
}

function adjustWeek() {
  const targets = S.grid.flatMap((d) => ["m", "s"].filter((k) => movable(d[k])).map((k) => `${dayShort(d.date)} ${SLOT[k]} · ${d[k].label}`));
  openAdjust({
    title: "Retoucher la semaine", lede: "Choisis les séances concernées, touche ce que tu veux changer, ou dis-le avec tes mots. Tu valides avant que ça change.",
    targets, chips: ADJUST,
    onSend: async (text) => {
      await S.ctx.repo.postMessage(`[Affiner Semaine ${S.monday}] ${text}`, localStamp());
      S.ctx.invalidate("conversation");
      flash("Envoyé. La proposition du coach arrivera dans « À valider ».", { ms: 4500 });
    },
  });
}
