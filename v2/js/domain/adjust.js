// Panneau « Retoucher avec le coach » (Forge, Forge de bloc) : une consigne
// composée de cibles (sur quoi), de raccourcis (quoi) et d'un texte libre.

/** { targets, chips, text } → consigne envoyée au coach ; vide s'il n'y a ni raccourci ni texte. */
export function composeAdjust({ targets = [], chips = [], text = "" } = {}) {
  const free = String(text).trim();
  if (!chips.length && !free) return "";
  const parts = [];
  if (targets.length) parts.push(`Concerne : ${targets.join(", ")}.`);
  for (const c of chips) parts.push(`${c}.`);
  if (free) parts.push(free);
  return parts.join(" ");
}
