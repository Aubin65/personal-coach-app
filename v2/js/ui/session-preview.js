// Aperçu d'une séance par blocs (circuit, superset, EMOM…), partagé par la Forge
// et la Semaine : l'en-tête dit le format, chaque exercice sa prescription et son pourquoi.
import { groupBlocks, formatLabel } from "../domain/session-model.js";
import { plannedText } from "../domain/proposal.js";
import { esc } from "./common.js";

export function sessionPreview(session, { why = true } = {}) {
  const ex = (session && session.exercises) || [];
  return `<div class="prev">${groupBlocks(ex).map((b) => {
    const head = formatLabel(ex[b.items[0]], b.items.length);
    const items = b.items.map((i) => {
      const e = ex[i], note = why ? e.why || e.notes : "";
      return `<div class="pe"><div class="pl"><b>${esc(e.name)}</b><span>${esc(plannedText(e))}</span></div>${note ? `<small>${esc(note)}</small>` : ""}</div>`;
    }).join("");
    return head ? `<div class="pb"><div class="ph">${esc(head)}</div>${items}</div>` : items;
  }).join("")}</div>`;
}

/** Le format marquant de la séance (« avec circuit », « avec supersets »), sinon son nombre d'exercices. */
export function sessionHint(session) {
  const ex = (session && session.exercises) || [];
  const blocks = groupBlocks(ex);
  const block = blocks.find((b) => b.kind === "circuit") || blocks.find((b) => b.kind === "superset");
  if (block) return block.kind === "circuit" ? `avec ${(formatLabel(ex[block.items[0]], 1) || "circuit").split(" · ")[0].toLowerCase()}` : "avec supersets";
  return `${ex.length} exercice${ex.length > 1 ? "s" : ""}`;
}
