// Semaine « G · Créneaux » (VERDICTS 3) : la semaine écrite, posée sur la grille midi / soir.
import { sessionStage } from "./session-model.js";

const SLOT_OF = { midi: "m", soir: "s" };
const SLOT_NAME = { m: "midi", s: "soir" };

function kindOf(session) {
  if (!session) return null;
  if (session.type === "repos") return null;
  if (session.type === "rugby") return /match/i.test(session.name || "") ? "match" : "club";
  const ex = session.exercises || [];
  if (ex.length && ex.every((e) => e.format === "cardio")) return "cardio";
  if (session.type === "musculation" && ex.length) return "gym";
  return "autre";
}

export function weekGrid({ days, slots, played = [] }) {
  return days.map(({ date, session }, i) => {
    const base = slots[i] || { m: "l", s: "l" };
    const avail = (v) => (v === "p" ? { kind: "pris" } : v === "club" ? { kind: "club", label: "Club", fixed: true } : { kind: "libre" });
    const cell = { date, m: avail(base.m), s: avail(base.s) };
    const match = played.find((f) => f.date === date);
    if (match) {
      cell.m = { kind: "match", label: match.opponent, fixed: true, match };
      cell.s = { kind: "match", label: match.opponent, fixed: true, match };
      return cell;
    }
    const kind = kindOf(session);
    if (kind) {
      const club = base.s === "club" ? "s" : base.m === "club" ? "m" : null;
      let slot = SLOT_OF[session.slot] || (kind === "club" ? club || "s" : "s");
      const secondClub = session.secondary && session.secondary.type === "rugby";
      if (secondClub && !session.slot) slot = "m";
      if (kind !== "club" && club === slot && !session.slot) slot = slot === "s" ? "m" : "s";
      cell[slot] = { kind, label: kind === "club" ? "Club" : session.name || "Séance", session, stage: sessionStage(session) };
      if (secondClub) cell[slot === "m" ? "s" : "m"] = { kind: "club", label: "Club", fixed: true };
    }
    return cell;
  });
}

/** Déplacer la séance d'un jour vers une autre date / un autre créneau : ce qu'il faut écrire. */
export function moveSession(days, fromDate, { date, slot }) {
  const from = days.find((d) => d.date === fromDate);
  if (!from || !from.session) throw new Error("Pas de séance à déplacer.");
  const target = days.find((d) => d.date === date);
  if (date !== fromDate && target && target.session && kindOf(target.session)) throw new Error("Ce jour a déjà une séance.");
  const { secondary, ...rest } = from.session;
  const club = secondary && secondary.type === "rugby";
  if (date === fromDate) return { write: { [date]: { ...from.session, slot: SLOT_NAME[slot] } }, remove: [] };
  const write = { [date]: { ...rest, date, slot: SLOT_NAME[slot] } };
  if (club) write[fromDate] = { date: fromDate, type: "rugby", name: secondary.name || "Entraînement club", exercises: [], notes: secondary.notes || null };
  return { write, remove: club ? [] : [fromDate] };
}

const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** Où en est la semaine, en une phrase : ce qui reste à faire, et le match s'il est devant. */
export function weekPhrase(grid, today) {
  const all = grid.flatMap((d, i) => ["m", "s"].filter((k) => d[k].kind === "gym" || d[k].kind === "cardio").map((k) => ({ date: d.date, when: `${DAY_NAMES[i]} ${SLOT_NAME[k]}`, stage: d[k].stage })));
  const mi = grid.findIndex((d) => d.m.kind === "match" && d.date >= today);
  const match = mi < 0 ? "" : ` Match ${DAY_NAMES[mi]} : ${grid[mi].m.label}.`;
  const done = all.filter((x) => x.stage === "faite").length;
  const left = all.filter((x) => x.stage !== "faite" && x.date >= today);
  const list = left.map((x) => x.when).join(", ").replace(/, ([^,]*)$/, " et $1");
  const s = (n) => (n > 1 ? "s" : "");
  if (grid[6].date < today) return all.length ? `${done} séance${s(done)} faite${s(done)} sur ${all.length}.` : "Pas de séance cette semaine-là.";
  if (!all.length) return `Aucune séance prévue. Donne tes créneaux au coach, il les place.${match}`;
  if (!left.length) return `Plus de séance à venir cette semaine, ${done} faite${s(done)} sur ${all.length}.${match}`;
  return `${done ? "Il reste" : "Au programme"} ${left.length} séance${s(left.length)} : ${list}.${match}`;
}
