// Carte de proposition du coach : ce qui change, exercice par exercice (− / +).

const fmtLoad = (v) => String(v).replace(".", ",");
export function plannedText(ex) {
  const p = ex.planned || {};
  const has = (v) => v != null && v !== "" && v !== "-";
  let t = has(p.sets) && has(p.reps) ? `${p.sets} × ${p.reps}` : has(p.reps) ? String(p.reps) : has(p.sets) ? `${p.sets} séries` : "";
  if (has(p.load)) t += `${t ? " · " : ""}${fmtLoad(p.load)} kg${p.load_per_hand ? " /main" : ""}`;
  return t || "—";
}

export function sessionChanges(before, after) {
  const a = (before && before.exercises) || [];
  const b = (after && after.exercises) || [];
  const out = [];
  for (const ex of a) {
    const twin = b.find((x) => x.name === ex.name);
    if (!twin) out.push({ name: ex.name, from: plannedText(ex), to: null });
    else if (plannedText(twin) !== plannedText(ex)) out.push({ name: ex.name, from: plannedText(ex), to: plannedText(twin) });
  }
  for (const ex of b) if (!a.some((x) => x.name === ex.name)) out.push({ name: ex.name, from: null, to: plannedText(ex) });
  return out;
}
