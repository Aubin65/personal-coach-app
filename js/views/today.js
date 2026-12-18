import { setupCredo } from "../credo.js";
import { kindIconHTML } from "../session-icons.js";
import { showView, stale, state } from "../nav.js";
import { todayISO, addDaysISO, sessionHasExecuted, formatFrDate, localISOWithOffset } from "../date-utils.js";
import { loadClubConfig } from "../club-training.js";
import { matchToRate, feelScalesHTML, wireFeelScales, readFeel, feelSummaryText, dismissMatchFeel, MATCH_FEEL_SCALES } from "../match-feel.js";
import { saveMatchPerformance } from "./calendar.js";
import { findSessionForDate, clubSecondarySession } from "../training-index.js";
import { postUserMessage, dispatchStatusNote } from "./chat.js";
import { skeletonHTML, escapeAttr, escapeHtmlText } from "../markdown.js";
import { ghDispatchWorkflow, ghGetFile, ghPutJSON, ghListDir } from "../github-api.js";
import { checkinPath, healthPath } from "../data-paths.js";
import { openSheet } from "../sheet.js";
import { latestFileOnOrBefore } from "../training-index.js";
import { renderDigestSections } from "../plan-overview.js";
import { setupMicButton } from "../voice-input.js";
import { renderSystemStatus, latestDigestDate } from "../system-status.js";
import { openRpeSheet } from "../rpe-sheet.js";
import { chainSecondaryLoad, dismissOnServer } from "../second-session.js";
import { renderWeekTeamCard } from "../week-team.js";
import { renderWeeklyReviewCard } from "../weekly-review.js";
import { saveSession } from "../session/session-form.js";
import { blankSession, blankSecondarySession } from "../session/session-model.js";
import { registerQueuedOp, runQueued } from "../offline-queue.js";
import { READINESS_LEVEL_LABELS, WORKLOAD_ZONE_LABELS } from "./data.js";
import { formatHoursFr } from "./data-viz.js";
import { SESSION_TYPES } from "../session-types.js";
import { renderTodayDataCheck } from "../today-data-check.js";
import { stiffnessSectionHTML, wireStiffness, readStiffness, stiffnessText, courbaturesScore } from "../stiffness.js";

const ALERT_CATEGORY_LABELS = { blessure: "blessure / douleur", sommeil: "sommeil", poids: "poids", charge: "charge", prepa_physique: "préparation physique" };

// ============================================================================
// Check-in du matin (docs/adr/0065) — retour direct : "questionnaire de
// bien-être subjectif quotidien" + "suivi de compliance de la routine
// d'étirements du matin". Un seul composer, un seul Enregistrer pour les
// deux (mêmes 15 secondes du matin), écrit sur data/checkin/<date>.json
// sous deux clés séparées (`wellness`, `mobility`) — lues ensuite par
// coach.readiness (composante bien_etre) et coach.progression.
// mobility_streak_days côté Python, jamais recalculées ici autrement que
// pour l'affichage immédiat après sauvegarde (voir `wellnessScore`).
// ============================================================================

const ARRIVAL_STATE_OPTIONS = [
  { id: "energique", label: "Énergique", emoji: "⚡" },
  { id: "ok", label: "OK", emoji: "👍" },
  { id: "difficile", label: "Difficile", emoji: "😴" },
  { id: "vraiment_fatigué", label: "Vraiment fatigué", emoji: "🚫" },
];
const ARRIVAL_STATE_LABELS = Object.fromEntries(ARRIVAL_STATE_OPTIONS.map((o) => [o.id, o.label]));

const WELLNESS_DIMENSIONS = [
  { key: "energie", label: "Énergie", low: "Épuisé", high: "Plein d'énergie" },
  { key: "stress", label: "Stress", low: "Très stressé", high: "Détendu" },
  { key: "courbatures", label: "Courbatures", low: "Très courbaturé", high: "Aucune courbature" },
  { key: "motivation", label: "Motivation", low: "Aucune envie", high: "Très motivé" },
];

// Routine du matin (ADR-0126) : McGill Big 3 et/ou étirements, plusieurs choix
// possibles ; "Rien" est exclusif. Les anciennes entrées n'ont que `done`
// (fait/partiel/non), toujours lues.
const ROUTINE_OPTIONS = [
  { id: "mcgill", label: "McGill" },
  { id: "etirements", label: "Étirements" },
];
const MOBILITY_DONE_LABELS = { fait: "Fait", partiel: "Partiel", non: "Rien" };

function routineText(m) {
  if (!m) return "";
  if (Array.isArray(m.routine) && m.routine.length) {
    return m.routine.map((id) => (ROUTINE_OPTIONS.find((o) => o.id === id) || { label: id }).label).join(" + ");
  }
  return m.done ? (MOBILITY_DONE_LABELS[m.done] || m.done) : "";
}

/** "McGill (bas du dos gênante)" — routine et raideurs d'une entrée, ou "". */
function mobilityText(m) {
  const routine = routineText(m);
  const stiff = stiffnessText(m);
  if (!routine && !stiff) return "";
  return `${routine || "—"}${stiff ? ` (${stiff})` : ""}`;
}

// Bien-être dérivé (ADR-0126) : l'énergie vient de l'arrivée, les courbatures
// de la zone « jambes », stress et motivation valent 5 sauf signalement.
// Même forme `{energie, stress, courbatures, motivation}` qu'avant : la forme
// du jour (readiness) et les tendances n'ont pas changé.
const ARRIVAL_ENERGY = { energique: 5, ok: 4, difficile: 2, "vraiment_fatigué": 1 };
function deriveWellness(arrivalId, zones, stressHigh, lowMotivation) {
  return {
    energie: ARRIVAL_ENERGY[arrivalId] ?? 4,
    stress: stressHigh ? 2 : 5,
    courbatures: courbaturesScore(zones),
    motivation: lowMotivation ? 2 : 5,
    derived: true,
  };
}

/** Même formule que `coach.progression.wellness_history` côté Python
 * (1-5 chacune, polarité "5 = très bien" partagée par les 4 curseurs) —
 * dupliquée ici uniquement pour afficher un résumé immédiat après
 * sauvegarde, sans attendre le prochain export (voir plus bas). */
function wellnessScore(w) {
  const avg = (w.energie + w.stress + w.courbatures + w.motivation) / 4;
  return Math.round(((avg - 1) / 4) * 100);
}

function checkinSummaryHTML(wellness, mobility, arrivalState) {
  const parts = [];
  if (arrivalState) {
    const opt = ARRIVAL_STATE_OPTIONS.find((o) => o.id === arrivalState.state);
    parts.push(`Arrivée : ${opt ? opt.emoji : ""} ${arrivalState.label || ARRIVAL_STATE_LABELS[arrivalState.state] || arrivalState.state}${lateLabel(arrivalState)}`);
  }
  if (wellness) parts.push(`Bien-être : ${wellness.score}/100`);
  if (mobility) {
    const text = mobilityText(mobility);
    if (text) parts.push(`Routine : ${text}`);
  }
  return `
    <div class="checkin-summary">
      <p class="small">${parts.join(" · ") || "Check-in fait aujourd'hui."}</p>
      <div class="checkin-summary-actions">
        <button type="button" class="primary-button ghost small checkin-edit">Modifier</button>
        <button type="button" class="delete-link checkin-delete">Effacer</button>
      </div>
    </div>`;
}

/** Heure de saisie quand le check-in est fait l'après-midi ou le soir : il
 * décrit alors la journée, pas le réveil (le coach le lit ainsi). */
function lateLabel(arrival) {
  const m = arrival && arrival.logged_at ? /T(\d{2}):/.exec(arrival.logged_at) : null;
  return m && Number(m[1]) >= 14 ? ` (saisi à ${Number(m[1])} h)` : "";
}

function checkinFormHTML(wellness, mobility, arrivalState, hidden) {
  // Tuiles d'arrivée (docs/adr/0072) : un tap suffit et il est enregistré
  // aussitôt (ADR-0126) ; routine, zones qui tirent et note sont facultatives.
  const arrivalChips = ARRIVAL_STATE_OPTIONS
    .map((o) => `<button type="button" class="arrival-tile${arrivalState && arrivalState.state === o.id ? " active" : ""}" data-arrival-state="${o.id}"><span class="arrival-dot" aria-hidden="true"></span><span>${o.label}</span></button>`)
    .join("");
  const showMore = !!(arrivalState || wellness || mobility);
  const routine = mobility && Array.isArray(mobility.routine) ? mobility.routine : [];
  const routineChips = ROUTINE_OPTIONS
    .map((o) => `<button type="button" class="suggestion-chip${routine.includes(o.id) ? " active" : ""}" data-routine="${o.id}">${o.label}</button>`)
    .join("")
    + `<button type="button" class="suggestion-chip${mobility && mobility.done === "non" ? " active" : ""}" data-routine="rien">Rien</button>`;
  const flag = (key, label, on) => `<button type="button" class="suggestion-chip${on ? " active" : ""}" data-flag="${key}">${label}</button>`;
  return `
    <div class="checkin-form"${hidden ? " hidden" : ""}>
      <p class="checkin-question">Comment tu arrives ce matin ?</p>
      <div class="arrival-tiles">${arrivalChips}</div>
      <p class="muted small checkin-more-hint"${showMore ? " hidden" : ""}>Un tap suffit : c'est enregistré. Le reste est facultatif.</p>
      <div class="checkin-more"${showMore ? "" : " hidden"}>
      <p class="small checkin-section-title" style="margin-top:14px">Routine du matin</p>
      <div class="suggestion-chips checkin-routine">${routineChips}</div>
      ${stiffnessSectionHTML(mobility)}
      <p class="small checkin-section-title" style="margin-top:14px">Autre chose à signaler ?</p>
      <div class="suggestion-chips">${flag("stress", "Stress élevé", wellness && wellness.stress != null && wellness.stress <= 2)}${flag("motivation", "Peu motivé", wellness && wellness.motivation != null && wellness.motivation <= 2)}</div>
      <div class="compose-row" style="margin-top:10px">
        <textarea id="checkin-note" rows="2" placeholder="Note libre (optionnel)">${mobility && mobility.note ? escapeHtmlText(mobility.note) : ""}</textarea>
        <button type="button" class="mic-button" id="checkin-mic" title="Dicter" aria-label="Dicter"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
      </div>
      <p class="voice-hint" id="checkin-voice-hint" hidden></p>
      <p class="live-caption" id="checkin-live-caption" hidden></p>
      <button type="button" class="primary-button" id="checkin-save" style="margin-top:12px">Enregistrer les détails</button>
      <p class="muted small" id="checkin-status"></p>
      </div>
    </div>`;
}

const POOR_ARRIVALS = ["difficile", "vraiment_fatigué"];
const adaptRequestKey = (date) => `coach_checkin_adapt_requested_${date}`;

function checkinAdaptRequestText(arrivalState, wellness, session) {
  const opt = ARRIVAL_STATE_OPTIONS.find((o) => o.id === arrivalState.state);
  const label = opt ? opt.label.toLowerCase() : arrivalState.state;
  // Échelles 1-5 où 5 = très bien pour les quatre curseurs : "courbatures
  // 1/5" veut dire très courbaturé — à préciser pour ne pas être lu à l'envers.
  const dims = wellness ? ` (énergie ${wellness.energie}/5, courbatures ${wellness.courbatures}/5 où 1 = très courbaturé, motivation ${wellness.motivation}/5 ; 5 = au mieux)` : "";
  return `[Check-in] J'arrive « ${label} » ce matin${dims}. Adapte la séance d'aujourd'hui (« ${session.name || "séance"} ») en conséquence : allège-la, ou propose du repos si c'est plus sage.`;
}

/** Après un check-in "difficile"/"vraiment fatigué" et seulement s'il reste
 * une séance à faire aujourd'hui, propose d'un tap de demander au coach de
 * l'adapter — le digest de 8h30 passe souvent avant le check-in du
 * matin, donc il ne verrait jamais cet état (docs/adr/0068). La demande
 * suit le chemin habituel du chat (préfixe `[Check-in]` routé vers
 * prompts/session-adjustment.md) : une proposition à valider dans Semaine,
 * jamais une modification appliquée d'office. */
async function refreshAdaptOffer(card, token) {
  const slot = card.querySelector(".checkin-adapt-slot");
  if (!slot) return;
  const { today } = card._history;
  const arrival = today.arrival;
  if (!arrival || !POOR_ARRIVALS.includes(arrival.state)) { slot.innerHTML = ""; return; }

  let found = null;
  try { found = await findSessionForDate(today.date); } catch (_) { return; }
  if (stale(token)) return;
  const session = found && found.session;
  if (!session || session.type === "repos" || sessionHasExecuted(session)) { slot.innerHTML = ""; return; }

  let alreadyRequested = false;
  try { alreadyRequested = !!localStorage.getItem(adaptRequestKey(today.date)); } catch (_) {}
  if (alreadyRequested) {
    slot.innerHTML = `<p class="muted small">Demande d'adaptation envoyée au coach — la proposition arrive dans Semaine.</p>`;
    return;
  }

  slot.innerHTML = `
    <div class="checkin-adapt">
      <p class="small">Arrivée difficile ce matin : veux-tu que le coach adapte la séance du jour (« ${escapeHtmlText(session.name || "séance")} ») ?</p>
      <button type="button" class="primary-button small checkin-adapt-button">🧠 Adapter ma séance</button>
      <p class="muted small checkin-adapt-status"></p>
    </div>`;
  const btn = slot.querySelector(".checkin-adapt-button");
  const statusEl = slot.querySelector(".checkin-adapt-status");
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    statusEl.textContent = "Envoi…";
    try {
      const dispatch = await postUserMessage(checkinAdaptRequestText(arrival, today.wellness, session));
      try { localStorage.setItem(adaptRequestKey(today.date), "1"); } catch (_) {}
      statusEl.textContent = `Demande envoyée ✓ — proposition dans Semaine d'ici quelques minutes.${dispatchStatusNote(dispatch)}`;
    } catch (err) {
      statusEl.textContent = `Échec : ${err.message}`;
      btn.disabled = false;
    }
  });
}

const WEEKDAYS_SHORT = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** Fusionne par date les trois historiques exportés (`arrival_state_recent`,
 * `wellness_recent`, `mobility_recent`) — le résumé n'est régénéré qu'à
 * chaque digest, donc le check-in du jour (lu en direct, voir
 * `loadCheckin`) est toujours ajouté par-dessus. Plus récent d'abord. */
function mergeCheckinHistory(summary, today) {
  const byDate = new Map();
  const slot = (date) => {
    if (!byDate.has(date)) byDate.set(date, { date });
    return byDate.get(date);
  };
  ((summary.arrival_state_recent || {}).history || []).forEach((e) => { slot(e.date).arrival = { state: e.state }; });
  ((summary.wellness_recent || {}).history || []).forEach((e) => { slot(e.date).wellness = e; });
  ((summary.mobility_recent || {}).history || []).forEach((e) => { slot(e.date).mobility = e; });
  if (today.arrival || today.wellness || today.mobility) {
    const entry = slot(today.date);
    if (today.arrival) entry.arrival = today.arrival;
    if (today.wellness) entry.wellness = today.wellness;
    if (today.mobility) entry.mobility = today.mobility;
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

function checkinHistoryHTML(entries) {
  if (!entries.length) return "";
  const rows = entries
    .map((e) => {
      const d = new Date(`${e.date}T12:00:00`);
      const label = `${WEEKDAYS_SHORT[d.getDay()]} ${e.date.slice(8, 10)}/${e.date.slice(5, 7)}`;
      const parts = [];
      let sev = "";
      if (e.arrival) {
        const opt = ARRIVAL_STATE_OPTIONS.find((o) => o.id === e.arrival.state);
        const level = { energique: "ok", ok: "ok", difficile: "warn", "vraiment_fatigué": "alert" }[e.arrival.state];
        if (level) sev = `<span class="sev-dot sev-${level}" aria-hidden="true"></span>`;
        parts.push(`${opt ? `${opt.emoji} ${opt.label}` : escapeHtmlText(String(e.arrival.state))}`);
      }
      if (e.wellness) parts.push(`bien-être ${e.wellness.score}/100`);
      if (e.mobility) {
        const text = mobilityText(e.mobility);
        if (text) parts.push(`routine ${escapeHtmlText(text)}`);
      }
      return `<li>${sev}<strong>${label}</strong> — ${parts.join(" · ") || "—"}</li>`;
    })
    .join("");
  return `
    <details class="block-overview-details checkin-history">
      <summary>📅 Historique des check-ins (${entries.length})</summary>
      <ul class="checkin-history-list small">${rows}</ul>
    </details>`;
}

function recoveryPatternsHTML(patterns) {
  if (!patterns) return "";
  const lines = [];
  const sleep = patterns.sleep_correlation;
  if (sleep) {
    lines.push(`Nuits < 7h : arrivée moyenne ${sleep.short_sleep_avg_severity}/5 (${sleep.short_sleep_n} jours) contre ${sleep.good_sleep_avg_severity}/5 après ≥ 7h (${sleep.good_sleep_n} jours).`);
  }
  const contact = patterns.poor_recovery_after_contact;
  if (contact && contact.length) {
    lines.push(`Arrivée difficile le lendemain d'un match à contacts : ${contact.length} fois (${contact.map((c) => `${c.date.slice(8, 10)}/${c.date.slice(5, 7)}`).join(", ")}).`);
  }
  if (!lines.length) return "";
  return `<p class="muted small checkin-patterns">${lines.map(escapeHtmlText).join("<br>")}</p>`;
}

/** (Re)branche "✏️ Modifier" — appelé au rendu initial et après une
 * sauvegarde qui remplace le contenu du slot résumé (le nouveau bouton
 * n'a pas encore d'écouteur, même motif que calendar.js). */
registerQueuedOp("checkinDelete", async ({ date }) => {
  await ghPutJSON(checkinPath(date), { date }, `App : check-in du ${date} effacé`, (current) => {
    const base = current || { date };
    delete base.arrival_state;
    delete base.wellness;
    delete base.mobility;
    return base;
  });
});

function wireCheckinEditButton(card) {
  const deleteBtn = card.querySelector(".checkin-delete");
  if (deleteBtn) deleteBtn.addEventListener("click", async () => {
    if (!window.confirm("Effacer le check-in d'aujourd'hui (arrivée, bien-être, étirements) ?")) return;
    deleteBtn.disabled = true;
    try {
      await runQueued("checkinDelete", { date: todayISO() }, { key: `checkin:${todayISO()}`, label: "Effacer le check-in" });
      loadCheckin(state.renderToken).catch(() => {});
      loadReadiness(state.renderToken).catch(() => {});
    } catch (err) {
      deleteBtn.disabled = false;
      window.alert(`Échec : ${err.message}`);
    }
  });
  const editBtn = card.querySelector(".checkin-edit");
  if (!editBtn) return;
  editBtn.addEventListener("click", () => {
    card.querySelector(".checkin-summary").hidden = true;
    card.querySelector(".checkin-form").hidden = false;
  });
}

/** Écrit le check-in du jour dans data/checkin/<date>.json — opération
 * rejouable par la file hors-ligne (offline-queue.js). Renvoie si la synchro
 * Santé du jour était déjà passée (sommeil présent), qui conditionne le
 * lancement automatique du digest. */
registerQueuedOp("checkin", async ({ date, arrivalState, wellness, mobility }) => {
  // Lecture seule du fichier du Raccourci : l'app ne l'écrit jamais (ADR-0083).
  const healthFile = await ghGetFile(healthPath(date)).catch(() => null);
  let healthSynced = false;
  if (healthFile) { try { healthSynced = !!JSON.parse(healthFile.content).sleep_stages; } catch (_) { /* fichier illisible */ } }
  await ghPutJSON(checkinPath(date), { date }, `App : check-in du matin du ${date}`, (current) => {
    const base = current || { date };
    base.arrival_state = arrivalState;
    base.wellness = wellness;
    if (mobility) base.mobility = mobility;
    return base;
  });
  return { healthSynced };
});

function wireCheckinForm(card) {
  const micBtn = card.querySelector("#checkin-mic");
  if (micBtn) {
    setupMicButton(micBtn, card.querySelector("#checkin-voice-hint"), card.querySelector("#checkin-note"), card.querySelector("#checkin-live-caption"));
  }

  card.querySelectorAll("[data-arrival-state]").forEach((chip) => {
    chip.addEventListener("click", () => {
      card.querySelectorAll("[data-arrival-state]").forEach((c) => c.classList.toggle("active", c === chip));
      const more = card.querySelector(".checkin-more");
      if (more && more.hidden) {
        more.hidden = false;
        const hint = card.querySelector(".checkin-more-hint");
        if (hint) hint.hidden = true;
      }
      persistCheckin(card, { collapse: false });
    });
  });

  wireStiffness(card);

  card.querySelectorAll("[data-routine]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const rien = chip.dataset.routine === "rien";
      const wasActive = chip.classList.contains("active");
      // "Rien" exclut McGill/Étirements et réciproquement.
      card.querySelectorAll("[data-routine]").forEach((c) => {
        if (rien || c.dataset.routine === "rien") c.classList.remove("active");
      });
      chip.classList.toggle("active", !wasActive);
    });
  });

  card.querySelectorAll("[data-flag]").forEach((chip) => {
    chip.addEventListener("click", () => chip.classList.toggle("active"));
  });

  wireCheckinEditButton(card);

  card.querySelector("#checkin-save").addEventListener("click", () => persistCheckin(card, { collapse: true }));
}

/** Lit le formulaire. `null` tant qu'aucune arrivée n'est choisie. Le bloc
 * `mobility` n'existe que si quelque chose a été saisi (routine, zones, note) :
 * un simple tap d'arrivée n'écrit ni n'efface la routine. */
function collectCheckin(card) {
  const arrivalChip = card.querySelector("[data-arrival-state].active");
  if (!arrivalChip) return null;
  const id = arrivalChip.dataset.arrivalState;
  const arrivalState = { state: id, label: ARRIVAL_STATE_LABELS[id] || null, logged_at: localISOWithOffset() };
  const stiff = readStiffness(card);
  const routine = [...card.querySelectorAll("[data-routine].active")].map((c) => c.dataset.routine);
  const rien = routine.includes("rien");
  const picked = routine.filter((r) => r !== "rien");
  const note = card.querySelector("#checkin-note").value.trim() || null;
  const flagOn = (k) => card.querySelector(`[data-flag="${k}"].active`) != null;
  const wellness = deriveWellness(id, stiff.stiff_zones, flagOn("stress"), flagOn("motivation"));
  const touched = picked.length || rien || Object.keys(stiff.stiff_zones).length || note;
  const mobility = touched
    ? { done: picked.length ? "fait" : rien ? "non" : null, routine: picked, stiffness: null, ...stiff, note }
    : null;
  return { arrivalState, wellness, mobility };
}

/** Écrit le check-in. Appelé à chaque tap d'arrivée (enregistrement immédiat,
 * formulaire laissé ouvert) et par « Enregistrer les détails » (replie le
 * formulaire sur le résumé). */
async function persistCheckin(card, { collapse }) {
  const statusEl = card.querySelector("#checkin-status");
  const btn = card.querySelector("#checkin-save");
  const data = collectCheckin(card);
  if (!data) { statusEl.textContent = "Indique comment tu arrives ce matin."; return; }
  const { arrivalState, wellness, mobility } = data;
  const date = todayISO();
  btn.disabled = true;
  statusEl.textContent = "Enregistrement…";
  try {
    const outcome = await runQueued("checkin", { date, arrivalState, wellness, mobility }, { key: `checkin:${date}`, label: "Check-in du matin" });
    const healthSynced = !!(outcome.result && outcome.result.healthSynced);
    // Patch local plutôt qu'un re-fetch de data/app/summary.json (pas encore
    // régénéré à ce stade) — même motif que le composer de performance match.
    const wellnessWithScore = { ...wellness, score: wellnessScore(wellness) };
    const historyCard = card.querySelector(".checkin-card");
    const mobilityNow = mobility || (historyCard && historyCard._history.today.mobility) || null;
    const summarySlot = card.querySelector(".checkin-summary-slot");
    statusEl.textContent = outcome.queued ? "Gardé sur le téléphone — envoi dès que le réseau revient." : "✓ Enregistré";
    const pill = card.querySelector(".card-head .pill");
    if (pill) { pill.className = "pill pill-ok"; pill.textContent = "Fait"; }
    if (collapse) {
      summarySlot.innerHTML = checkinSummaryHTML(wellnessWithScore, mobilityNow, arrivalState);
      card.querySelector(".checkin-form").hidden = true;
      wireCheckinEditButton(card);
      statusEl.textContent = "";
      if (outcome.queued) summarySlot.insertAdjacentHTML("beforeend", `<p class="muted small">Gardé sur le téléphone — envoi dès que le réseau revient.</p>`);
    }
    maybeLaunchDigestAfterCheckin(date, healthSynced, collapse ? summarySlot : statusEl.parentNode);
    if (historyCard && historyCard._history) {
      historyCard._history.today = { date, arrival: arrivalState, wellness: wellnessWithScore, mobility: mobilityNow };
      refreshCheckinHistory(historyCard);
      refreshAdaptOffer(historyCard, state.renderToken).catch(() => {});
    }
  } catch (err) {
    statusEl.textContent = `Échec : ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

/** Lance le digest du jour dès que le check-in est enregistré, plutôt que
 * d'attendre l'horloge de GitHub (déclenchements `schedule` parfois en
 * retard de plusieurs heures — docs/adr/0069) : le digest verra aussi
 * l'état d'arrivée du jour, qu'il manquait quand il partait avant le
 * check-in. Seulement si la synchro Santé du jour est déjà passée (sinon le
 * digest partirait sans le sommeil de la nuit — le cron s'en charge alors
 * comme avant), si aucun digest n'existe encore pour aujourd'hui, et une
 * seule fois par jour et par appareil. Silencieux en cas d'échec : l'état du
 * système affiche déjà le refus de déclenchement. */
async function maybeLaunchDigestAfterCheckin(date, healthSynced, noteSlot) {
  if (!healthSynced) return;
  const flagKey = `coach_digest_autolaunch_${date}`;
  try { if (localStorage.getItem(flagKey)) return; } catch (_) {}
  try {
    const latest = await latestDigestDate(date);
    if (latest === date) return;
    await ghDispatchWorkflow("daily-digest.yml");
    try { localStorage.setItem(flagKey, "1"); } catch (_) {}
    noteSlot.insertAdjacentHTML("beforeend", `<p class="muted small">Digest du jour lancé automatiquement — il tiendra compte de ton check-in (⟳ dans quelques minutes).</p>`);
  } catch (_) {
    // pas de message ici : "État du système" rend compte d'un refus
  }
}

/** Lit le check-in du jour directement dans `data/checkin/<date>.json`, la
 * source de vérité écrite par "Enregistrer" — pas dans `data/app/summary.json`,
 * qui n'est régénéré qu'à chaque digest : un check-in tout juste enregistré
 * y restait invisible, le composer se rouvrait vierge et on pouvait
 * enregistrer le matin une deuxième fois. Le résumé ne sert plus que pour
 * l'historique des jours précédents. */
async function loadCheckin(token) {
  const box = document.getElementById("checkin-content");
  const date = todayISO();
  const [summaryFile, liveFile] = await Promise.all([ghGetFile("data/app/summary.json"), ghGetFile(checkinPath(date))]);
  if (stale(token)) return;
  const summary = summaryFile ? JSON.parse(summaryFile.content) : {};
  let live = {};
  if (liveFile) { try { live = JSON.parse(liveFile.content) || {}; } catch (_) { live = {}; } }

  const arrivalStateToday = live.arrival_state && live.arrival_state.state ? live.arrival_state : null;
  const wellnessRaw = live.wellness;
  const wellnessToday = wellnessRaw && WELLNESS_DIMENSIONS.every((d) => wellnessRaw[d.key] != null)
    ? { ...wellnessRaw, score: wellnessScore(wellnessRaw) }
    : null;
  const mobilityToday = live.mobility && (live.mobility.done || live.mobility.stiff_zones || live.mobility.note) ? live.mobility : null;
  const alreadyLogged = !!(arrivalStateToday || wellnessToday || mobilityToday);

  const slots = `
      <div class="checkin-summary-slot">${alreadyLogged ? checkinSummaryHTML(wellnessToday, mobilityToday, arrivalStateToday) : ""}</div>
      ${checkinFormHTML(wellnessToday, mobilityToday, arrivalStateToday, alreadyLogged)}
      <div class="checkin-history-slot"></div>
      ${recoveryPatternsHTML((summary.arrival_state_recent || {}).patterns)}`;
  if (alreadyLogged) {
    // Fait : une seule ligne ; modifier / effacer / historique dans le détail.
    const brief = [
      arrivalStateToday ? (arrivalStateToday.label || ARRIVAL_STATE_LABELS[arrivalStateToday.state] || arrivalStateToday.state) : null,
      wellnessToday ? `${wellnessToday.score}/100` : null,
    ].filter(Boolean).join(" · ");
    box.innerHTML = `
      <section class="card checkin-card checkin-done">
        <div class="checkin-adapt-slot"></div>
        <details class="checkin-details">
          <summary>
            <span class="checkin-done-title"><strong>Check-in du matin</strong>${brief ? `<small>${escapeHtmlText(brief)}</small>` : ""}</span>
            <span class="pill pill-ok">Fait</span>
            <svg class="data-check-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          </summary>
          ${slots}
        </details>
      </section>`;
  } else {
    box.innerHTML = `
      <section class="card checkin-card">
        <div class="card-head"><h2>Check-in du matin</h2><span class="pill pill-warn">À faire</span></div>
        <div class="checkin-adapt-slot"></div>
        ${slots}
      </section>`;
    // À faire : juste sous l'indice de forme, avant la séance (ADR-0089).
    const readiness = document.getElementById("today-readiness");
    if (readiness && readiness.parentNode) readiness.insertAdjacentElement("afterend", box);
  }
  const card = box.querySelector(".checkin-card");
  card._history = { summary, today: { date, arrival: arrivalStateToday, wellness: wellnessToday, mobility: mobilityToday } };
  refreshCheckinHistory(card);
  wireCheckinForm(box);
  refreshAdaptOffer(card, token).catch(() => {});
}

function refreshCheckinHistory(card) {
  const { summary, today } = card._history;
  card.querySelector(".checkin-history-slot").innerHTML = checkinHistoryHTML(mergeCheckinHistory(summary, today));
}

// ============================================================================
// Charge à saisir (docs/adr/0070) — une séance d'hier ou d'aujourd'hui sans
// RPE ni durée ne compte pas dans la charge aiguë:chronique. Un rugby ou une
// autre activité se faisait surtout oublier : rien ne la signalait. Carte
// à deux touches (RPE + durée), repoussable par date ("Ignorer").
// ============================================================================

const QUICK_LOAD_TYPES = ["musculation", "rugby", "autre"];
const quickLoadDismissKey = (date) => `coach_quickload_dismissed_${date}`;

function hasLoggedExerciseValues(session) {
  return (session.exercises || []).some((ex) => {
    const executed = ex.executed || {};
    return !!(executed.sets || executed.reps || executed.load);
  });
}

/** Séances de [aujourd'hui, hier] pour lesquelles une saisie de charge a du
 * sens : pas de repos, ni RPE ni durée déjà là, pas ignorée. Une
 * musculation sans aucun chiffre saisi est probablement non faite (ou en
 * cours de log dans la vue séance) : pas de relance. */
export async function pendingLoadSessions() {
  const today = todayISO();
  const found = [];
  for (const date of [today, addDaysISO(today, -1)]) {
    const day = await findSessionForDate(date);
    const session = day && day.session;
    if (!session) continue;
    let dismissed = false;
    try { dismissed = !!localStorage.getItem(quickLoadDismissKey(date)); } catch (_) {}
    const primaryPending = !dismissed
      && QUICK_LOAD_TYPES.includes(session.type || "musculation")
      && session.session_rpe == null && session.session_duration_min == null
      && !((session.type || "musculation") === "musculation" && !hasLoggedExerciseValues(session));
    if (primaryPending) found.push({ date, session, weekLabel: day.weekLabel, clubExpected: !!day.clubSecondaryExpected });
    // 2e séance du jour (docs/adr/0113) : déjà créée sans charge, ou club
    // attendu un jour déjà occupé — hier toujours, aujourd'hui à partir de 19 h
    // (le club est le soir).
    let dismissed2 = false;
    try { dismissed2 = !!localStorage.getItem(quickLoadDismissKey(date) + "_2"); } catch (_) {}
    if (dismissed2) continue;
    const sec = session.secondary;
    if (sec && (sec.session_rpe == null || sec.session_duration_min == null)) {
      found.push({ date, session, weekLabel: day.weekLabel, secondary: true, title: sec.name || "2e séance" });
    } else if (!sec && day.clubSecondaryExpected && (date !== today || new Date().getHours() >= 19)) {
      const club = await clubSecondarySession(date);
      found.push({ date, session, weekLabel: day.weekLabel, secondary: true, title: club.name });
    }
  }
  return found;
}

// ============================================================================
// « À faire » (docs/adr/0076, maquette C) — une seule carte pour tout ce qui
// attend une action : alertes actives, séances sans RPE/durée, propositions du
// coach en attente (planning, ajustement de séance, squelette Forge). Avant,
// trois cartes séparées (alertes repliées, « Charge à saisir », et rien du
// tout pour les propositions, visibles seulement dans Semaine). Chaque ligne
// ouvre l'action ; le détail d'une alerte s'ouvre dans une feuille.
// ============================================================================

const TODO_ICONS = {
  alert: '<svg viewBox="0 0 24 24"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M4 12h12M12 6l6 6-6 6"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

function frShortDate(iso) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Ouvre la saisie RPE + durée d'une séance et l'enregistre. Exportée pour le
 * bouton + (add-sheet.js). Renvoie le résultat ou `null` si fermée. */
export async function promptSessionLoad(item) {
  const label = item.date === todayISO() ? "aujourd'hui" : item.date === addDaysISO(todayISO(), -1) ? "hier" : frShortDate(item.date);
  if (item.secondary) return promptSecondaryLoad(item, label);
  const result = await openRpeSheet({ title: `${item.session.name || "Séance"} — ${label}` });
  if (!result) return null;
  const updated = { ...item.session, session_rpe: result.rpe, session_duration_min: result.duration };
  const outcome = await saveSession(item.weekLabel || "app", item.date, updated);
  // Jour à deux séances (docs/adr/0117) : on enchaîne sur la 2e si elle est passée.
  let both = false;
  try {
    both = !!(await chainSecondaryLoad({ date: item.date, session: updated, clubExpected: !!item.clubExpected, save: (s) => saveSession(item.weekLabel || "app", item.date, s) }));
  } catch (_) { /* la 2e reste proposée dans « À faire » */ }
  return { ...result, queued: !!(outcome && outcome.queued), both };
}

/** RPE + durée d'une 2e séance (club du soir…) : écrite dans
 * `session.secondary` de la séance du jour ; la charge des deux séances est
 * additionnée par saveSession (`session_loads`, ADR-0050). docs/adr/0113. */
async function promptSecondaryLoad(item, label) {
  const base = item.session.secondary || (item.secondaryBase) || (await clubSecondarySession(item.date));
  const result = await openRpeSheet({ title: `${base.name || "2e séance"} — ${label}` });
  if (!result) return null;
  const updated = { ...item.session, secondary: { ...base, session_rpe: result.rpe, session_duration_min: result.duration } };
  const outcome = await saveSession(item.weekLabel || "app", item.date, updated);
  return { ...result, queued: !!(outcome && outcome.queued) };
}

/** Séances d'aujourd'hui / hier sans charge, sinon la séance du jour (pour le
 * bouton + : une saisie express doit toujours avoir une cible). */
export async function loadTargetsForQuickLoad() {
  const pending = await pendingLoadSessions();
  if (pending.length) return pending;
  const date = todayISO();
  const day = await findSessionForDate(date);
  const session = day && day.session;
  if (session && (session.type || "musculation") !== "repos") {
    const items = [{ date, session, weekLabel: day.weekLabel, clubExpected: !!day.clubSecondaryExpected }];
    // Jour à deux séances : la 2e est aussi proposée (docs/adr/0117).
    if (session.secondary || day.clubSecondaryExpected) items.push({ date, session, weekLabel: day.weekLabel, secondary: true, title: session.secondary ? session.secondary.name || "2e séance" : (await clubSecondarySession(date)).name });
    return items;
  }
  return [];
}

async function pendingProposals() {
  const [plans, sessions] = await Promise.all([
    ghListDir("data/plans/pending").catch(() => []),
    ghListDir("data/training/app-log/pending").catch(() => []),
  ]);
  const out = [];
  plans.filter((e) => e.type === "file" && e.name.endsWith(".md")).forEach((e) => {
    out.push({ kind: "plan", title: "Le coach propose un nouveau planning", detail: `Semaine du ${frShortDate(e.name.slice(0, 10))} · à valider dans Plan`, go: () => showView("week") });
  });
  sessions.filter((e) => e.type === "file" && e.name.endsWith(".json")).forEach((e) => {
    const m = e.name.match(/(\d{4}-\d{2}-\d{2})/);
    const date = m ? m[1] : null;
    if (e.name.startsWith("adjust-")) {
      out.push({ kind: "adjust", title: `Le coach propose d'ajuster la séance${date ? ` du ${frShortDate(date)}` : ""}`, detail: "À valider dans Plan", go: () => showView("week") });
    } else {
      out.push({ kind: "skeleton", title: "Le coach a préparé une semaine", detail: "À valider dans Plan", go: () => showView("week") });
    }
  });
  return out;
}

function openAlertSheet(alert, onResolved) {
  const manual = alert.resolution === "manual_or_note";
  const { el, close } = openSheet(`
    <p class="alert-sheet-kicker">Alerte · ${escapeHtmlText(ALERT_CATEGORY_LABELS[alert.category] || "Alerte")}</p>
    <h2>${escapeHtmlText(alert.title || (ALERT_CATEGORY_LABELS[alert.category] ? ALERT_CATEGORY_LABELS[alert.category][0].toUpperCase() + ALERT_CATEGORY_LABELS[alert.category].slice(1) : "Alerte"))}</h2>
    <p class="alert-sheet-message">${escapeHtmlText(alert.message || "")}</p>
    ${Array.isArray(alert.advice) && alert.advice.length ? `<p class="alert-sheet-sub">Ce que conseille le coach</p><ol class="alert-sheet-advice">${alert.advice.map((a) => `<li>${escapeHtmlText(a)}</li>`).join("")}</ol>` : ""}
    <div class="alert-sheet-actions">
      ${manual ? '<button type="button" class="primary-button ghost alert-sheet-resolve">Marquer résolu</button>' : ""}
      <button type="button" class="primary-button alert-sheet-plan">Voir le plan</button>
    </div>
    <p class="muted small alert-sheet-status">${manual ? "" : "L'alerte se lève toute seule quand la situation revient à la normale."}</p>
  `);
  el.querySelector(".alert-sheet-plan").addEventListener("click", () => { close(); showView("week"); });
  const resolveBtn = el.querySelector(".alert-sheet-resolve");
  if (resolveBtn) {
    resolveBtn.addEventListener("click", async () => {
      const statusEl = el.querySelector(".alert-sheet-status");
      resolveBtn.disabled = true;
      statusEl.textContent = "Mise à jour…";
      try {
        await ghPutJSON("data/alerts/active.json", [], "Alerte levée depuis l'app", (current) => {
          const list = Array.isArray(current) ? current : [];
          return list.filter((entry) => entry.id !== alert.id);
        });
        close();
        onResolved();
      } catch (err) {
        statusEl.textContent = `Échec : ${err.message}`;
        resolveBtn.disabled = false;
      }
    });
  }
}

async function loadTodo(token) {
  const box = document.getElementById("today-todo");
  if (!box) return;
  const [alertsFile, loads, proposals] = await Promise.all([
    ghGetFile("data/alerts/active.json").catch(() => null),
    pendingLoadSessions().catch(() => []),
    pendingProposals().catch(() => []),
  ]);
  if (stale(token)) return;
  let alerts = [];
  if (alertsFile) { try { alerts = JSON.parse(alertsFile.content); } catch (_) { alerts = []; } }
  if (!Array.isArray(alerts)) alerts = [];

  const rows = [];
  alerts.forEach((a, i) => rows.push(`
    <li class="todo-row"><button type="button" class="todo-main" data-todo="alert" data-i="${i}">
      <span class="todo-ico red">${TODO_ICONS.alert}</span>
      <span class="todo-text"><strong class="todo-alert-title">Alerte : ${escapeHtmlText(ALERT_CATEGORY_LABELS[a.category] || "à lire")}</strong><small>${escapeHtmlText((a.message || "").slice(0, 90))}${(a.message || "").length > 90 ? "…" : ""}</small></span>
      <span class="todo-chevron">${TODO_ICONS.chevron}</span>
    </button></li>`));
  loads.forEach((item, i) => rows.push(`
    <li class="todo-row" data-load-date="${item.date}"><button type="button" class="todo-main" data-todo="load" data-i="${i}">
      <span class="todo-ico gold">${TODO_ICONS.clock}</span>
      <span class="todo-text"><strong>RPE et durée : ${escapeHtmlText(item.title || item.session.name || "séance")}</strong><small class="todo-load-status">${item.date === todayISO() ? "Aujourd'hui" : "Hier"} · sinon la séance ne compte pas dans ta charge</small></span>
      <span class="todo-chevron">${TODO_ICONS.chevron}</span>
    </button><button type="button" class="todo-dismiss" data-todo="dismiss" data-i="${i}" aria-label="Ignorer cette saisie">${TODO_ICONS.close}</button></li>`));
  proposals.forEach((p, i) => rows.push(`
    <li class="todo-row"><button type="button" class="todo-main" data-todo="proposal" data-i="${i}">
      <span class="todo-ico green">${TODO_ICONS.arrow}</span>
      <span class="todo-text"><strong>${escapeHtmlText(p.title)}</strong><small>${escapeHtmlText(p.detail)}</small></span>
      <span class="todo-chevron">${TODO_ICONS.chevron}</span>
    </button></li>`));

  if (!rows.length) { box.innerHTML = ""; return; }
  box.innerHTML = `
    <section class="card todo-card">
      <h2>À faire <span class="todo-count">· ${rows.length}</span></h2>
      <ul class="todo-list">${rows.join("")}</ul>
    </section>`;

  box.querySelectorAll("[data-todo]").forEach((btn) => {
    const i = +btn.dataset.i;
    btn.addEventListener("click", async () => {
      const kind = btn.dataset.todo;
      if (kind === "alert") openAlertSheet(alerts[i], () => loadTodo(state.renderToken).catch(() => {}));
      else if (kind === "proposal") proposals[i].go();
      else if (kind === "dismiss") {
        try { localStorage.setItem(quickLoadDismissKey(loads[i].date) + (loads[i].secondary ? "_2" : ""), "1"); } catch (_) {}
        dismissOnServer(loads[i].date, loads[i].secondary ? "second" : "main").catch(() => {});
        loadTodo(state.renderToken).catch(() => {});
      } else if (kind === "load") {
        const status = btn.querySelector(".todo-load-status");
        try {
          const r = await promptSessionLoad(loads[i]);
          if (!r) return;
          status.textContent = `RPE ${r.rpe} · ${r.duration} min ${r.queued ? "gardés sur le téléphone" : "enregistrés"}${r.both ? " · 2e séance notée aussi" : ""}`;
          setTimeout(() => loadTodo(state.renderToken).catch(() => {}), 1200);
        } catch (err) {
          status.textContent = `Échec : ${err.message}`;
        }
      }
    });
  });
}

// ============================================================================
// Carte « forme » (docs/adr/0072) — la réponse à « est-ce que je peux y
// aller aujourd'hui ? » en tête d'écran : score de forme (coach.readiness,
// précalculé dans summary.json), son niveau, et les deux repères qui le
// font bouger le plus souvent (sommeil 7 j, zone de charge). Le détail des
// composantes reste dans Progrès, ouvert d'un tap sur la carte.
// ============================================================================

const READINESS_RING = { pret: "#7BE0A0", bonne_forme: "#7BE0A0", vigilance: "#E8B857", repos_recommande: "#FF8A80" };

async function loadReadiness(token) {
  const box = document.getElementById("today-readiness");
  if (!box) return;
  const file = await ghGetFile("data/app/summary.json");
  if (stale(token)) return;
  let summary = {};
  try { summary = file ? JSON.parse(file.content) : {}; } catch (_) { summary = {}; }
  const r = summary.readiness;
  if (!r || r.score == null) { box.innerHTML = ""; return; }
  const facts = [];
  const sleep = summary.sleep_recent;
  if (sleep && sleep.avg_7d != null) facts.push(`Sommeil ${formatHoursFr(sleep.avg_7d)} (7 j)`);
  const w = summary.workload;
  if (w && w.zone) facts.push(`Charge : ${(WORKLOAD_ZONE_LABELS[w.zone] || w.zone).toLowerCase()}`);
  const circ = 2 * Math.PI * 37;
  const dash = Math.max(0, Math.min(100, r.score)) / 100 * circ;
  const asOf = r.date && r.date !== todayISO() ? ` · au ${r.date.slice(8, 10)}/${r.date.slice(5, 7)}` : "";
  box.innerHTML = `
    <button type="button" class="readiness-hero" aria-label="Indice de forme ${r.score} sur 100 : ${escapeAttr(READINESS_LEVEL_LABELS[r.level] || r.level)}. Voir le détail dans Progrès">
      <span class="readiness-hero-ring">
        <svg viewBox="0 0 88 88" width="88" height="88" aria-hidden="true"><circle cx="44" cy="44" r="37" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="9"/><circle cx="44" cy="44" r="37" fill="none" stroke="${READINESS_RING[r.level] || "#7BE0A0"}" stroke-width="9" stroke-linecap="round" stroke-dasharray="${dash.toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 44 44)"/></svg>
        <span class="readiness-hero-score">${r.score}</span>
      </span>
      <span class="readiness-hero-text">
        <span class="readiness-hero-kicker">Indice de forme${asOf}</span>
        <span class="readiness-hero-level">${escapeHtmlText(READINESS_LEVEL_LABELS[r.level] || r.level)}</span>
        ${facts.length ? `<span class="readiness-hero-facts">${facts.map(escapeHtmlText).join(" · ")}</span>` : ""}
      </span>
    </button>`;
  box.querySelector(".readiness-hero").addEventListener("click", () => showView("data"));
}

// ============================================================================
// Séance du jour (docs/adr/0072) — remplace la grille « Loguer la séance /
// Note vocale / Douleur » (déplacée dans le bouton +) par la séance elle-
// même : nom, premiers exercices prévus, et un seul bouton pour l'ouvrir.
// ============================================================================

function plannedLine(ex) {
  const p = ex.planned || {};
  const parts = [];
  if (p.sets && p.reps) parts.push(`${p.sets} × ${p.reps}`);
  else if (p.reps) parts.push(String(p.reps));
  if (p.load != null && p.load !== "") parts.push(`${p.load}${/^[\d.,]+$/.test(String(p.load)) ? " kg" : ""}`);
  return parts.join(" · ");
}

async function loadTodaySession(token) {
  const box = document.getElementById("today-session");
  if (!box) return;
  const date = todayISO();
  const day = await findSessionForDate(date);
  if (stale(token)) return;
  const session = day && day.session;
  const open = () => showView("session", { date });
  if (!session) {
    box.innerHTML = `
      <section class="card today-session today-session-empty">
        <p class="today-session-kicker">Aujourd'hui</p>
        <h2 class="today-session-name">Rien de prévu</h2>
        <button type="button" class="primary-button ghost today-session-open">Loguer une séance</button>
      </section>`;
    box.querySelector(".today-session-open").addEventListener("click", open);
    return;
  }
  const type = session.type || "musculation";
  const typeLabel = (SESSION_TYPES[type] && SESSION_TYPES[type].label) || type;
  if (type === "repos") {
    box.innerHTML = `
      <section class="card today-session today-session-rest">
        <div class="today-session-title">${kindIconHTML("repos")}<div><p class="today-session-kicker">Aujourd'hui</p>
        <h2 class="today-session-name">${escapeHtmlText(session.name || "Repos")}</h2></div>
        <button type="button" class="today-session-open today-rest-edit">Modifier</button></div>
        ${session.notes ? `<p class="muted small">${escapeHtmlText(session.notes)}</p>` : ""}
      </section>`;
    box.querySelector(".today-session-open").addEventListener("click", open);
    return;
  }
  const exercises = session.exercises || [];
  const shown = exercises.slice(0, 3);
  const done = sessionHasExecuted(session);
  const meta = [session.primer ? "⚡ Primer" : typeLabel];
  if (session.session_duration_min) meta.push(`${session.session_duration_min} min`);
  // 2e séance du jour (docs/adr/0113) : notée, attendue (club un jour déjà
  // occupé) ou à ajouter (footing, vélo…).
  const secondary = session.secondary || (day.clubSecondaryExpected ? await clubSecondarySession(date) : null);
  if (stale(token)) return;
  const secLogged = !!(secondary && secondary.session_rpe != null && secondary.session_duration_min != null);
  const secondaryRowHTML = secondary
    ? `<div class="today-secondary">
        <span class="today-secondary-ico" aria-hidden="true">${SESSION_TYPES[secondary.type] ? SESSION_TYPES[secondary.type].icon : "➕"}</span>
        <span class="today-secondary-text"><strong>${escapeHtmlText(secondary.name || "2e séance")}</strong><small>${secLogged ? `2e séance · RPE ${secondary.session_rpe} · ${secondary.session_duration_min} min` : session.secondary ? "2e séance · RPE et durée à noter" : "2e séance prévue · à noter après l'entraînement"}</small></span>
        <button type="button" class="today-secondary-log">${secLogged ? "Modifier" : "Noter"}</button>
      </div>`
    : '<button type="button" class="today-secondary-add delete-link">+ 2e séance aujourd\'hui</button>';
  box.innerHTML = `
    <section class="card today-session">
      <div class="today-session-tags"><span class="pill pill-gold">Séance du jour</span><span class="muted small">${escapeHtmlText(meta.join(" · "))}</span>${done ? '<span class="pill pill-ok">Loguée</span>' : ""}</div>
      <div class="today-session-title">${kindIconHTML(session.primer ? "primer" : /match/i.test(session.name || "") ? "match" : type)}<h2 class="today-session-name">${escapeHtmlText(session.name || typeLabel)}</h2></div>
      ${shown.length ? `<ul class="today-session-list">${shown.map((ex) => `<li><span>${escapeHtmlText(ex.name || "Exercice")}</span><span class="today-session-planned">${escapeHtmlText(plannedLine(ex))}</span></li>`).join("")}${exercises.length > shown.length ? `<li class="muted">+ ${exercises.length - shown.length} exercice${exercises.length - shown.length > 1 ? "s" : ""}</li>` : ""}</ul>` : ""}
      ${session.notes ? `<p class="today-session-notes">${escapeHtmlText(session.notes)}</p>` : ""}
      <div class="today-session-actions">
        ${type === "musculation" && !done
          ? `<button type="button" class="primary-button today-session-start"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>Démarrer</button>`
          : `<button type="button" class="primary-button today-session-open">${done ? "Revoir la séance" : "Ouvrir la séance"}</button>`}
        ${done ? "" : '<button type="button" class="today-session-adapt">Adapter</button>'}
      </div>
      ${type === "musculation" && !done ? '<button type="button" class="today-session-form">Voir le détail de la séance</button>' : ""}
      ${type === "rugby" && !done && !/match/i.test(session.name || "") ? '<div class="today-session-clubrow"><button type="button" class="today-session-cancel delete-link">Annulé ce soir ?</button><button type="button" class="today-session-move delete-link">Déplacé à un autre jour ?</button></div>' : ""}
      ${secondaryRowHTML}
    </section>`;
  // « Démarrer » ouvre directement la séance guidée (ADR-0074) ; « Adapter »
  // ouvre « Ajuster ma semaine » pré-rempli pour cette séance (docs/adr/0076).
  const startBtn = box.querySelector(".today-session-start");
  if (startBtn) startBtn.addEventListener("click", () => { state.openLiveOnLoad = true; open(); });
  const refreshAll = () => { loadTodaySession(state.renderToken).catch(() => {}); loadTodo(state.renderToken).catch(() => {}); };
  const secLogBtn = box.querySelector(".today-secondary-log");
  if (secLogBtn) secLogBtn.addEventListener("click", async () => {
    try {
      const r = await promptSecondaryLoad({ date, session, weekLabel: day.weekLabel, secondaryBase: secondary }, "aujourd'hui");
      if (r) refreshAll();
    } catch (err) { window.alert(`Échec : ${err.message}`); }
  });
  const secAddBtn = box.querySelector(".today-secondary-add");
  if (secAddBtn) secAddBtn.addEventListener("click", () => {
    const sheet = openSheet(`
      <h3>2e séance aujourd'hui</h3>
      <p class="muted small">RPE et durée s'ajoutent à la charge du jour.</p>
      <div class="secondary-pick">
        <button type="button" class="action-button" data-sec-type="rugby"><span class="action-icon">${SESSION_TYPES.rugby.icon}</span>${SESSION_TYPES.rugby.label}</button>
        <button type="button" class="action-button" data-sec-type="autre"><span class="action-icon">${SESSION_TYPES.autre.icon}</span>${SESSION_TYPES.autre.label}</button>
      </div>`);
    sheet.el.querySelectorAll("[data-sec-type]").forEach((b) => b.addEventListener("click", async () => {
      sheet.close();
      const t = b.dataset.secType;
      const base = t === "rugby" ? { ...blankSecondarySession(date, "rugby"), name: (await clubSecondarySession(date)).name } : blankSecondarySession(date, t);
      try {
        const r = await promptSecondaryLoad({ date, session, weekLabel: day.weekLabel, secondaryBase: base }, "aujourd'hui");
        if (r) refreshAll();
      } catch (err) { window.alert(`Échec : ${err.message}`); }
    }));
  });
  const openBtn = box.querySelector(".today-session-open");
  if (openBtn) openBtn.addEventListener("click", open);
  const formBtn = box.querySelector(".today-session-form");
  if (formBtn) formBtn.addEventListener("click", open);
  const cancelBtn = box.querySelector(".today-session-cancel");
  if (cancelBtn) cancelBtn.addEventListener("click", async () => {
    if (!window.confirm("Marquer l'entraînement d'aujourd'hui comme annulé (jour de repos) ?")) return;
    cancelBtn.disabled = true;
    try {
      // Une séance réelle l'emporte sur l'entraînement club par défaut (ADR-0087).
      await saveSession(day.weekLabel || "app", date, { ...blankSession(date, "repos"), name: "Repos", notes: "Entraînement annulé" });
      loadTodaySession(state.renderToken).catch(() => {});
    } catch (err) {
      cancelBtn.disabled = false;
      window.alert(`Échec : ${err.message}`);
    }
  });
  // « Déplacé à un autre jour ? » : repos aujourd'hui + séance club à la date
  // choisie (ADR-0090). Refuse si une vraie séance occupe déjà ce jour-là.
  const moveBtn = box.querySelector(".today-session-move");
  if (moveBtn) moveBtn.addEventListener("click", () => {
    const tomorrow = addDaysISO(date, 1);
    const sheet = openSheet(`
      <h3>Déplacer l'entraînement</h3>
      <p class="muted small">Aujourd'hui passe en repos, et la séance club est créée au jour choisi.</p>
      <input type="date" id="club-move-date" value="${tomorrow}" min="${tomorrow}">
      <p id="club-move-status" class="muted small"></p>
      <button type="button" class="primary-button" id="club-move-ok">Déplacer</button>`);
    const status = sheet.el.querySelector("#club-move-status");
    sheet.el.querySelector("#club-move-ok").addEventListener("click", async (e) => {
      const target = sheet.el.querySelector("#club-move-date").value;
      if (!target || target <= date) { status.textContent = "Choisis une date après aujourd'hui."; return; }
      e.currentTarget.disabled = true;
      status.textContent = "Déplacement…";
      try {
        const there = await findSessionForDate(target);
        if (there.session && !there.virtualClub && there.session.type !== "repos") {
          status.textContent = `Il y a déjà une séance le ${formatFrDate(target)} (${there.session.name || there.session.type}).`;
          e.currentTarget.disabled = false;
          return;
        }
        const cfg = await loadClubConfig();
        const label = there.weekLabel || day.weekLabel || "app";
        await saveSession(label, target, { ...blankSession(target, "rugby"), name: cfg.name, notes: `Entraînement déplacé du ${formatFrDate(date)}` });
        await saveSession(day.weekLabel || "app", date, { ...blankSession(date, "repos"), name: "Repos", notes: `Entraînement déplacé au ${formatFrDate(target)}` });
        sheet.close();
        loadTodaySession(state.renderToken).catch(() => {});
      } catch (err) {
        status.textContent = `Échec : ${err.message}`;
        e.currentTarget.disabled = false;
      }
    });
  });
  const adaptBtn = box.querySelector(".today-session-adapt");
  if (adaptBtn) adaptBtn.addEventListener("click", () => {
    state.adjustPrefill = `Séance du jour (${session.name || typeLabel}) : `;
    showView("adjust-week");
  });
}

// ============================================================================
// Ressenti du match (docs/adr/0094) : le lendemain d'un match (ou le soir
// même après 18h), une fiche de 20 secondes — 3 échelles 1-5 + un mot. Si le
// match n'est pas encore logué, minutes et RPE sont demandés aussi (ils
// alimentent la charge, comme dans l'onglet Matchs).
// ============================================================================
async function loadMatchFeel(token) {
  const box = document.getElementById("today-match-feel");
  if (!box) return;
  const today = todayISO();
  const m = await matchToRate(today, new Date().getHours()).catch(() => null);
  if (stale(token)) return;
  if (!m) { box.innerHTML = ""; return; }
  const perf = m.performance || null;
  const when = m.date === today ? "de ce soir" : m.date === addDaysISO(today, -1) ? "d'hier" : `du ${formatFrDate(m.date)}`;
  const team = m.team || "Première";
  box.innerHTML = `
    <section class="card match-feel-card">
      <div class="card-head"><h2>Ton match ${escapeHtmlText(when)}</h2><span class="pill pill-gold">20 s</span></div>
      <p class="muted small match-feel-sub">vs ${escapeHtmlText(m.opponent || "?")}${team === "Réserve" ? " (Réserve)" : ""} · ton ressenti compte ×3 pour la Forge.</p>
      ${perf ? "" : `
      <div class="exercise-log-grid match-feel-grid">
        <div><label>Minutes jouées</label><input type="number" id="mf-minutes" min="0" max="80" step="1" inputmode="numeric" placeholder="0-80"></div>
        <div><label>RPE (0-10)</label><input type="number" id="mf-rpe" min="0" max="10" step="1" inputmode="numeric" placeholder="0-10"></div>
      </div>`}
      <div class="feel-scales">${feelScalesHTML(perf && perf.feel)}</div>
      <div class="compose-row" style="margin-top:10px">
        <textarea id="mf-note" rows="2" placeholder="Un mot sur le match : contact, fin de match, gêne…">${perf && perf.notes ? escapeHtmlText(perf.notes) : ""}</textarea>
        <button type="button" class="mic-button" id="mf-mic" title="Dicter" aria-label="Dicter"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
      </div>
      <p class="voice-hint" id="mf-voice-hint" hidden></p>
      <p class="live-caption" id="mf-live-caption" hidden></p>
      <div class="match-feel-actions">
        <button type="button" class="primary-button" id="mf-save">Enregistrer</button>
        <button type="button" class="delete-link" id="mf-skip">Je n'ai pas joué</button>
      </div>
      <p class="muted small" id="mf-status"></p>
    </section>`;
  wireFeelScales(box);
  setupMicButton(box.querySelector("#mf-mic"), box.querySelector("#mf-voice-hint"), box.querySelector("#mf-note"), box.querySelector("#mf-live-caption"));
  box.querySelector("#mf-skip").addEventListener("click", () => { dismissMatchFeel(m.date); box.innerHTML = ""; });
  box.querySelector("#mf-save").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const status = box.querySelector("#mf-status");
    const feel = readFeel(box);
    if (!feel || Object.keys(feel).length < MATCH_FEEL_SCALES.length) { status.textContent = "Note les trois échelles (contact, énergie, souffle)."; return; }
    const note = box.querySelector("#mf-note").value.trim();
    let performance;
    if (perf) {
      performance = { ...perf, feel, notes: note || perf.notes || "" };
    } else {
      const minutes = box.querySelector("#mf-minutes").value;
      const rpe = box.querySelector("#mf-rpe").value;
      if (minutes === "" || rpe === "") { status.textContent = "Minutes jouées et RPE sont nécessaires (ils comptent dans ta charge)."; return; }
      // Durée totale par défaut (échauffement compris), modifiable dans Matchs.
      performance = { minutes_played: Number(minutes), rpe: Number(rpe), duration_min: 90, contact_intensity: null, notes: note, feel, logged_at: localISOWithOffset() };
    }
    btn.disabled = true;
    status.textContent = "Enregistrement…";
    try {
      await saveMatchPerformance(m.date, m.opponent, team, performance);
      box.innerHTML = `<section class="card match-feel-card done"><p class="small"><strong>Ressenti du match enregistré ✓</strong><br>${escapeHtmlText(feelSummaryText(feel))}</p></section>`;
    } catch (err) {
      status.textContent = `Échec : ${err.message}`;
      btn.disabled = false;
    }
  });
}

export async function renderToday(token) {
  setupCredo();
  loadReadiness(token).catch(() => {});
  renderTodayDataCheck(token).catch(() => {});
  loadCheckin(token).catch(() => {});
  loadTodaySession(token).catch(() => {});
  loadMatchFeel(token).catch(() => {});
  renderWeekTeamCard(token, stale).catch(() => {});
  renderWeeklyReviewCard(token, stale).catch(() => {});
  loadTodo(token).catch(() => {});
  renderSystemStatus(token).catch(() => {});

  const genBtn = document.getElementById("generate-digest-button");
  const genStatus = document.getElementById("generate-digest-status");
  genBtn.addEventListener("click", async () => {
    genBtn.disabled = true;
    genStatus.textContent = "Déclenchement…";
    try {
      await ghDispatchWorkflow("daily-digest.yml");
      genStatus.textContent = "Lancé : nouveau digest dans 2 à 3 minutes. Rafraîchis ensuite pour le récupérer.";
    } catch (err) {
      genStatus.textContent = `Échec : ${err.message}`;
    } finally {
      genBtn.disabled = false;
    }
  });

  document.getElementById("today-digest-content").innerHTML = skeletonHTML();
  const digest = await latestFileOnOrBefore("data/digests", ".md", todayISO());
  if (stale(token)) return;
  const digestBox = document.getElementById("today-digest-content");
  document.getElementById("today-digest-date").textContent = digest && digest.date !== todayISO()
    ? `Le mot du coach · ${digest.date.slice(8, 10)}/${digest.date.slice(5, 7)}`
    : "Le mot du coach";
  digestBox.innerHTML = digest
    ? renderDigestSections(digest.content)
    : "<p class='muted'>Pas encore de digest généré.</p>";
  // Replié au-delà d'un écran (docs/adr/0072) : le digest reste entier, mais
  // ne repousse plus le reste de la page loin sous la ligne de flottaison.
  const expandBtn = document.getElementById("digest-expand");
  if (digest && digestBox.scrollHeight > 420) {
    digestBox.classList.add("digest-collapsed");
    expandBtn.hidden = false;
    expandBtn.addEventListener("click", () => {
      digestBox.classList.remove("digest-collapsed");
      expandBtn.hidden = true;
    });
  }
}
