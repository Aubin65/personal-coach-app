// Saisies (VERDICTS › Saisies) : conversion de ce qu'on tape vers les fichiers existants.

const ZONES = {
  "Bas du dos": "lombaire", Cou: "cou_nuque",
  "Épaule G": "epaule_gauche", "Épaule D": "epaule_droite", "Épaule": "epaule_droite",
  "Hanche G": "hanche_gauche", "Hanche D": "hanche_droite",
  "Genou G": "genou_gauche", "Genou D": "genou_droit", Genou: "genou_droit",
  "Ischio G": "ischio_jambier_gauche", "Ischio D": "ischio_jambier_droit", Ischio: "ischio_jambier_droit",
  "Mollet G": "mollet_gauche", "Mollet D": "mollet_droit",
  "Cheville G": "cheville_gauche", "Cheville D": "cheville_droite", Cheville: "cheville_droite",
  "Poignet G": "poignet_gauche", "Poignet D": "poignet_droit",
  Autre: "autre",
};
export const PAIN_ZONE_LABELS = ["Bas du dos", "Cou", "Épaule G", "Épaule D", "Genou G", "Genou D", "Ischio G", "Ischio D", "Cheville G", "Cheville D", "Autre"];

export const painZoneIds = (labels) => labels.map((l) => ZONES[l] || "autre");

const TEXT_ZONES = [
  [/genou droit/i, "Genou D"], [/genou gauche/i, "Genou G"],
  [/[ée]paule droite/i, "Épaule D"], [/[ée]paule gauche/i, "Épaule G"],
  [/ischio.{0,10}droit/i, "Ischio D"], [/ischio.{0,10}gauche/i, "Ischio G"],
  [/cheville droite/i, "Cheville D"], [/cheville gauche/i, "Cheville G"],
  [/bas du dos|lombaire/i, "Bas du dos"], [/\bcou\b|nuque/i, "Cou"],
];
/** Zones citées dans une note (pour proposer de l'enregistrer en gêne). */
export function zonesInText(text) {
  return TEXT_ZONES.filter(([re]) => re.test(text)).map(([, z]) => z);
}

const CONTACT = (n) => (n == null ? null : n <= 2 ? "leger" : n === 3 ? "modere" : "intense");
const STATUS = { Titulaire: "titulaire", "Remplaçant": "remplacant", "Pas joué": "pas_joue" };

/** Après-match → `performance` de la rencontre (data/schedule) + charge du jour. */
export function matchPerformance(f, loggedAt) {
  const played = f.role && f.role !== "Pas joué";
  return {
    status: STATUS[f.role] || null,
    minutes_played: played ? f.minutes : 0,
    position: played ? f.poste || null : null,
    score: { for: f.nous, against: f.eux },
    rpe: played ? f.mRpe ?? null : null,
    duration_min: played ? f.minutes : null,
    contact_intensity: played ? CONTACT(f.contacts) : null,
    feel: played && f.souffle ? { souffle: f.souffle } : null,
    pain_zones: painZoneIds(f.mDoul || []),
    notes: (f.note || "").trim(),
    logged_at: loggedAt,
  };
}

export function endOfSessionMessage({ date, name, rpe, duration, gene, zones, note }) {
  let t = `[Fin de séance ${date}] ${name} : RPE ${rpe}/10, ${duration} min.`;
  t += gene === "Oui" ? ` Gêne : ${zones.length ? zones.join(", ") : "à préciser"}.` : " Pas de gêne.";
  if (note && note.trim()) t += ` « ${note.trim()} »`;
  return t;
}

/** Match à saisir : celui d'une date donnée (sa saisie, quelle que soit l'équipe), sinon
 * le plus récent des 7 derniers jours sans saisie. null : rien à saisir. */
export function matchToLog(played, all, today, date) {
  const doneOn = (d) => all.find((f) => f.date === d && f.performance);
  if (date) return doneOn(date) || played.find((f) => f.date === date) || null;
  const from = new Date(`${today}T12:00:00Z`); from.setUTCDate(from.getUTCDate() - 7);
  const since = from.toISOString().slice(0, 10);
  return [...played].reverse().find((f) => f.date <= today && f.date >= since && !doneOn(f.date)) || null;
}
