// Semaine « G · Créneaux » (VERDICTS 3) : la semaine écrite, posée sur la grille midi / soir.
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
      cell[slot] = { kind, label: kind === "club" ? "Club" : session.name || "Séance", session };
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
