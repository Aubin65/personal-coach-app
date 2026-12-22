// Conversation avec le coach : les messages envoyés par l'app portent un marqueur
// entre crochets (lu par les prompts) ; l'écran l'affiche comme un contexte.
import { ddmm } from "./dates.js";

const DATED = [[/^Affiner Séance (\d{4}-\d{2}-\d{2})$/, (d) => `Séance du ${ddmm(d)}`],
  [/^Affiner Semaine (\d{4}-\d{2}-\d{2})$/, (d) => `Semaine du ${ddmm(d)}`],
  [/^Affiner Forge (\d{4}-\d{2}-\d{2})$/, (d) => `Forge, semaine du ${ddmm(d)}`],
  [/^Fin de séance (\d{4}-\d{2}-\d{2})$/, (d) => `Fin de séance du ${ddmm(d)}`],
  [/^Après-match (\d{4}-\d{2}-\d{2})$/, (d) => `Après le match du ${ddmm(d)}`]];

export function splitTag(text) {
  const m = String(text || "").match(/^\[([^\]]+)\]\s*/);
  if (!m) return { tag: null, body: String(text || "") };
  const raw = m[1];
  let tag = raw;
  for (const [re, f] of DATED) { const x = raw.match(re); if (x) { tag = f(x[1]); break; } }
  if (tag === raw && raw.startsWith("Progrès ")) tag = `Progrès · ${raw.slice(8)}`;
  return { tag, body: text.slice(m[0].length) };
}

export function waitingReply(conv) {
  const last = conv[conv.length - 1];
  return !!last && last.role === "user";
}
