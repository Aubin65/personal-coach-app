// Petites briques d'interface partagées par les écrans.
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const kg = (v) => (v == null || v === "" ? "" : String(Math.round(Number(v) * 10) / 10).replace(".", ","));
export const mmss = (v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, "0")}`;

export const ICON = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
  week: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  prog: '<svg viewBox="0 0 24 24"><path d="M4 19h16M6 16l4-5 3 3 5-7"/></svg>',
  coach: '<svg viewBox="0 0 24 24"><path d="M5 18l-1.5 3 4-1.5A8.5 8.5 0 1 0 5 18z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

export const RPE_WORDS = ["Très facile", "Facile", "Facile", "Modéré", "Un peu dur", "Dur", "Dur", "Très dur", "Quasi max", "Max"];

/** Échelle 1…n : data-set="clé|valeur". */
export function scale(state, key, n, labels, words) {
  return `<div class="scale${n === 5 ? " s5" : ""}">${Array.from({ length: n }, (_, i) => `<button class="${state[key] === i + 1 ? "on" : ""}" data-set="${key}|${i + 1}">${i + 1}</button>`).join("")}</div>
  <div class="scale-l"><span>${labels[0]}</span><span>${labels[1]}</span></div>${words ? `<div class="scale-v">${state[key] ? words[state[key] - 1] : ""}</div>` : ""}`;
}
/** Puces : choix unique (data-set) ou multiple (data-tog). */
export function chips(state, key, opts, multi) {
  return `<div class="chips">${opts.map((o) => {
    const on = multi ? state[key].includes(o) : state[key] === o;
    return `<button class="${on ? "on" : ""}" data-${multi ? "tog" : "set"}="${key}|${esc(o)}">${esc(o)}</button>`;
  }).join("")}</div>`;
}
export function stepper(state, key, step, unit, min, max) {
  return `<div class="stp"><button data-step="${key}|${-step}|${min}|${max}">−</button><b class="num">${state[key]}<small>${unit}</small></b><button data-step="${key}|${step}|${min}|${max}">+</button></div>`;
}
/** Gestion standard de data-set / data-tog / data-step sur un état. Vrai si l'événement est traité. */
export function handleForm(el, state) {
  if (el.dataset.set) {
    const [k, v] = el.dataset.set.split("|");
    const n = Number(v);
    state[k] = Number.isFinite(n) && v !== "" ? n : v;
    return true;
  }
  if (el.dataset.tog) {
    const [k, v] = el.dataset.tog.split("|");
    state[k] = state[k].includes(v) ? state[k].filter((x) => x !== v) : [...state[k], v];
    return true;
  }
  if (el.dataset.step) {
    const [k, d, min, max] = el.dataset.step.split("|").map((x, i) => (i ? Number(x) : x));
    state[k] = Math.max(min, Math.min(max, (state[k] || 0) + d));
    return true;
  }
  return false;
}

let flashTimer = null;
export function flash(text, { warn = false, ms = 3200 } = {}) {
  document.querySelector(".flash")?.remove();
  const el = document.createElement("div");
  el.className = `flash${warn ? " warn" : ""}`;
  el.textContent = text;
  document.getElementById("app").appendChild(el);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => el.remove(), ms);
}

/** Carte de proposition du coach (− / +), Appliquer / Non merci. */
export function proposalHTML(p, { id, state } = {}) {
  const diff = (p.diff || []).map(([k, t]) => `<div><span class="${k === "-" ? "m" : "p"}">${k === "-" ? "−" : "+"}</span><span>${esc(t)}</span></div>`).join("");
  return `<div class="prop${state ? " done" : ""}"><div class="h">Le coach propose</div><div class="t">${esc(p.title)}</div>
    <div class="diff">${diff}</div>${p.why ? `<div class="why">${esc(p.why)}</div>` : ""}
    ${state === "ok" ? `<div class="st">✓ Appliqué</div>` : state === "no" ? `<div class="st no">Refusé · le plan ne change pas</div>`
      : state === "busy" ? `<div class="st">…</div>` : `<div class="acts"><button data-pno="${id}">Non merci</button><button class="yes" data-pok="${id}">Appliquer</button></div>`}</div>`;
}
