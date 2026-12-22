// Séance « A · Lignes » (VERDICTS 2) : grille fixe n° · Charge · Volume · ✓,
// supersets en tours, mesures choisies par exercice, RIR par série, enregistrée
// à chaque changement (sur le téléphone tout de suite, sur GitHub peu après).
import { toWorking, toLog, groupBlocks, MEASURES, MEASURE_CHOICES, startAdjustments, planLine, formatLabel, sessionStage, moveBlock, replaceName } from "../domain/session-model.js";
import { longDate, ddmm, localStamp } from "../domain/dates.js";
import { esc, kg, mmss, ICON, flash, backButton } from "./common.js";
import { openAdjust } from "./adjust.js";
import { sessionPreview } from "./session-preview.js";
import { openChrono, runningChrono } from "./chrono.js";
import { chronoPlan } from "../domain/chrono.js";
import { plannedText } from "../domain/proposal.js";

/** Chrono plein écran d'un bloc (circuit, for time, AMRAP, EMOM) : le résultat remplit le total du bloc. */
function openBlockChrono(it) {
  const all = [it.orig, ...it.members];
  const plan = chronoPlan(it.orig);
  openChrono({
    key: `${S.date}_${it.id}`, title: `Séance du ${ddmm(S.date)}`, label: formatLabel(it.orig, all.length) || "Bloc",
    plan, stations: all.map((x) => [x.name, plannedText(x)]), last: it.last,
    onDone: (r) => {
      it.w.measures = { ...it.w.measures, tot: plan.mode === "amrap" ? ["m_tours", "m_stat"] : ["m_tours", "m_time"] };
      it.w.total = { ...it.w.total, m_tours: r.m_tours, m_time: r.m_time, ...(r.m_stat != null ? { m_stat: r.m_stat } : {}) };
      it.w.laps = r.laps;
      it.w.sets[0].done = true;
      save(); paint();
      nextCur(); paint();
      flash("Résultat enregistré dans la séance.");
    },
  });
}

const STEP = { load: 2.5, reps: 1, dur: 5, durR: 5, rir: 1 };
const ADJUST_SESSION = ["Plus léger", "Plus de volume", "Moins de volume", "Remplacer un exercice", "Rien qui charge le dos", "Sans le circuit", "Séance plus courte"];
const SAVE_DELAY = 4000;

let S = null; // état de l'écran
let saveTimer = null;

// ---------------------------------------------------------------------------
// Chargement : séance du fichier (+ brouillon du téléphone s'il est plus récent)
// ---------------------------------------------------------------------------
function lastText(all, date) {
  const hist = (all || []).filter((e) => e.date < date);
  if (!hist.length) return "première fois";
  const e = hist[hist.length - 1];
  return `${ddmm(e.date)} · ${e.sets || "?"} × ${e.reps || "?"}${e.load ? ` · ${String(e.load).replace(/\./g, ",")} kg` : ""}${e.rir ? ` · RIR ${e.rir}` : ""}`;
}

function buildItems(session, history, date) {
  const ex = session.exercises || [];
  const items = [];
  let letter = 0;
  for (const b of groupBlocks(ex)) {
    if (b.kind === "circuit") {
      const lead = ex[b.items[0]];
      const w = toWorking(lead);
      items.push({ id: `e${b.items[0]}`, w, orig: lead, members: b.items.slice(1).map((i) => ex[i]), last: "" });
      continue;
    }
    const ss = b.kind === "superset" ? String.fromCharCode(65 + letter++) : null;
    for (const i of b.items) items.push({ id: `e${i}`, w: toWorking(ex[i]), orig: ex[i], ss, last: lastText(history[ex[i].name], date) });
  }
  return items;
}

function sessionFromItems() {
  const exercises = [];
  S.items.forEach((it, k) => {
    const prev = S.items[k - 1];
    const out = { ...replaceName(toLog(it.w, it.orig), it.w.name), superset_with_previous: !!(it.ss && prev && prev.ss === it.ss) };
    if (it.w.type !== "cardio" && it.w.type !== "circuit") {
      const first = it.w.sets[0] || {};
      const planned = { ...(it.orig.planned || {}) };
      if (it.planChanged) {
        planned.sets = String(it.w.sets.length);
        if (it.w.type === "load" || first.load) planned.load = first.load ? String(first.load) : planned.load;
      }
      out.planned = planned;
    }
    exercises.push(out);
    if (it.members) exercises.push(...it.members);
  });
  return { ...S.session, exercises, ...(S.startedAt ? { started_at: S.startedAt } : {}), ...(S.adjusted.length ? { start_adjustment: S.adjusted } : {}) };
}

// ---------------------------------------------------------------------------
// Sauvegarde : brouillon local immédiat, GitHub après une courte pause.
// ---------------------------------------------------------------------------
function persistLocal() {
  S.ctx.drafts.keep(S.date, sessionFromItems(), S.weekLabel);
}
function save() {
  persistLocal();
  S.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, SAVE_DELAY);
}
async function flush() {
  clearTimeout(saveTimer);
  if (!S || !S.dirty) return;
  const st = S;
  st.dirty = false;
  try {
    await st.ctx.repo.saveSession(st.date, sessionFromItemsOf(st), { weekLabel: st.weekLabel });
    st.savedAt = new Date();
    st.offline = false;
    if (!st.dirty) st.ctx.drafts.sent(st.date);
    st.ctx.invalidate("session");
  } catch (err) {
    st.dirty = true;
    st.offline = true;
    console.warn("Séance gardée sur le téléphone :", err.message);
  }
  if (S === st) paintSaved();
}
function sessionFromItemsOf(st) { const keep = S; S = st; try { return sessionFromItems(); } finally { S = keep; } }

// ---------------------------------------------------------------------------
// Rendu (porté de prototype/seance.prototype.html, variante A)
// ---------------------------------------------------------------------------
const byId = (id) => S.items.find((x) => x.id === id);
const isStrength = (w) => w.type === "load" || w.type === "bw";
/** Nom affiché : un circuit porte son format, pas le nom de sa première station. */
const titleOf = (it) => (it.w.type === "circuit" && it.members && it.members.length ? formatLabel(it.orig, 1).split(" · ")[0] : it.w.name);
const exDone = (it) => it.w.sets.every((s) => s.done);
const tgt = (w, si) => (si === "t" ? w.total : w.sets[+si]);
const isSel = (id, si, f) => S.sel && S.sel.id === id && String(S.sel.si) === String(si) && S.sel.f === f;
const fmtM = (k, v) => (v == null ? "—" : MEASURES[k].mmss ? mmss(v) : MEASURES[k].step < 1 ? kg(v) : String(v));

function planText(it) {
  const w = it.w;
  if (w.type === "circuit") {
    const m = w.block_meta || {};
    const kind = it.orig.format === "amrap" ? `AMRAP ${m.duration_min || ""} min` : it.orig.format === "emom" ? `EMOM ${m.rounds || ""} × ${m.round_seconds || 60} s` : it.orig.format === "for_time" ? `${m.rounds ? `${m.rounds} tours` : "For time"}${m.duration_min ? ` · limite ${m.duration_min} min` : ""}` : `${m.rounds || ""} tours`;
    return kind.trim();
  }
  return planLine(w);
}

function cell2(id, si, field, big, unit, minusOff) {
  return `<div class="c2${isSel(id, si, field) ? " sel" : ""}">
    <button data-step="${id}|${si}|${field}|-1" aria-label="Moins"${minusOff ? " disabled" : ""}>−</button>
    <button class="v num" data-cell="${id}|${si}|${field}" aria-label="Saisir au clavier">${big}<small>${unit}</small></button>
    <button data-step="${id}|${si}|${field}|1" aria-label="Plus">+</button></div>`;
}
const mcell = (it, si, k) => cell2(it.id, si, k, fmtM(k, (tgt(it.w, si) || {})[k]), MEASURES[k].unit);

function chargeCell(it, si) {
  const w = it.w, s = w.sets[si];
  if (w.type === "cardio") return w.measures.per.length === 2 ? mcell(it, si, w.measures.per[0]) : `<div class="c2 fixed"><span class="v num">${esc(w.work || "—")}<small>prévu</small></span></div>`;
  if (w.type === "load" || (w.type === "time" && s.load)) return cell2(it.id, si, "load", kg(s.load), w.perHand ? "kg /main" : "kg");
  return s.load > 0 ? cell2(it.id, si, "load", `+${kg(s.load)}`, "kg de lest") : cell2(it.id, si, "load", "PDC", "+ lest", true);
}
function volumeCell(it, si) {
  const w = it.w, s = w.sets[si];
  if (w.type === "cardio") return w.measures.per.length ? mcell(it, si, w.measures.per[w.measures.per.length - 1]) : "";
  if (w.type === "time" && s.durR != null) return `<div class="c2 lr">
      <button class="v num${isSel(it.id, si, "dur") ? " on" : ""}" data-cell="${it.id}|${si}|dur">${s.dur}<small>s gauche</small></button>
      <button class="v num${isSel(it.id, si, "durR") ? " on" : ""}" data-cell="${it.id}|${si}|durR">${s.durR}<small>s droite</small></button></div>`;
  if (w.type === "time") return cell2(it.id, si, "dur", s.dur ?? 0, w.side ? "s /côté" : "s");
  return cell2(it.id, si, "reps", s.reps ?? 0, "reps");
}
function sumText(it, s, col) {
  const w = it.w;
  if (w.type === "cardio") {
    const per = w.measures.per;
    if (col === "c") return per.length < 2 ? `${esc(w.work || "")}<small>prévu</small>` : `${fmtM(per[0], s[per[0]])}<small>${MEASURES[per[0]].unit}</small>`;
    const k = per[per.length - 1];
    return `${fmtM(k, s[k])}<small>${MEASURES[k].unit}</small>`;
  }
  if (col === "c") return w.type === "load" || (w.type === "time" && s.load) ? `${kg(s.load)}<small>${w.perHand ? "kg /main" : "kg"}</small>` : s.load > 0 ? `+${kg(s.load)}<small>kg de lest</small>` : "PDC<small>&nbsp;</small>";
  if (w.type === "time") return s.durR == null ? `${s.dur}<small>s${w.side ? " /côté" : ""}</small>` : `${s.dur} · ${s.durR}<small>s G · D</small>`;
  return `${s.reps}<small>reps${s.rir != null && isStrength(w) ? ` · RIR ${s.rir >= 4 ? "4+" : s.rir}` : ""}</small>`;
}
const activeSet = (it) => S.act[it.id] ?? it.w.sets.findIndex((s) => !s.done);
function rirRow(it, si) {
  if (!isStrength(it.w)) return "";
  const v = it.w.sets[si].rir;
  return `<div class="rir">${[0, 1, 2, 3, 4].map((r) => `<button class="${v === r ? "on" : ""}" data-rir="${it.id}|${si}|${r}">${r === 4 ? "4+" : r}</button>`).join("")}</div>`;
}
function setRowA(it, si, label) {
  const s = it.w.sets[si];
  const active = activeSet(it) === si;
  if (s.done && !active) return `<div class="g4 sum"><span class="i">${label}</span>
      <button class="st2 num" data-edit="${it.id}|${si}">${sumText(it, s, "c")}</button>
      <button class="st2 num" data-edit="${it.id}|${si}">${sumText(it, s, "v")}</button>
      <button class="chk on" data-done="${it.id}|${si}" aria-label="Série faite">${ICON.check}</button></div>`;
  return `<div class="g4${active ? " act" : ""}"><span class="i">${label}</span>${chargeCell(it, si)}${volumeCell(it, si)}
      <button class="chk${s.done ? " on" : ""}" data-done="${it.id}|${si}" aria-label="Série faite">${ICON.check}</button>
      ${active && isStrength(it.w) ? `<div class="rirrow">${rirRow(it, si)}</div><span class="rirl">RIR</span>` : ""}</div>`;
}
function gridHead(it) {
  const w = it && it.w;
  const per = w && w.type === "cardio" ? w.measures.per : null;
  const [c, v] = per ? (per.length === 2 ? [MEASURES[per[0]].lab, MEASURES[per[1]].lab] : ["Intervalle", per[0] ? MEASURES[per[0]].lab : ""]) : ["Charge", "Volume"];
  return `<div class="g4 head"><span></span><span>${c}</span><span>${v}</span><span></span></div>`;
}
function totalRow(it, withCheck) {
  const w = it.w, tot = w.measures.tot;
  if (!tot.length && !withCheck) return "";
  const cells = tot.map((k) => mcell(it, "t", k));
  while (cells.length < 2) cells.push("<span></span>");
  const lab = tot.map((k) => MEASURES[k].lab);
  return `${tot.length ? `<div class="g4 head"><span></span><span>${lab[0] || ""}</span><span>${lab[1] || ""}</span><span></span></div>` : ""}
    <div class="g4${withCheck ? "" : " tot"}"><span class="i">${withCheck ? "" : "Σ"}</span>${cells.join("")}
    ${withCheck ? `<button class="chk${w.sets[0].done ? " on" : ""}" data-done="${it.id}|0" aria-label="Fait">${ICON.check}</button>` : "<span></span>"}</div>
    ${withCheck || !tot.length ? "" : `<p class="cap">Au total, facultatif</p>`}`;
}
function sideToggle(it) {
  if (it.w.type !== "time" || !it.w.side) return "";
  return it.w.sets.some((s) => s.durR != null) ? `<button class="split" data-unsplit="${it.id}">Même durée des deux côtés ? Réunir</button>`
    : `<button class="split" data-split="${it.id}">Gauche ≠ droite ? Séparer</button>`;
}
function bodyA(it) {
  const w = it.w;
  if (w.type === "circuit") {
    const stations = [it.orig, ...it.members].map((x) => `${x.planned && x.planned.reps ? `${x.planned.reps} ` : ""}${x.name}${x.planned && x.planned.load ? ` · ${x.planned.load} kg` : ""}`);
    const run = runningChrono(`${S.date}_${it.id}`);
    const laps = (w.laps || []).length ? `<p class="laps-line">Tours : ${w.laps.map((x) => mmss(x)).join(" · ")}</p>` : "";
    return `<div class="la"><button class="chrono-go" data-chrono="${it.id}">${ICON.timer}${run ? "Reprendre le chrono" : w.sets[0].done ? "Refaire au chrono" : "Lancer le chrono"}</button><ol class="stations">${stations.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
      <p class="cap">${esc(planText(it))}</p>${totalRow(it, true)}${laps}<div class="foot"><button class="split" data-notes="${it.id}">Ce que je note</button></div></div>`;
  }
  if (w.type === "cardio") {
    const rest = w.rest_s ? `récup ${w.rest_s >= 60 ? `${Math.round(w.rest_s / 6) / 10} min` : `${w.rest_s} s`}` : "";
    const rows = w.measures.per.length ? gridHead(it) + w.sets.map((s, si) => setRowA(it, si, si + 1)).join("")
      : `<div class="ivs">${w.sets.map((s, si) => `<button class="iv num${s.done ? " on" : ""}" data-done="${it.id}|${si}">${si + 1}<small>${esc(w.work || "")}</small></button>`).join("")}</div>
        ${w.sets.every((s) => s.done) ? "" : `<button class="alldone" data-alldone="${it.id}">Tout fait</button>`}`;
    return `<div class="la"><p class="cap">${w.sets.length} × ${esc(w.work || "intervalle")}${rest ? ` · ${rest}` : ""}</p>${rows}${totalRow(it, false)}
      <div class="foot"><button class="split" data-notes="${it.id}">Ce que je note</button><button class="addset" data-addset="${it.id}">+ Intervalle</button></div></div>`;
  }
  return `<div class="la">${gridHead(it)}${w.sets.map((s, si) => setRowA(it, si, si + 1)).join("")}
    <div class="foot">${sideToggle(it)}<button class="addset" data-addset="${it.id}">+ Série</button></div></div>`;
}
function cardHTML(it) {
  const done = exDone(it), cur = !S.overview && S.cur === it.id;
  const nDone = it.w.sets.filter((s) => s.done).length;
  const planned = it.orig.replaces || it.orig.name;
  const sub = [done ? "Fait" : nDone && it.w.type !== "circuit" ? `${nDone}/${it.w.sets.length} séries` : "", it.w.name !== planned ? `à la place de ${esc(planned)}` : ""].filter(Boolean).join(" · ");
  const body = cur ? `<div class="body">${it.last ? `<div class="last">Dernière fois · ${esc(it.last)}</div>` : ""}
      ${it.w.notes ? `<p class="note">${esc(it.w.notes)}</p>` : ""}${bodyA(it)}</div>` : "";
  return `<div class="card${cur ? " cur" : ""}${done ? " done" : ""}">
    <div class="row"><button class="st" data-cur="${it.id}" aria-label="En faire l'exercice en cours">${done ? "✓" : nDone || ""}</button>
      <button class="nm" data-cur="${it.id}" style="text-align:left">${esc(titleOf(it))}${sub ? `<small>${sub}</small>` : ""}</button>
      <span class="pl">${esc(planText(it))}</span>
      <button class="more" data-menu="${it.id}" aria-label="Options">•••</button></div>${body}</div>`;
}
function ssCardHTML(g) {
  const cur = !S.overview && g.some((x) => x.id === S.cur);
  const done = g.every(exDone);
  const rounds = Math.max(...g.map((x) => x.w.sets.length));
  const roundDone = (r) => g.every((x) => !x.w.sets[r] || x.w.sets[r].done);
  const curRound = [...Array(rounds).keys()].find((r) => !roundDone(r));
  const sub = done ? "Fait" : `Superset · tour ${(curRound ?? rounds - 1) + 1}/${rounds}`;
  const head = `<div class="row"><button class="st" data-cur="${g[0].id}" aria-label="En faire l'exercice en cours">${done ? "✓" : ""}</button>
      <button class="nm" data-cur="${g[0].id}" style="text-align:left">${g.map((x) => esc(x.w.name)).join(" + ")}<small>${sub}</small></button>
      <span class="pl">${rounds} tours</span><button class="more" data-menu="${g[0].id}" aria-label="Options">•••</button></div>`;
  if (!cur) return `<div class="card ss${done ? " done" : ""}">${head}<div class="ssplans">${g.map((x) => `<span>${esc(x.w.name)}</span><b class="num">${esc(planText(x))}</b>`).join("")}</div></div>`;
  const body = gridHead() + [...Array(rounds).keys()].map((r) => `<div class="rnd${r === curRound ? " now" : ""}${roundDone(r) ? " ok" : ""}">
      <div class="rl">Tour ${r + 1}${roundDone(r) ? " ✓" : r === curRound ? " · en cours" : ""}</div>
      ${g.filter((x) => x.w.sets[r]).map((x) => `<div class="mem"><span class="mn">${esc(x.w.name)}</span><button class="more sm" data-menu="${x.id}" aria-label="Options de ${esc(x.w.name)}">•••</button></div>${setRowA(x, r, "")}`).join("")}
    </div>`).join("") + `<div class="foot">${g.map(sideToggle).join("")}<button class="addset" data-addround="${g.map((x) => x.id).join(",")}">+ Tour</button></div>`;
  return `<div class="card ss cur">${head}<div class="body"><div class="last">Dernière fois · ${g.map((x) => `${esc(x.w.name)} ${esc(x.last)}`).join(" · ")}</div><div class="la">${body}</div></div></div>`;
}
function stackHTML() {
  let html = "", i = 0;
  while (i < S.items.length) {
    const it = S.items[i];
    if (it.ss) {
      let j = i;
      while (j < S.items.length && S.items[j].ss === it.ss) j++;
      html += ssCardHTML(S.items.slice(i, j));
      i = j;
    } else { html += cardHTML(it); i++; }
  }
  return html;
}

function sheetHTML() {
  if (S.sheet === "feel") return `<div class="veil" data-notyet><div class="sheet">
    <h2>Comment tu te sens&nbsp;?</h2><p class="s">La séance s'ajuste à ta réponse. Tu valides avant que ça change.</p>
    <div class="feel">${[["forme", "En forme", "+"], ["moyen", "Moyen", "="], ["cuit", "Cuit", "−"]].map(([k, l, i]) => `<button class="${S.feel === k ? "on" : ""}" data-feel="${k}"><i>${i}</i>${l}</button>`).join("")}</div>
    <div class="zl">Raideurs ou gênes (facultatif)</div>
    <div class="zones">${["Jambes", "Bas du dos", "Haut du dos", "Épaules", "Cou"].map((z) => `<button class="${S.zones.includes(z) ? "on" : ""}" data-zone="${z}">${z}</button>`).join("")}</div>
    <button class="primary" data-go-feel ${S.feel ? "" : 'disabled style="opacity:.4"'}>Continuer</button>
    <button class="ghost" data-skip>Démarrer sans répondre</button></div></div>`;
  if (S.sheet === "adjust") {
    const { changes } = S.proposal;
    if (!changes.length) return `<div class="veil"><div class="sheet"><h2>Séance inchangée</h2><p class="s">Rien à ajuster, on garde le plan.</p><button class="primary" data-start>Démarrer</button></div></div>`;
    return `<div class="veil"><div class="sheet"><h2>Je te propose</h2><p class="s">D'après ton ressenti${S.zones.length ? ` et ${S.zones.join(", ").toLowerCase()}` : ""}.</p>
      <ul class="changes">${changes.map((c) => `<li>${esc(c.name)}<span>${esc(c.from)} → <b>${esc(c.to)}</b></span></li>`).join("")}</ul>
      <button class="primary" data-accept>Accepter et démarrer</button><button class="ghost" data-start>Garder le plan</button></div></div>`;
  }
  if (S.notes) {
    const it = byId(S.notes), w = it.w;
    const row = (k) => {
      const p = w.measures.per.includes(k), t = w.measures.tot.includes(k);
      return `<div class="nrow"><span>${MEASURES[k].lab}<small>${MEASURES[k].unit}</small></span>${w.type === "cardio" ? `<button class="${p ? "on" : ""}" data-tg="${it.id}|${k}|per">Chaque intervalle</button>` : ""}<button class="${t ? "on" : ""}" data-tg="${it.id}|${k}|tot">${w.type === "cardio" ? "Au total" : "Noter"}</button></div>`;
    };
    return `<div class="veil" data-close><div class="sheet notes"><h2 style="font-size:22px">Ce que je note</h2>
      <p class="s">${esc(w.name)} · deux mesures au plus par endroit.${w.type === "cardio" ? " Rien coché : tu coches juste les intervalles faits." : ""}</p>
      ${MEASURE_CHOICES[w.type].map(row).join("")}<button class="primary" data-close>Terminé</button></div></div>`;
  }
  if (S.menu) {
    const it = byId(S.menu);
    if (S.menuMode === "rename" || S.menuMode === "add") return `<div class="veil" data-close><div class="sheet menu"><h2 style="font-size:22px;margin-bottom:8px">${S.menuMode === "add" ? "Ajouter après " : "Remplacer "}${esc(it.w.name)}</h2>
      <input class="nameinput" data-name placeholder="Nom de l'exercice" value="">
      ${S.menuMode === "add" ? `<p class="s">3 séries de 10, à ajuster dans la grille.</p>` : `<p class="s">Pour cette séance seulement. Les séries et charges restent celles prévues, à ajuster dans la grille.</p>`}
      <button class="primary" data-${S.menuMode === "add" ? "doadd" : "dorename"}="${it.id}">Valider</button><button class="ghost" data-close>Annuler</button></div></div>`;
    return `<div class="veil" data-close><div class="sheet menu"><h2 style="font-size:22px;margin-bottom:8px">${esc(titleOf(it))}</h2>
      <button data-now="${it.id}">Faire maintenant <small>la machine est libre</small></button>
      <button data-move="${it.id}|-1">Monter</button><button data-move="${it.id}|1">Descendre</button>
      <button data-rename="${it.id}">Remplacer <small>par un autre exercice</small></button>
      <button data-addafter="${it.id}">Ajouter un exercice après</button>
      <button data-askcoach="${it.id}">Demander au coach <small>une alternative, une consigne</small></button>
      <button class="danger" data-remove="${it.id}">Retirer de la séance</button>
      <button class="ghost" data-close>Fermer</button></div></div>`;
  }
  return "";
}

function stepFor(w, f) { return f.startsWith("m_") ? MEASURES[f].step : STEP[f] || 1; }
function fmtField(w, f, v) {
  if (v == null) return "—";
  if (f.startsWith("m_")) return fmtM(f, v);
  if (f === "load") return kg(v);
  return String(v);
}
function parseIn(f, buf) {
  if (f.startsWith("m_") && MEASURES[f].mmss) { const d = buf.replace(/\D/g, ""); return d.length > 2 ? +d.slice(0, -2) * 60 + +d.slice(-2) : +d; }
  return parseFloat(buf.replace(",", ".")) || 0;
}
function padHTML() {
  if (!S.sel) return "";
  const it = byId(S.sel.id), w = it.w, s = tgt(w, S.sel.si), f = S.sel.f;
  const label = f.startsWith("m_") ? `${MEASURES[f].lab} (${MEASURES[f].unit}${MEASURES[f].mmss ? ", 152 = 1:52" : ""})` : { load: w.type === "load" ? "Charge (kg)" : "Lest (kg)", reps: "Répétitions", dur: w.side ? (s.durR != null ? "Gauche (s)" : "Durée par côté (s)") : "Durée (s)", durR: "Droite (s)", rir: "RIR" }[f];
  return `<div class="pad"><div class="hd"><span>${esc(w.name)} · ${S.sel.si === "t" ? "total" : `${w.type === "cardio" ? "intervalle" : "série"} ${S.sel.si + 1}`} · ${label}</span><b class="num">${S.sel.buf || fmtField(w, f, s[f])}</b></div>
    <div class="keys">${["7", "8", "9", "⌫", "4", "5", "6", "OK", "1", "2", "3", ",", "0"].map((k) => (k === "OK" ? '<button class="ok" data-key="OK">OK</button>' : `<button data-key="${k}">${k}</button>`)).join("")}
    <button data-key="-">−${kg(stepFor(w, f))}</button><button data-key="+">+${kg(stepFor(w, f))}</button></div></div>`;
}

function savedText() {
  if (S.offline) return "<b>● Gardé sur le téléphone</b> envoi au retour du réseau";
  return S.savedAt ? `<b>● Enregistré</b> ${S.savedAt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "Enregistré à chaque changement";
}
function paintSaved() { const el = S.view.querySelector(".saved span"); if (el) el.innerHTML = savedText(); }

/** Séance pas encore commencée : on la lit, rien n'est enregistré tant qu'on ne démarre pas. */
function previewHTML() {
  const s = S.session, future = S.date > S.ctx.today, past = S.date < S.ctx.today;
  const label = past ? "Saisir la séance" : "Démarrer la séance";
  return `<div class="top read"><div>${backButton("Retour", "data-back")}<div class="eyebrow">${esc(longDate(S.date))}${s.slot ? ` · ${esc(s.slot)}` : ""}</div><h1>${esc(s.name || "Séance")}</h1></div></div>
    ${s.notes ? `<p class="lede">${esc(s.notes)}</p>` : ""}
    <div class="card plan">${sessionPreview(s)}</div>
    <div class="foot"><button class="${future ? "main" : "sec2"}" data-adjust>${future ? "Retoucher avec le coach" : "Retoucher"}</button><button class="${future ? "sec2" : "main"}" data-begin>${future ? "Démarrer" : label}</button></div>`;
}
function adjustSession() {
  openAdjust({
    title: "Retoucher la séance", lede: "Choisis les exercices concernés, touche ce que tu veux changer, ou dis-le avec tes mots. Tu valides avant que ça change.",
    targets: [...new Set(S.items.map(titleOf))], chips: ADJUST_SESSION, placeholder: "Ex. : remplace les fentes, mon genou tire un peu.",
    onSend: async (text) => {
      await S.ctx.repo.postMessage(`[Affiner Séance ${S.date}] ${text}`, localStamp());
      S.ctx.invalidate("conversation");
      flash("Envoyé. La proposition du coach arrivera dans « À valider ».", { ms: 4500 });
    },
  });
}

function paint() {
  S.view.classList.toggle("reading", S.preview);
  if (S.preview) { S.view.innerHTML = previewHTML(); return; }
  const total = S.items.reduce((a, it) => a + it.w.sets.length, 0);
  const done = S.items.reduce((a, it) => a + it.w.sets.filter((s) => s.done).length, 0);
  const rirTarget = (S.session.exercises || []).map((e) => String(e.notes || "").match(/RIR\s*(\d(?:-\d)?)/)).find(Boolean);
  S.view.innerHTML = `<div class="top"><div class="r1"><button class="back" data-back aria-label="Retour">${ICON.back}</button>
      <h1>${esc(S.session.name || "Séance")}<small>${esc(longDate(S.date))} · ${done}/${total} séries</small></h1>
      <button class="ov${S.overview ? " on" : ""}" data-ov>Aperçu</button></div>
      <div class="prog">${S.items.map((it) => `<i class="${exDone(it) ? "d" : S.cur === it.id ? "c" : ""}"></i>`).join("")}</div>
      <div class="saved"><span>${savedText()}</span><span>${rirTarget ? `RIR cible ${rirTarget[1]}` : ""}</span></div></div>
    ${S.adjusted.length ? `<div class="adj"><span>±</span><span>Ajusté au démarrage : ${S.adjusted.map((a) => `<b>${esc(a.name)}</b> ${esc(a.to)}`).join(" · ")}</span></div>` : ""}
    <div class="stack">${stackHTML()}</div>
    ${S.sel ? "" : `<div class="foot one"><button class="${done === total ? "main" : "sec2"}" data-finish>Terminer la séance</button></div>`}
    ${sheetHTML()}${padHTML()}`;
  S.view.classList.toggle("hidepad", !!S.sel);
}

// ---------------------------------------------------------------------------
// Événements
// ---------------------------------------------------------------------------
function nextCur() { const n = S.items.find((it) => !exDone(it)); S.cur = n ? n.id : null; }
function groupOf(it) { return it.ss ? S.items.filter((x) => x.ss === it.ss) : [it]; }
const blankSet = (w) => (w.type === "time" ? { dur: 30, durR: null, load: 0, done: false } : { reps: 10, load: 0, rir: null, done: false });

/** Le chiffre tapé au pavé est gardé quand on touche ailleurs, pas seulement avec OK. */
function commitPad() {
  if (S.sel && S.sel.buf) { tgt(byId(S.sel.id).w, S.sel.si)[S.sel.f] = parseIn(S.sel.f, S.sel.buf); save(); }
  S.sel = null;
}
function begin() {
  S.preview = false;
  if (S.date >= S.ctx.today) S.sheet = "feel"; // une séance passée se saisit telle qu'elle a été faite
  paint(); S.view.scrollTop = 0;
}

function onClick(ev) {
  if (!S) return;
  const t = ev.target.closest("button, .veil");
  if (S.sel && !ev.target.closest(".pad")) { commitPad(); if (!t || t.dataset.cell === undefined) paint(); }
  if (!t) return;
  const d = t.dataset;
  if (d.begin !== undefined) return begin();
  if (d.adjust !== undefined) return adjustSession();
  if (d.notyet !== undefined) { if (ev.target === t) { S.sheet = null; S.preview = true; paint(); } return; }
  if (d.close !== undefined && (t.classList.contains("veil") ? ev.target === t : true)) { S.menu = null; S.menuMode = null; S.sheet = null; S.notes = null; return paint(); }
  if (d.back !== undefined) { flush(); return S.ctx.nav.back("aujourdhui"); }
  if (d.chrono) return openBlockChrono(byId(d.chrono));
  if (d.feel) { S.feel = d.feel; return paint(); }
  if (d.zone) { S.zones = S.zones.includes(d.zone) ? S.zones.filter((z) => z !== d.zone) : [...S.zones, d.zone]; return paint(); }
  if (d.goFeel !== undefined && S.feel) { S.proposal = startAdjustments(S.items.map((x) => x.w), S.feel, S.zones); S.sheet = "adjust"; return paint(); }
  if (d.skip !== undefined || d.start !== undefined) { S.sheet = null; S.startedAt = S.startedAt || localStamp(); save(); return paint(); }
  if (d.accept !== undefined) {
    S.proposal.exercises.forEach((w, i) => { S.items[i].w = w; });
    S.proposal.changes.forEach((c) => { const it = S.items.find((x) => x.w.name === c.name); if (it) it.planChanged = true; });
    S.adjusted = S.proposal.changes; S.sheet = null; S.startedAt = S.startedAt || localStamp(); save(); return paint();
  }
  if (d.ov !== undefined) { S.overview = !S.overview; return paint(); }
  if (d.cur) { S.cur = d.cur; S.overview = false; S.sel = null; return paint(); }
  if (d.notes) { S.notes = d.notes; return paint(); }
  if (d.tg) {
    const [id, k, where] = d.tg.split("|");
    const w = byId(id).w;
    const list = w.measures[where];
    if (list.includes(k)) w.measures[where] = list.filter((x) => x !== k);
    else {
      w.measures[where] = [...list, k].slice(-2);
      const other = where === "per" ? "tot" : "per";
      w.measures[other] = w.measures[other].filter((x) => x !== k);
    }
    if (where === "per") w.sets.forEach((s) => w.measures.per.forEach((x) => { if (s[x] === undefined) s[x] = MEASURES[x].def; }));
    w.total = w.total || {};
    save(); return paint();
  }
  if (d.alldone) { byId(d.alldone).w.sets.forEach((s) => (s.done = true)); nextCur(); save(); return paint(); }
  if (d.menu) { S.menu = d.menu; S.menuMode = null; S.sheet = null; return paint(); }
  if (d.rename) { S.menuMode = "rename"; paint(); S.view.querySelector("[data-name]")?.focus(); return; }
  if (d.addafter) { S.menuMode = "add"; paint(); S.view.querySelector("[data-name]")?.focus(); return; }
  if (d.dorename || d.doadd) {
    const name = (S.view.querySelector("[data-name]")?.value || "").trim();
    if (!name) return;
    if (d.dorename) { const it = byId(d.dorename); it.w.name = name; it.last = "nouveau"; it.planChanged = true; }
    else {
      const i = S.items.findIndex((x) => x.id === d.doadd);
      const orig = { name, format: "standard", planned: { sets: "3", reps: "10", load: null, load_per_hand: false }, executed: { sets: null, reps: null, load: null, load_per_hand: false }, rir: null, notes: null, superset_with_previous: false };
      S.items.splice(i + 1, 0, { id: `n${Date.now()}`, w: toWorking(orig), orig, ss: null, last: "nouveau" });
    }
    S.menu = null; S.menuMode = null; save(); return paint();
  }
  if (d.askcoach) { const it = byId(d.askcoach); flush(); sessionStorage.setItem("cap_coach_ctx", JSON.stringify({ label: `Séance du ${ddmm(S.date)} · ${titleOf(it)}`, prefix: `[Affiner Séance ${S.date}]` })); return S.ctx.nav.go("coach/chat"); }
  if (d.now) {
    const it0 = byId(d.now); const grp = groupOf(it0);
    S.items = S.items.filter((x) => !grp.includes(x));
    const firstTodo = S.items.findIndex((x) => !exDone(x));
    S.items.splice(firstTodo < 0 ? S.items.length : firstTodo, 0, ...grp);
    S.cur = it0.id; S.overview = false; S.menu = null; save(); return paint();
  }
  if (d.move) {
    const [id, dir] = d.move.split("|");
    S.items = moveBlock(S.items, id, Number(dir));
    S.menu = null; save(); return paint();
  }
  if (d.remove) {
    const before = S.items, gone = byId(d.remove), st = S;
    S.items = S.items.filter((x) => x.id !== d.remove);
    if (S.cur === d.remove) nextCur();
    S.menu = null; save(); paint();
    return flash(`${titleOf(gone)} retiré de la séance.`, { ms: 6000, undo: () => { if (S !== st) return; S.items = before; S.cur = gone.id; save(); paint(); } });
  }
  if (d.step) {
    const [id, si, f, dir] = d.step.split("|");
    const w = byId(id).w; const s = tgt(w, si);
    if (s[f] == null && f.startsWith("m_")) { s[f] = MEASURES[f].def; save(); return paint(); }
    s[f] = Math.max(0, Math.round(((s[f] ?? 0) + Number(dir) * stepFor(w, f)) * 10) / 10);
    save(); return paint();
  }
  if (d.rir) { const [id, si, r] = d.rir.split("|"); byId(id).w.sets[Number(si)].rir = Number(r); save(); return paint(); }
  if (d.done) {
    const [id, si] = d.done.split("|"); const it = byId(id); const s = it.w.sets[Number(si)];
    s.done = !s.done;
    delete S.act[id];
    if (groupOf(it).every(exDone)) nextCur();
    save(); return paint();
  }
  if (d.edit) { const [id, si] = d.edit.split("|"); S.act[id] = Number(si); return paint(); }
  if (d.split) { byId(d.split).w.sets.forEach((s) => (s.durR = s.dur)); save(); return paint(); }
  if (d.unsplit) { byId(d.unsplit).w.sets.forEach((s) => (s.durR = null)); save(); return paint(); }
  if (d.addround) { d.addround.split(",").forEach((id) => { const w = byId(id).w; const last = w.sets[w.sets.length - 1]; w.sets.push(last ? { ...last, done: false } : blankSet(w)); }); save(); return paint(); }
  if (d.addset) { const w = byId(d.addset).w; const last = w.sets[w.sets.length - 1]; w.sets.push(last ? { ...last, done: false } : blankSet(w)); save(); return paint(); }
  if (d.cell) { const [id, si, f] = d.cell.split("|"); S.sel = { id, si: si === "t" ? "t" : Number(si), f, buf: "" }; paint(); S.view.querySelector(`[data-cell="${d.cell}"]`)?.scrollIntoView({ block: "nearest" }); return; }
  if (d.key && S.sel) {
    const w = byId(S.sel.id).w; const s = tgt(w, S.sel.si); const f = S.sel.f;
    if (d.key === "OK") { commitPad(); return paint(); }
    if (d.key === "⌫") S.sel.buf = S.sel.buf.slice(0, -1);
    else if (d.key === "+" || d.key === "-") { s[f] = Math.max(0, Math.round(((s[f] ?? (MEASURES[f] && MEASURES[f].def) ?? 0) + (d.key === "+" ? 1 : -1) * stepFor(w, f)) * 10) / 10); S.sel.buf = ""; save(); }
    else S.sel.buf += d.key;
    return paint();
  }
  if (d.finish !== undefined) return finish();
}

async function finish() {
  const started = S.startedAt ? new Date(S.startedAt) : null;
  const minutes = started ? Math.max(5, Math.round((Date.now() - started.getTime()) / 60000)) : null;
  if (minutes && minutes < 240) S.session.session_duration_min = minutes;
  persistLocal();
  S.dirty = true;
  S.ctx.savingSession = flush(); // sans attendre : hors réseau, tout part avec la fin de séance
  S.ctx.nav.go(`saisie/fin/${S.date}`);
}

/** #seance/<date> : lire la séance, ou reprendre celle qui est commencée. #seance/<date>/go : la démarrer. */
export async function render(view, ctx, [dateParam, mode]) {
  const date = dateParam || ctx.today;
  const [file, summary] = await Promise.all([ctx.repo.sessionFile(date), ctx.summary()]);
  if (view.stale) return;
  const session = ctx.drafts.latest(date, file ? (file.sessions || []).find((s) => s.date === date) || null : null);
  if (!session || !(session.exercises || []).length) { S = null; view.innerHTML = `<div class="error-box"><h2>Pas de séance ${esc(longDate(date))}</h2><p>Rien de prévu ce jour-là.</p><button data-nav="semaine">Voir la semaine</button></div>`; view.classList.add("reading"); return; }
  const fresh = sessionStage(session) === "prevue";
  const history = summary.exercise_history || {};
  S = {
    ctx, view, date, session, weekLabel: file ? file.week_label : "app",
    items: buildItems(session, history, date), cur: null, overview: false, act: {}, sel: null, menu: null, menuMode: null, notes: null,
    preview: fresh && mode !== "go", sheet: fresh && mode === "go" && date >= ctx.today ? "feel" : null,
    feel: null, zones: [], proposal: null, adjusted: session.start_adjustment || [], startedAt: session.started_at || null, savedAt: null, offline: false, dirty: false,
  };
  nextCur();
  view.onclick = onClick;
  paint();
}

export function leave() {
  if (S) flush();
  S = null; // la suite de l'envoi revient à drafts.sync
}
function onHide() { if (document.visibilityState === "hidden" && S) flush(); }
document.addEventListener("visibilitychange", onHide);
window.addEventListener("online", () => { if (S && S.dirty) flush(); });
