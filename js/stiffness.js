// Raideurs du matin par zone (docs/adr/0125) : remplace le 0-10 global, qui
// convergeait vers 2-3 sans localiser la gêne. Un chip par zone, un tap fait
// tourner le niveau (aucun → légère → gênante → limitante → aucun) ; rien de
// coché = RAS. Une question de durée (part à l'échauffement / reste) apparaît
// dès qu'une zone est cochée.
//
// Stocké dans `mobility` du check-in : `stiff_zones` {zone: niveau} (objet
// vide = RAS explicite), `stiffness_duration` "part" | "reste" | null. L'ancien
// `stiffness` (0-10) reste lu pour l'historique mais n'est plus écrit.

import { escapeAttr } from "./markdown.js";

export const STIFF_ZONES = [
  { id: "bas_dos", label: "Bas du dos" },
  { id: "haut_dos", label: "Haut du dos / nuque" },
  { id: "hanches", label: "Hanches" },
  { id: "ischios", label: "Ischios" },
  { id: "epaules", label: "Épaules" },
  { id: "jambes", label: "Jambes (courbatures)" },
];

export const STIFF_LEVELS = [
  { id: "legere", label: "légère", hint: "je la sens, mais ça ne change rien" },
  { id: "genante", label: "gênante", hint: "je compense dans mes mouvements" },
  { id: "limitante", label: "limitante", hint: "je ne peux pas faire le geste normalement" },
];

export const STIFF_DURATIONS = [
  { id: "part", label: "Part à l'échauffement (< 10 min)" },
  { id: "reste", label: "Reste après les étirements" },
];

const ZONE_LABEL = Object.fromEntries(STIFF_ZONES.map((z) => [z.id, z.label]));
const LEVEL_LABEL = Object.fromEntries(STIFF_LEVELS.map((l) => [l.id, l.label]));
const DURATION_SHORT = { part: "part à l'échauffement", reste: "reste après étirements" };

/** Niveau suivant dans le cycle aucun → légère → gênante → limitante → aucun. */
export function nextLevel(current) {
  const i = STIFF_LEVELS.findIndex((l) => l.id === current);
  return i + 1 < STIFF_LEVELS.length ? STIFF_LEVELS[i + 1].id : "";
}

function chipHTML(zone, level) {
  const suffix = level ? ` · ${LEVEL_LABEL[level]}` : "";
  return `<button type="button" class="suggestion-chip stiff-chip${level ? ` active stiff-${level}` : ""}" data-stiff-zone="${zone.id}" data-level="${level || ""}" aria-pressed="${level ? "true" : "false"}">${zone.label}${suffix}</button>`;
}

export function stiffnessSectionHTML(mobility) {
  const zones = (mobility && mobility.stiff_zones) || {};
  const duration = mobility && mobility.stiffness_duration;
  const legacy = mobility && mobility.stiffness != null && !mobility.stiff_zones
    ? `<p class="muted small">Ancienne saisie : raideur ${escapeAttr(String(mobility.stiffness))}/10.</p>` : "";
  const hasAny = Object.keys(zones).length > 0;
  const durationChips = STIFF_DURATIONS
    .map((d) => `<button type="button" class="suggestion-chip${duration === d.id ? " active" : ""}" data-stiff-duration="${d.id}">${d.label}</button>`)
    .join("");
  return `
      <p class="small checkin-section-title" style="margin-top:14px">Où ça tire ce matin ?</p>
      <p class="muted small">Touche une zone pour son niveau (1 tap : légère, 2 : gênante, 3 : limitante). Rien de coché = RAS.</p>
      <div class="suggestion-chips stiff-zones">${STIFF_ZONES.map((z) => chipHTML(z, zones[z.id])).join("")}</div>
      <p class="muted small stiff-levels-hint">${STIFF_LEVELS.map((l) => `<strong>${l.label}</strong> : ${l.hint}`).join(" · ")}</p>
      <div class="stiff-duration"${hasAny ? "" : " hidden"}>
        <p class="small" style="margin-top:8px">Ça part comment ?</p>
        <div class="suggestion-chips">${durationChips}</div>
      </div>
      ${legacy}`;
}

export function wireStiffness(card) {
  const durationBox = card.querySelector(".stiff-duration");
  const sync = () => {
    const any = card.querySelector(".stiff-chip.active") != null;
    if (durationBox) durationBox.hidden = !any;
    if (!any) card.querySelectorAll("[data-stiff-duration]").forEach((c) => c.classList.remove("active"));
  };
  card.querySelectorAll(".stiff-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const level = nextLevel(chip.dataset.level);
      const zone = STIFF_ZONES.find((z) => z.id === chip.dataset.stiffZone);
      chip.dataset.level = level;
      chip.className = `suggestion-chip stiff-chip${level ? ` active stiff-${level}` : ""}`;
      chip.setAttribute("aria-pressed", level ? "true" : "false");
      chip.textContent = `${zone.label}${level ? ` · ${LEVEL_LABEL[level]}` : ""}`;
      sync();
    });
  });
  card.querySelectorAll("[data-stiff-duration]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const wasActive = chip.classList.contains("active");
      card.querySelectorAll("[data-stiff-duration]").forEach((c) => c.classList.remove("active"));
      if (!wasActive) chip.classList.add("active");
    });
  });
}

/** Lit le formulaire : `{stiff_zones, stiffness_duration}` (zones vide = RAS). */
export function readStiffness(card) {
  const stiff_zones = {};
  card.querySelectorAll(".stiff-chip").forEach((chip) => {
    if (chip.dataset.level) stiff_zones[chip.dataset.stiffZone] = chip.dataset.level;
  });
  const durationChip = card.querySelector("[data-stiff-duration].active");
  const hasZones = Object.keys(stiff_zones).length > 0;
  return { stiff_zones, stiffness_duration: hasZones && durationChip ? durationChip.dataset.stiffDuration : null };
}

/** Texte court pour les résumés : "bas du dos gênante, hanches légère (part à
 * l'échauffement)", "aucune raideur", ancien "raideur 4/10", ou "" si non saisi. */
export function stiffnessText(mobility) {
  if (!mobility) return "";
  const zones = mobility.stiff_zones;
  if (zones && typeof zones === "object") {
    const parts = Object.entries(zones).map(([z, l]) => `${(ZONE_LABEL[z] || z).toLowerCase()} ${LEVEL_LABEL[l] || l}`);
    if (!parts.length) return "aucune raideur";
    const dur = DURATION_SHORT[mobility.stiffness_duration];
    return `${parts.join(", ")}${dur ? ` (${dur})` : ""}`;
  }
  return mobility.stiffness != null ? `raideur ${mobility.stiffness}/10` : "";
}

/** Courbatures 1-5 (5 = aucune) pour le bien-être : lues sur la zone « jambes »
 * seulement — une raideur de dos n'est pas une courbature. */
export function courbaturesScore(zones) {
  return { legere: 4, genante: 3, limitante: 2 }[zones && zones.jambes] || 5;
}
