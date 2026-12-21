// Bloc (Forge de bloc de Sillage, maquette prototype/blocs.prototype.html) :
// une durée, UNE étape chiffrée, au plus 2 objectifs secondaires, des gênes à
// ménager, la forme de chaque semaine et un test de fin de bloc.
//
// Stockage : on garde le brouillon historique data/blocks/drafts/<label>.json
// (`sections`, lu par le suivi Python et le coach) et on y ajoute
// `sections.sillage`, la forme structurée. Les anciens blocs, sans `sillage`,
// sont relus depuis leur texte : l'étape est le premier objectif de charge.
import { addDays, daysBetween, dayLong, mondayOf } from "./dates.js";

export const FORMS = ["reprise", "montee", "allegee", "test"];
export const FORM_LABEL = { reprise: "Reprise", montee: "Montée", allegee: "Allégée", test: "Test" };
const FORM_LOWER = { reprise: "reprise", montee: "montée", allegee: "allégée", test: "test" };
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const LIFT = /^\s*([^:→]+?)\s*:\s*(\d+(?:[.,]\d+)?)\s*(?:kg)?\s*(?:→|->)\s*(\d+(?:[.,]\d+)?)\s*kg/i;

const num = (s) => Number(String(s).replace(",", "."));
export const kg = (v) => String(v).replace(".", ",");
const fullDate = (iso) => `${dayLong(iso)} ${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Forme par défaut : S1 reprise, montée, dernière semaine allégée. */
export function defaultForms(n) {
  if (n <= 1) return ["montee"];
  return Array.from({ length: n }, (_, i) => (i === 0 ? "reprise" : i === n - 1 ? "allegee" : "montee"));
}
function fitForms(forms, n) {
  const def = defaultForms(n);
  return def.map((d, i) => (FORMS.includes((forms || [])[i]) ? forms[i] : d));
}
const endOf = (start, weeks) => (start ? addDays(start, weeks * 7 - 1) : null);

export function etapeLine(e) {
  return e && e.exercise ? `${e.exercise} : ${kg(e.start)} → ${kg(e.target)} kg` : "";
}

/** Brouillon data/blocks/drafts/<label>.json → bloc. */
export function fromDraft(draft) {
  const s = (draft && draft.sections) || {};
  const weeks = Number(s.duree_semaines) || 4;
  const base = { label: draft.label, start: s.debut || null, end: endOf(s.debut, weeks), weeks, fin: s.fin_evenement || "" };
  const sil = s.sillage;
  if (sil) {
    return { ...base, etape: sil.etape || null, objectifs: sil.objectifs || [], genes: sil.genes || [],
      semaines: fitForms(sil.semaines, weeks), test: sil.test || "", retouches: sil.retouches || [] };
  }
  let etape = null;
  const objectifs = [];
  for (const line of String(s.objectif || "").split(/\n+/).map((l) => l.replace(/^[-•]\s*/, "").trim()).filter(Boolean)) {
    const m = !etape && line.match(LIFT);
    if (m) etape = { exercise: m[1].trim(), start: num(m[2]), target: num(m[3]) };
    else objectifs.push(line);
  }
  return { ...base, etape, objectifs, genes: s.contraintes && s.contraintes.trim() ? [s.contraintes.trim()] : [],
    semaines: defaultForms(weeks), test: (s.jalons || "").trim(), retouches: [] };
}

/** Proposition du coach (`proposal` de <label>.coach.json) → bloc. */
export function fromProposal(label, start, p) {
  const weeks = Number(p.weeks) || 4;
  return { label, start, end: endOf(start, weeks), weeks, fin: p.fin || "", etape: p.etape || null,
    objectifs: (p.objectifs || []).slice(0, 2), genes: p.genes || [], semaines: fitForms(p.semaines, weeks),
    test: p.test || "", retouches: [] };
}

/** Recalcule la fin et la forme des semaines après un changement de durée. */
export function withWeeks(b, weeks) {
  return { ...b, weeks, end: endOf(b.start, weeks), semaines: fitForms(b.semaines, weeks) };
}

function jalons(b) {
  const forms = b.semaines.map((f, i) => `S${i + 1} ${FORM_LOWER[f]}`).join(" · ");
  return b.test ? `${forms}. Test de fin de bloc : ${b.test}.` : `${forms}.`;
}

/** Bloc → `sections` du brouillon (texte lisible par le suivi + forme structurée). */
export function toSections(b) {
  return {
    objectif: [etapeLine(b.etape), ...b.objectifs].filter(Boolean).join("\n"),
    debut: b.start, duree_semaines: b.weeks, fin_evenement: b.fin || "",
    contraintes: b.genes.join("\n"), jalons: jalons(b),
    sillage: { etape: b.etape, objectifs: b.objectifs, genes: b.genes, semaines: b.semaines, test: b.test, retouches: b.retouches },
  };
}

/** data/blocks/<label>.md : les objectifs y sont au format du suivi (block_progress.py). */
export function blockMarkdown(b) {
  const out = [`# Bloc ${b.label}`, ""];
  if (b.fin) out.push(`**Fin visée** : ${b.fin}`, "");
  out.push(`${b.weeks} semaines à partir du ${fullDate(b.start)}.`, "", "## Objectifs principaux du bloc", "");
  const goals = [etapeLine(b.etape), ...b.objectifs].filter(Boolean);
  for (const g of goals.length ? goals : ["(à préciser)"]) out.push(`- ${g}`);
  if (b.genes.length) out.push("", "## Contraintes et gênes", "", ...b.genes.map((g) => `- ${g}`));
  out.push("", "## Forme des semaines", "", ...b.semaines.map((f, i) => `- S${i + 1} : ${FORM_LOWER[f]}`));
  if (b.test) out.push("", "## Jalons et tests", "", `Test de fin de bloc : ${b.test}`);
  if (b.retouches.length) out.push("", "## Retouches en cours de bloc", "", ...b.retouches.map((r) => `- ${r.at} : ${r.text}`));
  return out.join("\n") + "\n";
}

/** Semaine du bloc où tombe `date` : { n, of, form, label }, ou null hors du bloc. */
export function weekForm(b, date) {
  if (!b || !b.start || date < b.start || date > b.end) return null;
  const n = Math.floor(daysBetween(b.start, date) / 7) + 1;
  const form = b.semaines[n - 1] || "montee";
  return { n, of: b.weeks, form, label: FORM_LABEL[form] };
}

export const nextLabel = (label) => `B${Number(String(label).replace(/\D/g, "")) + 1}`;
export const nextStart = (b) => addDays(b.end, 1);

/** Ce qu'une retouche change, en clair (vide si rien). */
export function retoucheText(before, after) {
  const parts = [];
  if (before.weeks !== after.weeks) parts.push(`Durée : ${before.weeks} → ${after.weeks} semaines`);
  const e0 = before.etape || {}, e1 = after.etape || {};
  if (e0.exercise !== e1.exercise) parts.push(`Étape : ${etapeLine(before.etape) || "aucune"} → ${etapeLine(after.etape) || "aucune"}`);
  else if (e0.target !== e1.target || e0.start !== e1.start) parts.push(`Étape : ${kg(e0.target)} → ${kg(e1.target)} kg`);
  const diff = (a, b, what) => {
    for (const x of b) if (!a.includes(x)) parts.push(`+ ${what} : ${x}`);
    for (const x of a) if (!b.includes(x)) parts.push(`− ${what} : ${x}`);
  };
  diff(before.objectifs, after.objectifs, "objectif");
  diff(before.genes, after.genes, "gêne");
  after.semaines.forEach((f, i) => { if (before.semaines[i] && before.semaines[i] !== f) parts.push(`S${i + 1} : ${FORM_LOWER[before.semaines[i]]} → ${FORM_LOWER[f]}`); });
  if (before.test !== after.test) parts.push(`Test : ${after.test || "aucun"}`);
  return parts.join(" · ");
}

/** Un bloc compte une fois validé : son data/blocks/<label>.md existe, ou son brouillon est « valide ». */
const isValidated = (e) => e.hasMd || (e.draft && e.draft.status === "valide");

/**
 * entries : [{ label, hasMd, draft }] → { current, upcoming, past (du plus récent), nextLabel, nextStart, prepare }.
 * `prepare` : montrer « Préparer le bloc suivant » (dernière semaine du bloc, ou plus de bloc), sauf si le suivant est déjà validé.
 */
export function blockOverview(entries, today) {
  const blocks = entries.filter(isValidated).map((e) => fromDraft({ label: e.label, ...(e.draft || {}) })).filter((b) => b.start)
    .sort((a, b) => (a.start < b.start ? -1 : 1));
  const current = blocks.find((b) => b.start <= today && today <= b.end) || null;
  const upcoming = blocks.find((b) => b.start > today) || null;
  const past = blocks.filter((b) => b.end < today).reverse();
  const last = blocks.at(-1);
  const highest = entries.map((e) => Number(String(e.label).replace(/\D/g, "")) || 0).reduce((a, b) => Math.max(a, b), 0);
  const nextNo = Math.max(highest, last ? Number(last.label.replace(/\D/g, "")) : 0);
  const pendingDraft = entries.some((e) => !isValidated(e) && e.draft && Number(String(e.label).replace(/\D/g, "")) === nextNo);
  const label = pendingDraft ? `B${nextNo}` : `B${nextNo + 1}`;
  const monday = mondayOf(today);
  const start = last && nextStart(last) > monday ? nextStart(last) : monday;
  const lastWeek = current && weekForm(current, today).n === current.weeks;
  return { current, upcoming, past, nextLabel: label, nextStart: start, prepare: !upcoming && (!current || lastWeek) };
}

/** Réécriture d'un .md existant : on garde, à la fin, ses sections `##` que la nouvelle version n'a pas. */
export function mergeMarkdown(oldMd, newMd) {
  const sections = (md) => String(md || "").replace(/\r\n/g, "\n").split(/\n(?=## )/).slice(1);
  const title = (s) => s.split("\n")[0].trim();
  const have = new Set(sections(newMd).map(title));
  const kept = sections(oldMd).filter((s) => !have.has(title(s)) && !/^## Objectifs principaux/.test(title(s)));
  return [newMd.replace(/\n+$/, ""), ...kept.map((s) => s.replace(/\n+$/, ""))].join("\n\n") + "\n";
}

/** Meilleure charge de l'étape pendant le bloc (historique + suivi du résumé), ou null. */
export function etapeReached(b, summary) {
  if (!b || !b.etape) return null;
  const s = summary || {};
  const hist = ((s.exercise_history || {})[b.etape.exercise] || []).filter((e) => e.date >= b.start && e.date <= b.end);
  const loads = hist.flatMap((e) => String(e.load ?? "").split("-").map(num)).filter(Number.isFinite);
  const lift = (((s.block_progress || {})[b.label] || {}).objectives || []).find((o) => o.kind === "lift" && o.exercise === b.etape.exercise);
  if (lift && Number.isFinite(lift.current) && (hist.length || lift.current_date)) loads.push(lift.current);
  return loads.length ? Math.max(...loads) : null;
}
