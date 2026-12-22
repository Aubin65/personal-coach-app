// Séance « Lignes » (VERDICTS › Séance A) ⇄ format data/training/app-log.
// Le fichier garde sa convention (valeurs à tirets par série, une valeur unique
// si toutes les séries sont égales, ADR des sessions existantes) ; l'écran
// travaille sur une ligne par série, cochée ou non.
//
// Types de mesure (CONTEXT.md) : load (charge × reps) · bw (poids du corps, lest
// facultatif) · time (durée, par côté possible) · cardio (intervalles) · circuit.

export const MEASURES = {
  m_dist: { lab: "Distance", unit: "m", step: 50, def: 500, log: "distance_m", total: "total_distance_m" },
  m_km: { lab: "Distance", unit: "km", step: 0.5, def: 10, log: "distance_km", total: "total_distance_km" },
  m_dur: { lab: "Durée", unit: "s", step: 5, def: 20, log: "time_s", total: "total_time_s" },
  m_min: { lab: "Durée", unit: "min", step: 1, def: 30, log: "time_min", total: "total_time_min" },
  m_pace: { lab: "Allure", unit: "/500 m", step: 1, def: 115, mmss: true, log: "pace_s_500m", total: "avg_pace_s_500m" },
  m_watts: { lab: "Puissance", unit: "W", step: 5, def: 150, log: "watts", total: "avg_watts" },
  m_cal: { lab: "Calories", unit: "cal", step: 1, def: 40, log: "cal", total: "total_cal" },
  m_chrono: { lab: "Chrono", unit: "s", step: 0.1, def: 4.5, log: "chrono_s", total: "best_chrono_s" },
  m_fc: { lab: "FC moyenne", unit: "bpm", step: 1, def: 140, log: "hr", total: "avg_hr" },
  m_tours: { lab: "Tours complets", unit: "tours", step: 1, def: 5, total: "rounds" },
  m_stat: { lab: "Tour entamé", unit: "stations faites", step: 1, def: 1, total: "extra_stations" },
  m_time: { lab: "Temps", unit: "min:s", step: 5, def: 600, mmss: true, total: "total_time_s" },
};
export const MEASURE_CHOICES = {
  cardio: ["m_dist", "m_km", "m_dur", "m_min", "m_pace", "m_watts", "m_cal", "m_chrono", "m_fc"],
  circuit: ["m_tours", "m_stat", "m_time", "m_fc"],
};
const MAX_MEASURES = 2;
const BLOCK_FORMATS = new Set(["amrap", "for_time", "emom", "circuit", "other"]);

const num = (v) => {
  if (v == null) return null;
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const isBlank = (v) => v == null || v === "" || v === "-";
const splitDash = (v) => (isBlank(v) ? [] : String(v).split("-"));
const SECONDS = /^\s*(\d+(?:[.,]\d+)?)\s*s\b/i;

function exerciseType(ex) {
  if (ex.format === "cardio") return "cardio";
  if (BLOCK_FORMATS.has(ex.format)) return "circuit";
  const reps = String((ex.planned && ex.planned.reps) || (ex.executed && ex.executed.reps) || "");
  if (SECONDS.test(reps)) return "time";
  const load = ex.planned && ex.planned.load;
  return isBlank(load) || num(load) === 0 ? "bw" : "load";
}

/** Une ligne par série : les séries faites d'abord (réalisé), le reste du prévu. */
export function toWorking(ex) {
  const type = exerciseType(ex);
  const planned = ex.planned || {};
  const executed = ex.executed || {};
  const plannedSets = parseInt(planned.sets, 10) || 1;
  const plan = { sets: plannedSets, reps: planned.reps ?? null, load: planned.load ?? null };
  const base = { name: ex.name, type, plan, notes: ex.notes || null, side: /côté/i.test(String(planned.reps || "")), perHand: !!planned.load_per_hand };

  if (type === "cardio") {
    const done = Array.isArray(executed.intervals) ? executed.intervals : [];
    const measures = ex.measures || { per: [], tot: [] };
    const n = Math.max(plannedSets, done.length, parseInt(executed.sets, 10) || 0);
    const sets = Array.from({ length: n }, (_, i) => {
      const row = { done: i < (parseInt(executed.sets, 10) || 0) };
      for (const k of measures.per) row[k] = done[i] && done[i][MEASURES[k].log] != null ? done[i][MEASURES[k].log] : null;
      return row;
    });
    const total = {};
    for (const k of measures.tot) total[k] = executed[MEASURES[k].total] ?? null;
    return { ...base, sets, measures, total, work: planned.reps || (planned.work_s ? `${planned.work_s} s` : null), rest_s: planned.rest_s ?? null };
  }
  if (type === "circuit") {
    const measures = ex.measures || { per: [], tot: ["m_tours"] };
    return { ...base, sets: [{ done: !isBlank(ex.block_result) }], measures, total: ex.measures_total || {}, block_meta: ex.block_meta || null, laps: ex.lap_times_s || [] };
  }

  const doneN = isBlank(executed.reps) && isBlank(executed.load) ? 0 : parseInt(executed.sets, 10) || splitDash(executed.reps).length || 1;
  const pick = (vals, i) => (vals.length > 1 ? vals[i] : vals[0]);
  const exReps = splitDash(executed.reps), exLoad = splitDash(executed.load), exRir = splitDash(ex.rir);
  const n = Math.max(plannedSets, doneN);
  const sets = Array.from({ length: n }, (_, i) => {
    const done = i < doneN;
    const repsRaw = done ? pick(exReps, i) : planned.reps;
    const loadRaw = done ? pick(exLoad, i) : planned.load;
    const row = { load: num(loadRaw) ?? (type === "load" ? 0 : 0), rir: done ? num(pick(exRir, i)) : null, done };
    if (type === "time") {
      const lr = String(repsRaw || "").match(/(\d+(?:[.,]\d+)?)\s*s\s*G\s*\/\s*(\d+(?:[.,]\d+)?)\s*s\s*D/i);
      row.dur = lr ? num(lr[1]) : num(String(repsRaw || "").match(SECONDS)?.[1]) ?? num(repsRaw);
      row.durR = lr ? num(lr[2]) : null;
    }
    else row.reps = num(repsRaw);
    if (type === "bw" && !row.load) row.load = 0;
    return type === "time" ? { dur: row.dur, durR: row.durR, load: row.load, done } : { reps: row.reps, load: row.load, rir: row.rir, done };
  });
  return { ...base, sets };
}

const fmtNum = (v) => (v == null ? "" : String(Math.round(v * 100) / 100));
function joinSame(values) {
  if (!values.length || values.every((v) => v === "")) return null;
  return values.every((v) => v === values[0]) ? values[0] : values.join("-");
}

/** Exercice prêt à écrire : prévu et consignes d'origine, réalisé tiré des lignes cochées. */
export function toLog(w, original) {
  const out = { ...original };
  const done = w.sets.filter((s) => s.done);
  const lph = !!(original.executed && original.executed.load_per_hand) || !!(original.planned && original.planned.load_per_hand);

  if (w.type === "cardio") {
    out.measures = w.measures;
    const executed = { sets: done.length ? String(done.length) : null, reps: null, load: null };
    if (done.length && w.measures.per.length) {
      executed.intervals = done.map((s) => Object.fromEntries(w.measures.per.filter((k) => s[k] != null).map((k) => [MEASURES[k].log, s[k]])));
    }
    for (const k of w.measures.tot) if (w.total && w.total[k] != null) executed[MEASURES[k].total] = w.total[k];
    out.executed = executed;
    return out;
  }
  if (w.type === "circuit") {
    out.measures = w.measures;
    const t = w.total || {};
    out.measures_total = t;
    if (w.laps && w.laps.length) out.lap_times_s = w.laps;
    if (!w.sets[0].done) { out.block_result = null; return out; }
    const parts = [];
    if (t.m_tours != null) parts.push(`${t.m_tours} tour${t.m_tours > 1 ? "s" : ""}${t.m_stat ? ` + ${t.m_stat}` : ""}`);
    if (t.m_time != null) parts.push(`${Math.floor(t.m_time / 60)}:${String(t.m_time % 60).padStart(2, "0")}`);
    out.block_result = parts.join(" en ") || "fait";
    return out;
  }

  if (!done.length) {
    out.executed = { sets: null, reps: null, load: null, load_per_hand: lph };
    out.rir = null;
    return out;
  }
  const reps = w.type === "time"
    ? done.map((s) => (s.durR != null ? `${fmtNum(s.dur)}s G/${fmtNum(s.durR)}s D` : `${fmtNum(s.dur)}s${w.side ? "/côté" : ""}`))
    : done.map((s) => fmtNum(s.reps));
  const loads = done.map((s) => (s.load ? fmtNum(s.load) : ""));
  out.executed = { sets: String(done.length), reps: joinSame(reps), load: joinSame(loads), load_per_hand: lph };
  const rirs = done.map((s) => (s.rir == null ? "" : fmtNum(s.rir)));
  out.rir = w.type === "time" ? original.rir ?? null : joinSame(rirs);
  return out;
}

/** Blocs de la séance : exercice seul, superset (fait en tours) ou circuit (stations). */
export function groupBlocks(exercises) {
  const blocks = [];
  exercises.forEach((ex, i) => {
    const last = blocks[blocks.length - 1];
    if (ex.superset_with_previous && last) { last.items.push(i); if (last.kind === "single") last.kind = "superset"; return; }
    blocks.push({ kind: BLOCK_FORMATS.has(ex.format) ? "circuit" : "single", items: [i] });
  });
  return blocks;
}

const hasResult = (e) => {
  const x = e.executed || {};
  return !isBlank(x.sets) || !!x.block_result || !!e.block_result;
};
/** Au moins une série ou un bloc saisi. */
export const hasExecuted = (session) => ((session && session.exercises) || []).some(hasResult);

/**
 * Où en est la séance : « prevue », « en_cours » (démarrée, ou une partie saisie), « faite »
 * (effort noté en fin de séance, ou tout est saisi ; un circuit se saisit sur son premier exercice).
 */
export function sessionStage(session) {
  const ex = (session && session.exercises) || [];
  if (session && session.session_rpe != null) return "faite";
  if (hasExecuted(session)) {
    const all = groupBlocks(ex).every((b) => (b.kind === "circuit" ? hasResult(ex[b.items[0]]) : b.items.every((i) => hasResult(ex[i]))));
    return all ? "faite" : "en_cours";
  }
  return session && session.started_at ? "en_cours" : "prevue";
}

/** Monter (-1) ou descendre (1) un exercice ; un superset (même `ss`) bouge et se franchit d'un bloc. */
export function moveBlock(items, id, dir) {
  const blocks = [];
  for (const it of items) {
    const last = blocks[blocks.length - 1];
    if (it.ss && last && last[0].ss === it.ss) last.push(it); else blocks.push([it]);
  }
  const i = blocks.findIndex((b) => b.some((x) => x.id === id)), j = i + dir;
  if (i < 0 || j < 0 || j >= blocks.length) return items;
  [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
  return blocks.flat();
}

/** Remplacer un exercice pour cette séance : `replaces` garde le nom de celui qui était prévu. */
export function replaceName(exercise, name) {
  const { replaces, ...rest } = exercise;
  const planned = replaces || exercise.name;
  return name === planned ? { ...rest, name } : { ...rest, name, replaces: planned };
}

/** Choisir ce qu'on note : au plus deux mesures par intervalle et deux au total. */
export function toggleMeasure(measures, where, key) {
  const list = measures[where];
  if (list.includes(key)) return { ...measures, [where]: list.filter((k) => k !== key) };
  if (list.length >= MAX_MEASURES) return measures;
  return { ...measures, [where]: [...list, key] };
}

// ---------------------------------------------------------------------------
// Ressenti de démarrage (CONTEXT.md) : la séance s'ajuste, on valide avant.
// Mouvement lourd = l'exercice chargé à la plus grosse charge prévue.
// ---------------------------------------------------------------------------
const round25 = (v) => Math.round(v / 2.5) * 2.5;
const kgTxt = (v) => String(v).replace(".", ",");
export function planLine(w) {
  const n = w.sets.length;
  const first = w.sets[0] || {};
  if (w.type === "load") return `${n} × ${w.plan.reps ?? first.reps}${first.load ? ` · ${kgTxt(first.load)} kg` : ""}`;
  if (w.type === "time") return `${n} × ${first.dur} s${w.side ? " /côté" : ""}`;
  if (w.type === "cardio") return `${n} × ${w.work || "intervalle"}`;
  return `${n} × ${w.plan.reps ?? first.reps}${first.load ? ` · +${kgTxt(first.load)} kg` : ""}`;
}
export function startAdjustments(list, feel, zones = []) {
  const exercises = list.map((w) => ({ ...w, sets: w.sets.map((x) => ({ ...x })) }));
  const changes = [];
  const loads = exercises.map((w, i) => [i, w.type === "load" ? Math.max(...w.sets.map((x) => x.load || 0)) : 0]).filter(([, l]) => l > 0);
  const heavy = loads.length ? loads.reduce((a, b) => (b[1] > a[1] ? b : a))[0] : -1;
  const change = (i, fn) => {
    const w = exercises[i];
    const from = planLine(w);
    fn(w);
    const to = planLine(w);
    if (to !== from) changes.push({ name: w.name, from, to });
  };
  const sore = zones.includes("Bas du dos") || zones.includes("Jambes");
  if (heavy >= 0 && (feel === "moyen" || feel === "cuit" || sore)) {
    const cut = feel === "cuit" ? 0.9 : 0.95;
    change(heavy, (w) => {
      if (feel === "cuit" && w.sets.length > 2) w.sets.pop();
      w.sets.forEach((x) => { if (!x.done) x.load = round25(x.load * cut); });
    });
  }
  if (feel === "cuit") {
    exercises.forEach((w, i) => {
      if (i <= heavy || w.type === "cardio" || w.type === "circuit") return;
      if (w.sets.length > 2) change(i, (x) => x.sets.pop());
    });
  }
  return { exercises, changes };
}

/**
 * Libellé du format d'un bloc, lu sur son premier exercice (format + block_meta, voir prompts/forge-skeleton.md),
 * pour `count` exercices. null pour un exercice seul au format standard.
 */
export function formatLabel(first, count) {
  const m = first.block_meta || {};
  const parts = [];
  if (BLOCK_FORMATS.has(first.format)) {
    if (first.format === "emom") parts.push("EMOM", m.rounds ? `${m.rounds} × ${m.round_seconds || 60} s` : null);
    else if (first.format === "amrap") parts.push("AMRAP", m.duration_min ? `${m.duration_min} min` : null);
    else if (first.format === "for_time") parts.push("For time", m.rounds ? `${m.rounds} tours` : null, m.duration_min ? `limite ${m.duration_min} min` : null);
    else parts.push(first.format === "circuit" ? "Circuit" : "Bloc", m.rounds ? `${m.rounds} tours` : null, m.rest_seconds ? `${m.rest_seconds} s de repos` : null);
    if (count > 1) parts.push(`${count} stations`);
    return parts.filter(Boolean).join(" · ");
  }
  return count > 1 ? `Superset · ${count} exercices enchaînés` : null;
}
