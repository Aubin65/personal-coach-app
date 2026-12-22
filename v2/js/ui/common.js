// Petites briques d'interface partagées par les écrans.
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const kg = (v) => (v == null || v === "" ? "" : String(Math.round(Number(v) * 10) / 10).replace(".", ","));
export const mmss = (v) => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, "0")}`;

export const ICON = {
  today: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
  week: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  prog: '<svg viewBox="0 0 24 24"><path d="M4 19h16M6 16l4-5 3 3 5-7"/></svg>',
  coach: '<svg viewBox="0 0 24 24"><path d="M5 18l-1.5 3 4-1.5A8.5 8.5 0 1 0 5 18z"/></svg>',
  mic: '<svg viewBox="0 0 24 24"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
  stop: '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/></svg>',
  pain: '<svg viewBox="0 0 24 24"><path d="M12 4.5v15M4.5 12h15"/><circle cx="12" cy="12" r="8.5" stroke-opacity=".35"/></svg>',
  extra: '<svg viewBox="0 0 24 24"><path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11"/></svg>',
  match: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.6" transform="rotate(-38 12 12)"/><path d="M9.2 14.4l5.6-4.8M10.2 11.6l2 2.2M12 10l2 2.2"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  pulse: '<svg viewBox="0 0 24 24"><path d="M3 12.5h4l2.2-6 4 12 2.4-6H21"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke-linejoin="round"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8.5 6v12M15.5 6v12" stroke-width="4"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M9.5 3h5"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M12 19V5.5M6 11l6-6 6 6"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4.5 19.5l1-4L16 5l3 3L8.5 18.5z"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

export const RPE_WORDS = ["Très facile", "Facile", "Facile", "Modéré", "Un peu dur", "Dur", "Dur", "Très dur", "Quasi max", "Max"];

/** Échelle 1…n : data-set="clé|valeur". */
export function scale(state, key, n, labels, words) {
  return `<div class="scale${n === 5 ? " s5" : ""}">${Array.from({ length: n }, (_, i) => `<button class="${state[key] === i + 1 ? "on" : ""}" data-set="${key}|${i + 1}" aria-pressed="${state[key] === i + 1}">${i + 1}</button>`).join("")}</div>
  <div class="scale-l"><span>${labels[0]}</span><span>${labels[1]}</span></div>${words ? `<div class="scale-v">${state[key] ? words[state[key] - 1] : ""}</div>` : ""}`;
}
/** Puces : choix unique (data-set) ou multiple (data-tog). */
export function chips(state, key, opts, multi) {
  return `<div class="chips">${opts.map((o) => {
    const on = multi ? state[key].includes(o) : state[key] === o;
    return `<button class="${on ? "on" : ""}" data-${multi ? "tog" : "set"}="${key}|${esc(o)}" aria-pressed="${on}">${esc(o)}</button>`;
  }).join("")}</div>`;
}
export function stepper(state, key, step, unit, min, max) {
  return `<div class="stp"><button data-step="${key}|${-step}|${min}|${max}" aria-label="Moins">−</button><b class="num">${state[key]}<small>${unit}</small></b><button data-step="${key}|${step}|${min}|${max}" aria-label="Plus">+</button></div>`;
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

/** Une erreur dite simplement : panne de réseau, jeton expiré, ou le message d'origine. */
export function errorText(err) {
  if (err && err.status === 401) return "Ton jeton GitHub n'est plus valable.";
  if (err && err.status == null && (err instanceof TypeError || /^(Abort|Timeout)Error$/.test(err.name))) return "Pas de réseau. Réessaie dans un instant.";
  return (err && err.message) || "Erreur inconnue.";
}
export const flashError = (err, what = "Échec") => flash(`${what} : ${errorText(err)}`, { warn: true, ms: 4500 });

/** Remplace le contenu d'un panneau en gardant sa position de défilement. */
export function repaint(root, html, scroller) {
  const y = root.querySelector(scroller)?.scrollTop || 0;
  root.innerHTML = html;
  const el = root.querySelector(scroller);
  if (el && y) el.scrollTop = y;
}

/** Bouton retour en haut d'un écran : vers un autre écran (nav) ou un geste de l'écran (attr). */
export const backButton = (label, attr) => `<button class="back" ${attr}>${ICON.back}${label}</button>`;

let flashTimer = null;
/** Message court en bas de l'écran ; `undo` ajoute « Annuler ». */
export function flash(text, { warn = false, ms = 3200, undo = null } = {}) {
  document.querySelector(".flash")?.remove();
  const el = document.createElement("div");
  el.className = `flash${warn ? " warn" : ""}`;
  el.setAttribute("role", "status");
  el.innerHTML = `<span>${esc(text)}</span>${undo ? "<button>Annuler</button>" : ""}`;
  el.onclick = (ev) => { el.remove(); if (undo && ev.target.closest("button")) undo(); }; // toucher le message le ferme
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
