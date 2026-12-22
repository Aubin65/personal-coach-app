// Forge (VERDICTS › Forge, retenue le 21/12) : demande au coach, lecture du
// squelette qu'il écrit (data/training/app-log/pending/<lundi>.json, format de
// prompts/forge-skeleton.md) et semaine à écrire une fois validée.
import { dayLong, ddmm } from "./dates.js";
import { sessionStage } from "./session-model.js";
import { placeSessions, bestSlotOnDay, slotAllowed } from "./placement.js";

const CELL = { l: "libre", p: "pris", club: "entraînement club" };

/** Message `[Forge]` posté dans la conversation du coach. */
const FORME_TXT = { reprise: "reprise (volume et charges modérés)", montee: "montée (on pousse l'étape)", allegee: "allégée (volume réduit, fraîcheur)", test: "test (placer le test de fin de bloc)" };

export function forgeRequest({ monday, week, envies = [], consigne = "", forme = null }) {
  const lines = week.map((d) => {
    const label = `${dayLong(d.date)} ${ddmm(d.date)}`;
    if (d.match) return `- ${label} : match (${d.match.opponent})`;
    return `- ${label} : midi ${CELL[d.m] || d.m}, soir ${CELL[d.s] || d.s}`;
  });
  const out = [
    `[Forge] Squelette IA pour la semaine du ${monday} : propose la meilleure structure (types de séance et exercices, jour par jour) en te basant sur l'historique d'entraînement, les objectifs de trajectoire et le bloc validé en cours — pas une copie de la semaine précédente.`,
    "",
    "Mes créneaux (une séance ne va que sur un créneau libre, midi ou soir) :",
    ...lines,
    "",
    "Chaque séance dure 50-60 min. Pas de primer de match sauf si je le demande.",
  ];
  if (forme) out.push(`Bloc ${forme.block}, semaine ${forme.n}/${forme.of} : ${FORME_TXT[forme.form] || forme.form}.`);
  if (envies.length) out.push(`Envies pour la semaine : ${envies.join(", ")}.`);
  if (consigne.trim()) out.push(`Consignes d'Aubin pour cette semaine : ${consigne.trim()}`);
  return out.join("\n");
}

const HEAVY = /\b(back|front|box)\s*squat|deadlift|soulev[ée] de terre|trap\s*bar|squat (arri[eè]re|avant)/i;
const CARDIO_WORDS = /conditionnement|souffle|cardio|endurance|intervalles?|sprint/i;

function kindOf(day) {
  const ex = day.exercises || [];
  if (ex.length && ex.every((e) => e.format === "cardio")) return "cardio";
  if (day.type === "autre" && CARDIO_WORDS.test(day.name || "")) return "cardio";
  return "gym";
}

/** Séances à placer (musculation et cardio), dans l'ordre du squelette. */
export function skeletonSessions(pending) {
  return (pending.days || [])
    .filter((d) => (d.type === "musculation" || d.type === "autre") && (d.exercises || []).length)
    .map((d, i) => {
      const kind = kindOf(d);
      return {
        id: `s${i + 1}`,
        name: d.name,
        kind,
        heavy: kind === "gym" && (d.exercises || []).some((e) => HEAVY.test(e.name)),
        from: d.date,
        slot: d.slot === "midi" ? "m" : d.slot === "soir" ? "s" : null,
        session: d,
      };
    });
}

const STOP = new Set(["travailler", "renforcer", "gérer", "objectif", "séances", "semaine", "ressenti", "match", "entraînement", "douleur", "chaîne"]);
const words = (t) => (t.toLowerCase().match(/[a-zàâçéèêëîïôûùüÿœ]{5,}/g) || []).filter((w) => !STOP.has(w));

/** Indices des objectifs du bloc qu'une séance sert. */
export function objectiveTags(se, objectives) {
  const names = (se.session.exercises || []).map((e) => e.name.toLowerCase());
  const tags = [];
  objectives.forEach((o, i) => {
    if (o.kind === "lift") {
      if (o.exercise && names.some((n) => n === o.exercise.toLowerCase())) tags.push(i);
      return;
    }
    if (se.kind === "cardio" && CARDIO_WORDS.test(o.text)) { tags.push(i); return; }
    const w = words(o.text);
    if (w.length && names.some((n) => w.some((x) => n.includes(x)))) tags.push(i);
  });
  return tags;
}

const SLOT_NAME = { m: "midi", s: "soir" };

/** Séances à écrire dans data/training/app-log, par date, une fois la semaine validée. */
export function weekToWrite(week, sessions, placement) {
  const out = {};
  for (const se of sessions) {
    const key = placement[se.id];
    if (!key) continue;
    const [d, s] = key.split("|");
    const day = week[Number(d)];
    const { secondary, ...rest } = se.session;
    const session = { ...rest, date: day.date, slot: SLOT_NAME[s] };
    const club = day.m === "club" || day.s === "club";
    if (club) session.secondary = { type: "rugby", name: "Entraînement club", notes: day.s === "club" ? "le soir" : "le midi" };
    out[day.date] = session;
  }
  for (const day of week) {
    if (out[day.date]) continue;
    if (day.match) out[day.date] = { date: day.date, type: "rugby", name: "Match", exercises: [], notes: `${day.match.opponent}` };
    else if (day.m === "club" || day.s === "club") out[day.date] = { date: day.date, type: "rugby", name: "Entraînement club", exercises: [] };
  }
  return out;
}

/**
 * Ce que la validation écrit, retire et laisse : une séance commencée ou faite n'est jamais touchée.
 * days : [{ date, session }] de la semaine telle qu'elle est aujourd'hui.
 */
export function validationPlan(write, days) {
  const out = { write: { ...write }, remove: [], kept: [] };
  for (const { date, session } of days) {
    if (!session) continue;
    if (sessionStage(session) !== "prevue") { if (out.write[date]) { delete out.write[date]; out.kept.push(date); } }
    else if (!out.write[date] && session.type !== "repos") out.remove.push(date);
  }
  return out;
}

/** Palette de la Forge : club, match (toute la journée), pris, libre. Même choix sur une case pleine = la vider. */
export function paintCell(week, d, s, tool) {
  const w = week.map((x) => ({ ...x }));
  const day = w[d];
  if (day.m === "match") {
    day.m = "l"; day.s = "l"; day.match = null;
    if (tool !== "match" && tool !== "l") day[s] = tool;
  } else if (tool === "match") {
    day.m = "match"; day.s = "match"; day.match = day.match || { opponent: "Match", added: true };
  } else day[s] = day[s] === tool ? "l" : tool;
  return w;
}

/** Placement de départ : le jour choisi par le coach quand il tient les règles, sinon les règles décident. */
export function initialPlacement(week, sessions, userPins = {}) {
  const pins = { ...userPins };
  const used = new Set(Object.values(pins));
  const monday = week[0].date;
  for (const se of sessions) {
    if (pins[se.id] || !se.from) continue;
    const d = Math.round((new Date(`${se.from}T12:00:00Z`) - new Date(`${monday}T12:00:00Z`)) / 86400000);
    if (d < 0 || d > 6) continue;
    if ([...used].some((k) => k.startsWith(`${d}|`))) continue;
    const own = se.slot && `${d}|${se.slot}`;
    const key = own && !used.has(own) && slotAllowed(week, se, d, se.slot) ? own : bestSlotOnDay(week, se, d, used);
    if (key) { pins[se.id] = key; used.add(key); }
  }
  return placeSessions(week, sessions, pins);
}
