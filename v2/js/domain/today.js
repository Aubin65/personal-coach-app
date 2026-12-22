// État du jour pour l'écran Aujourd'hui (VERDICTS › Saisies, états validés le 21/12) :
// repos, séance, séance en cours, salle + club, club, veille de match, match, séance faite.
// Pas de check-in ; jamais de primer proposé d'office.
import { addDays, weekdayIndex } from "./dates.js";
import { hasExecuted, sessionStage } from "./session-model.js";

const isGym = (s) => !!s && (s.type === "musculation" || s.type === "autre") && (s.exercises || []).length > 0;
const KIND = { prevue: "seance", en_cours: "en_cours", faite: "faite" };

/** Jours de club de la semaine : ses créneaux posés à la main s'ils existent, sinon les jours habituels des réglages. */
export function clubDays(club, weekSlots) {
  if (!Array.isArray(weekSlots)) return club;
  return { ...club, weekdays: weekSlots.flatMap((d, i) => (d.m === "club" || d.s === "club" ? [i + 1] : [])) };
}

export function dayState({ date, session, club, fixtures }) {
  const match = fixtures.find((f) => f.date === date);
  if (match) return { kind: "match", match, session, suggestPrimer: false };
  const clubDay = (club && club.weekdays || []).includes(weekdayIndex(date) + 1)
    || (session && session.type === "rugby")
    || !!(session && session.secondary && session.secondary.type === "rugby");
  const tomorrow = fixtures.find((f) => f.date === addDays(date, 1));

  if (isGym(session)) {
    const gym = { kind: KIND[sessionStage(session)], session };
    if (clubDay) return { kind: "double", parts: [gym, { kind: "club" }], session, suggestPrimer: false, match: tomorrow || null };
    return { ...gym, suggestPrimer: false, match: tomorrow || null };
  }
  if (clubDay) return { kind: "club", session, suggestPrimer: false, match: tomorrow || null };
  if (tomorrow) return { kind: "veille", match: tomorrow, session, suggestPrimer: false };
  return { kind: "repos", session, suggestPrimer: false };
}

/**
 * Traînée du cadran (Sillage) : une marque par séance d'entraînement du bloc, triée par date.
 * « faite » si saisie ; avant aujourd'hui sans saisie, « manquee » ; sinon « a_venir ».
 * Le repos et le club ne laissent pas de marque.
 */
export function blockTrail(entries, today) {
  return entries
    .filter(({ session: s }) => !!s && s.type !== "repos" && s.type !== "rugby" && (s.exercises || []).length > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, session }) => hasExecuted(session) ? "faite" : date < today ? "manquee" : "a_venir");
}

/** Bloc en cours (summary.json › block_progress). */
export function currentBlock(summary, today) {
  const blocks = Object.values((summary && summary.block_progress) || {});
  return blocks.find((b) => b.start <= today && today <= b.end) || blocks.find((b) => b.status === "en_cours") || null;
}
export function blockLabel(block, today) {
  if (!block) return "";
  if (today && block.end && today > block.end) return `Bloc ${block.label} terminé`;
  return `Bloc ${block.label}${block.week ? ` · semaine ${block.week}/${block.weeks}` : ""}`;
}

/** Meilleure charge d'un objectif chiffré depuis le début du bloc (« 85-85-90 » : chaque série compte). */
export function liftProgress(objective, history, since) {
  const { exercise, start, target } = objective;
  const loads = ((history || {})[exercise] || []).filter((e) => e.date >= since)
    .flatMap((e) => String(e.load ?? "").split("-").map((x) => parseFloat(x.replace(",", ".")))).filter(Number.isFinite);
  const current = Math.max(objective.current || 0, ...loads) || start || 0;
  const pct = target > start ? Math.round(((current - start) / (target - start)) * 100) : 100;
  return { exercise, current, target, pct: Math.max(0, Math.min(100, pct)) };
}
/** Étape : le premier objectif chiffré du bloc ; null sans bloc ni chiffre. */
export function stepProgress(block, history) {
  const lift = block && (block.objectives || []).find((o) => o.kind === "lift" && o.target);
  return lift ? liftProgress(lift, history, block.start) : null;
}
