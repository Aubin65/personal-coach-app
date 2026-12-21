// Placement des séances dans les créneaux libres de la semaine (Forge, étape 2).
// Règles validées (prototype/VERDICTS.md › Forge) :
// - jambes lourdes jamais à moins de J−4 du match, cardio intense jamais à moins de J−2 ;
// - un jour d'entraînement club, ni lourd ni cardio ; le haut du corps y va le midi ;
// - salle à J−2 ou moins pénalisée ; une séance par jour au plus si possible ;
// - deux cardios, ou deux séances lourdes, évitent des jours qui se suivent.
// Une séance = { id, kind: "gym" | "cardio", heavy?: boolean }.
// Une case = "<jour 0-6>|m" (midi) ou "<jour>|s" (soir).

const SLOTS = ["m", "s"];
const NO_MATCH = 99;

const isFree = (week, d, s) => week[d] && week[d][s] === "l";
const isClubDay = (week, d) => week[d].m === "club" || week[d].s === "club";

/** Jours jusqu'au prochain match de la semaine (0 le jour même), 99 sans match. */
function toMatch(week, d) {
  for (let i = d; i < week.length; i++) if (week[i].m === "match") return i - d;
  return NO_MATCH;
}

/** [score, raisons] si la séance peut aller dans la case, null si une règle l'interdit. */
function rate(week, se, d, s) {
  if (!isFree(week, d, s)) return null;
  const tm = toMatch(week, d);
  if (se.heavy && tm < 4) return null;
  if (se.kind === "cardio" && tm < 2) return null;
  if (isClubDay(week, d) && (se.heavy || se.kind === "cardio")) return null;
  let score = 3;
  const why = [];
  if (se.heavy) {
    score += Math.min(tm, 7) / 2;
    why.push(tm < NO_MATCH ? `loin du match (J−${tm}), jambes fraîches le jour J` : "pas de match : on charge");
  }
  if (se.kind === "gym" && s === "s") score += 0.4;
  if (se.kind === "cardio" && s === "m") score += 0.2;
  if (isClubDay(week, d)) {
    score += se.kind === "gym" && s === "m" ? 2.5 : -0.5;
    why.push("jour d'entraînement : haut du corps le midi, jambes fraîches le soir");
  }
  if (se.kind === "gym" && tm <= 2) score -= 1;
  if (se.kind === "cardio" && tm < NO_MATCH) why.push(`J−${tm} : le souffle sans entamer le match`);
  return [score, why];
}

export function slotAllowed(week, session, d, s) {
  return rate(week, session, d, s) !== null;
}

const dayOf = (key) => Number(key.split("|")[0]);
const clash = (a, b) => a.kind === b.kind && (a.kind === "cardio" || (a.heavy && b.heavy));

/** Place les séances (dans l'ordre donné, les épinglées d'abord) : { id: case }. */
export function placeSessions(week, sessions, pins = {}) {
  const placed = {};
  const used = new Set();
  for (const se of sessions) {
    if (pins[se.id]) { placed[se.id] = pins[se.id]; used.add(pins[se.id]); }
  }
  for (const se of sessions) {
    if (placed[se.id]) continue;
    let best = null;
    for (let d = 0; d < week.length; d++) {
      for (const s of SLOTS) {
        const key = `${d}|${s}`;
        if (used.has(key)) continue;
        const r = rate(week, se, d, s);
        if (!r) continue;
        let score = r[0] - Object.values(placed).filter((k) => dayOf(k) === d).length * 6;
        for (const [id, k] of Object.entries(placed)) {
          const other = sessions.find((x) => x.id === id);
          if (other && clash(other, se) && Math.abs(dayOf(k) - d) <= 1) score -= 1.5;
        }
        if (!best || score > best[0]) best = [score, key];
      }
    }
    if (best) { placed[se.id] = best[1]; used.add(best[1]); }
  }
  return placed;
}

/** Pourquoi la séance est dans cette case, en une ligne. */
export function slotReason(week, session, key, { pinned = false } = {}) {
  const [d, s] = key.split("|");
  const r = rate(week, session, Number(d), s);
  const parts = r ? [...r[1]] : ["va contre une règle, gardée parce que tu l'as choisie"];
  if (pinned) parts.unshift("épinglée par toi");
  return parts.join(" · ") || "créneau libre";
}

/** Meilleur créneau d'un jour donné pour une séance (null si aucun ne tient les règles). */
export function bestSlotOnDay(week, session, d, used = new Set()) {
  let best = null;
  for (const s of SLOTS) {
    const key = `${d}|${s}`;
    if (used.has(key)) continue;
    const r = rate(week, session, d, s);
    if (r && (!best || r[0] > best[0])) best = [r[0], key];
  }
  return best ? best[1] : null;
}
