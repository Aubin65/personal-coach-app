// Chrono de séance (prototype/chrono.prototype.html, variante A · Plein écran, retenue le 21/12).
// Pur : chaque fonction reçoit l'heure (ms). Le temps se recalcule depuis des
// horodatages, donc il survit à l'écran verrouillé, au changement d'écran et au
// rechargement (l'état se garde tel quel dans le téléphone).

/** Format du bloc (exercice de tête) → réglages du chrono. */
export function chronoPlan(lead) {
  const m = (lead && lead.block_meta) || {};
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  switch (lead && lead.format) {
    case "for_time": return { mode: "for_time", rounds: n(m.rounds), cap_s: n(m.duration_min) ? n(m.duration_min) * 60 : null };
    case "amrap": return { mode: "amrap", dur_s: (n(m.duration_min) || 10) * 60 };
    case "emom": return { mode: "emom", n: n(m.rounds) || n(m.duration_min) || 10, int_s: n(m.round_seconds) || 60 };
    default: return { mode: "circuit", rounds: n(m.rounds), rest_s: n(m.rest_seconds) || 0 };
  }
}

export function startChrono(plan, now) {
  return { plan, t0: now, pausedMs: 0, pausedAt: null, laps: [], rounds: 0, extra: 0, restEnd: null };
}
const rawEl = (c, now) => ((c.pausedAt ?? now) - c.t0 - c.pausedMs) / 1000;

/** Fin du chrono (en secondes depuis le départ), ou null s'il tourne encore. */
function endAt(c, el) {
  const p = c.plan;
  if ((p.mode === "for_time" || p.mode === "circuit") && p.rounds && c.laps.length >= p.rounds) return c.laps.at(-1);
  if (p.mode === "for_time" && p.cap_s && el >= p.cap_s) return p.cap_s;
  if (p.mode === "amrap" && el >= p.dur_s) return p.dur_s;
  if (p.mode === "emom" && el >= p.n * p.int_s) return p.n * p.int_s;
  return null;
}
export const chronoElapsed = (c, now) => { const el = rawEl(c, now); const end = endAt(c, el); return end ?? el; };

export function pauseChrono(c, now) { return c.pausedAt != null ? c : { ...c, pausedAt: now }; }
export function resumeChrono(c, now) { return c.pausedAt == null ? c : { ...c, pausedMs: c.pausedMs + (now - c.pausedAt), pausedAt: null }; }

/** Tour validé (for time, circuit) : le circuit enchaîne sur son repos. */
export function lapChrono(c, now) {
  const el = rawEl(c, now);
  if (endAt(c, el) != null) return c;
  const laps = [...c.laps, el];
  const work = [...(c.work || []), el - roundStart(c)];
  const last = c.plan.rounds && laps.length >= c.plan.rounds;
  const restEnd = c.plan.mode === "circuit" && c.plan.rest_s && !last ? el + c.plan.rest_s : null;
  return { ...c, laps, work, restEnd };
}
/** Début du tour en cours : fin réelle du repos (passé, rallongé) ou fin du tour d'avant. */
export const roundStart = (c) => (c.restEnd != null ? c.restEnd : c.laps.at(-1) || 0);
export const addRound = (c, now) => (endAt(c, rawEl(c, now)) != null ? c : { ...c, rounds: c.rounds + 1 });
export const addRest = (c, s) => (c.restEnd == null ? c : { ...c, restEnd: c.restEnd + s });
export const skipRest = (c, now) => ({ ...c, restEnd: rawEl(c, now) });

/** Où en est le chrono : phase (effort, repos, pause, fini) et ce qu'il faut afficher. */
export function chronoStatus(c, now) {
  const p = c.plan, el = rawEl(c, now), end = endAt(c, el);
  if (end != null) {
    const out = { phase: "fini", el: end };
    if (p.mode === "for_time" && p.cap_s && end === p.cap_s && !(p.rounds && c.laps.length >= p.rounds)) out.capped = true;
    return out;
  }
  const phase = c.pausedAt != null ? "pause" : "effort";
  if (p.mode === "amrap") return { phase, el, left: p.dur_s - el, rounds: c.rounds };
  if (p.mode === "emom") return { phase, el, minute: Math.floor(el / p.int_s) + 1, inLeft: p.int_s - (el % p.int_s) };
  const round = c.laps.length + 1;
  if (p.mode === "circuit") return c.restEnd != null && el < c.restEnd ? { phase: phase === "pause" ? "pause" : "repos", el, round, restLeft: c.restEnd - el } : { phase, el, round };
  return { phase, el, round, left: p.cap_s ? p.cap_s - el : null };
}

/** Résultat enregistré dans la séance : tours (m_tours), répétitions du tour entamé (m_stat), temps (m_time), temps par tour. */
export function chronoResult(c, now) {
  const p = c.plan, el = Math.round(chronoElapsed(c, now));
  // Temps de chaque tour sans le repos qui le précède (le temps total, lui, le compte).
  const laps = (c.work || c.laps.map((t, i) => t - (c.laps[i - 1] || 0))).map((t) => Math.round(t));
  if (p.mode === "amrap") return { m_tours: c.rounds, ...(c.extra ? { m_stat: c.extra } : {}), m_time: el, laps: [] };
  if (p.mode === "emom") return { m_tours: Math.min(p.n, Math.floor(el / p.int_s)), m_time: el, laps: [] };
  return { m_tours: c.laps.length, m_time: el, laps };
}
