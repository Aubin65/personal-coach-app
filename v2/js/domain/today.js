// État du jour pour l'écran Aujourd'hui (VERDICTS › Saisies, états validés le 21/12) :
// repos, séance, salle + club, club, veille de match, match, séance faite.
// Pas de check-in ; jamais de primer proposé d'office.
import { addDays, weekdayIndex } from "./dates.js";

const isGym = (s) => !!s && (s.type === "musculation" || s.type === "autre") && (s.exercises || []).length > 0;
const hasExecuted = (s) => (s.exercises || []).some((e) => {
  const x = e.executed || {};
  return (x.sets != null && x.sets !== "-" && x.sets !== "") || x.block_result || e.block_result;
});

export function dayState({ date, session, club, fixtures }) {
  const match = fixtures.find((f) => f.date === date);
  if (match) return { kind: "match", match, session, suggestPrimer: false };
  const clubDay = (club && club.weekdays || []).includes(weekdayIndex(date) + 1)
    || (session && session.type === "rugby")
    || !!(session && session.secondary && session.secondary.type === "rugby");
  const tomorrow = fixtures.find((f) => f.date === addDays(date, 1));

  if (isGym(session)) {
    const gym = { kind: hasExecuted(session) ? "faite" : "seance", session };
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
