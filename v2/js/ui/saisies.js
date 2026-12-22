// Saisies : le + (feuille du bas), fin de séance, après le club, après-match.
import { esc, scale, chips, stepper, handleForm, flash, RPE_WORDS } from "./common.js";
import { localStamp, longDate, ddmm } from "../domain/dates.js";
import { matchPerformance, painZoneIds, endOfSessionMessage, zonesInText, PAIN_ZONE_LABELS, matchToLog } from "../domain/saisies.js";
import { coachLine } from "./today.js";
import { go } from "../main.js";

// ---------------------------------------------------------------------------
// Le + : note vocale, douleur, séance hors plan, match joué
// ---------------------------------------------------------------------------
const fresh = () => ({ sub: null, recOn: false, recT: 0, recTxt: "", noSugg: false, zone: [], intens: null, quand: null, depuis: null, libType: null, libDuree: 60, libRpe: null, libNote: "" });
let P = fresh();
let rec = null, recTimer = null;

function plusMenu() {
  return `<div class="top"><div><div class="eyebrow">Hors plan</div><h1>Ajouter</h1></div><button class="x" data-close aria-label="Fermer">✕</button></div>
    <div class="plusgrid">
      <button data-sub="vocal"><span class="ic">🎙</span><span><b>Note vocale</b><small>Tu parles, le coach lit. Le plus rapide.</small></span></button>
      <button data-sub="douleur"><span class="ic">✚</span><span><b>Douleur ou gêne</b><small>Où, combien, depuis quand</small></span></button>
      <button data-sub="libre"><span class="ic">↻</span><span><b>Séance hors plan</b><small>Rugby, vélo, course…</small></span></button>
      <button data-match><span class="ic">◎</span><span><b>Match joué</b><small>Score, temps de jeu, ressenti</small></span></button>
    </div>
    <p class="hint" style="margin-bottom:4px">Rien d'obligatoire ici : c'est pour ce qui sort du plan.</p>`;
}
function vocal() {
  const txt = P.recTxt;
  const mm = `${Math.floor(P.recT / 60)}:${String(P.recT % 60).padStart(2, "0")}`;
  const zones = zonesInText(txt);
  const canSpeak = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  return `<div class="top"><div><button class="back" data-sub="">‹ Ajouter</button><h1>Note vocale</h1></div></div>
    ${canSpeak ? `<button class="rec${P.recOn ? " on" : ""}" data-rec aria-label="${P.recOn ? "Arrêter" : "Enregistrer"}">${P.recOn ? "■" : "🎙"}</button><div class="timer num">${mm}</div>` : ""}
    <textarea class="transcript" data-note placeholder="${canSpeak ? "Touche le micro et parle, ou écris. Tu peux corriger avant d'envoyer." : "Écris ta note (ou dicte-la avec le micro du clavier)."}">${esc(txt)}</textarea>
    ${!P.recOn && zones.length && !P.noSugg ? `<div class="suggest">Tu parles de : <b>${zones.join(", ")}</b>. Je l'enregistre aussi comme gêne ?<div class="r"><button data-pre="${zones.join(",")}">Oui, préciser</button><button data-dismiss>Non, juste la note</button></div></div>` : ""}
    <div class="send"><button data-sendnote ${txt.trim() && !P.recOn ? "" : "disabled"}>Envoyer au coach</button></div>`;
}
function douleur() {
  return `<div class="top"><div><button class="back" data-sub="">‹ Ajouter</button><h1>Douleur ou gêne</h1></div></div>
    <div class="q"><b>Où ?<small>plusieurs possibles</small></b>${chips(P, "zone", PAIN_ZONE_LABELS, true)}</div>
    <div class="q"><b>Intensité</b>${scale(P, "intens", 10, ["à peine", "insupportable"])}</div>
    <div class="q"><b>Quand ?</b>${chips(P, "quand", ["À l'effort", "Au repos", "Au réveil", "Tout le temps"])}</div>
    <div class="q"><b>Depuis ?</b>${chips(P, "depuis", ["Aujourd'hui", "Quelques jours", "Plus d'une semaine"])}</div>
    <p class="hint">Le coach adapte la prochaine séance si besoin, et te le propose avant de changer quoi que ce soit.</p>
    <div class="send"><button data-savepain ${P.zone.length && P.intens ? "" : "disabled"}>Enregistrer</button></div>`;
}
const LIBRE = { "Rugby club": "rugby", "Vélo": "autre", Course: "autre", Natation: "autre", "Muscu libre": "musculation", Autre: "autre" };
function libre() {
  return `<div class="top"><div><button class="back" data-sub="">‹ Ajouter</button><h1>Séance hors plan</h1></div></div>
    <div class="q"><b>Quoi ?</b>${chips(P, "libType", Object.keys(LIBRE))}</div>
    <div class="q"><b>Durée</b>${stepper(P, "libDuree", 5, "min", 5, 240)}</div>
    <div class="q"><b>Effort ressenti</b>${scale(P, "libRpe", 10, ["facile", "max"], RPE_WORDS)}</div>
    <div class="q"><b>Un mot ?<small>facultatif</small></b><textarea data-libnote placeholder="Ex. : vélo tranquille, 25 km">${esc(P.libNote)}</textarea></div>
    <div class="send"><button data-savelibre ${P.libType && P.libRpe ? "" : "disabled"}>Enregistrer</button></div>`;
}

function stopRec() { if (rec) { try { rec.stop(); } catch { /* déjà arrêtée */ } rec = null; } clearInterval(recTimer); P.recOn = false; }

export function openPlus(ctx) {
  P = fresh();
  document.querySelector(".plus-layer")?.remove();
  const layer = document.createElement("div");
  layer.className = "plus-layer v-today";
  document.getElementById("app").appendChild(layer);
  const paint = () => {
    layer.innerHTML = `<button class="scrim" data-close aria-label="Fermer"></button><div class="sheet${P.sub ? " tall" : ""}"><div class="grab"></div>${P.sub === "vocal" ? vocal() : P.sub === "douleur" ? douleur() : P.sub === "libre" ? libre() : plusMenu()}</div>`;
  };
  const close = () => { stopRec(); layer.remove(); };
  layer.addEventListener("input", (ev) => {
    if (ev.target.matches("[data-note]")) {
      P.recTxt = ev.target.value;
      layer.querySelector("[data-sendnote]").disabled = !P.recTxt.trim() || P.recOn;
    }
    if (ev.target.matches("[data-libnote]")) P.libNote = ev.target.value;
  });
  layer.addEventListener("click", async (ev) => {
    const el = ev.target.closest("button");
    if (!el) return;
    if (el.hasAttribute("data-close")) return close();
    if (el.dataset.sub !== undefined) { stopRec(); P.sub = el.dataset.sub || null; return paint(); }
    if (el.hasAttribute("data-match")) { close(); return go("saisie/match"); }
    if (el.hasAttribute("data-dismiss")) { P.noSugg = true; return paint(); }
    if (el.dataset.pre) { P.zone = el.dataset.pre.split(","); P.sub = "douleur"; return paint(); }
    if (el.hasAttribute("data-rec")) {
      if (P.recOn) { stopRec(); return paint(); }
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      rec = new R(); rec.lang = "fr-FR"; rec.continuous = true; rec.interimResults = true;
      const base = P.recTxt ? `${P.recTxt.trim()} ` : "";
      rec.onresult = (e) => {
        P.recTxt = base + [...e.results].map((r) => r[0].transcript).join(" ");
        const ta = layer.querySelector("[data-note]"); if (ta) ta.value = P.recTxt;
      };
      rec.onend = () => { if (P.recOn) { stopRec(); paint(); } };
      rec.start(); P.recOn = true; P.recT = 0;
      recTimer = setInterval(() => { P.recT++; const t = layer.querySelector(".timer"); if (t) t.textContent = `${Math.floor(P.recT / 60)}:${String(P.recT % 60).padStart(2, "0")}`; }, 1000);
      return paint();
    }
    if (handleForm(el, P)) return paint();
    try {
      if (el.hasAttribute("data-sendnote")) {
        el.disabled = true;
        await ctx.repo.addNote(P.recTxt.trim(), localStamp());
        close(); flash("Note envoyée au coach.");
      } else if (el.hasAttribute("data-savepain")) {
        el.disabled = true;
        const note = [P.quand, P.depuis && `depuis : ${P.depuis.toLowerCase()}`].filter(Boolean).join(", ") || null;
        for (const zone of painZoneIds(P.zone)) await ctx.repo.addPain(ctx.today, { zone, level: P.intens, note, at: localStamp() });
        close(); flash("Gêne enregistrée. Le coach en tient compte.");
      } else if (el.hasAttribute("data-savelibre")) {
        el.disabled = true;
        await saveOffPlan(ctx, { type: LIBRE[P.libType], name: P.libType, duration: P.libDuree, rpe: P.libRpe, note: P.libNote });
        ctx.invalidate("session");
        close(); flash("Séance enregistrée.");
        go("aujourdhui");
      }
    } catch (err) { flash(`Échec : ${err.message}`, { warn: true }); el.disabled = false; }
  });
  paint();
}

/** Séance hors plan : seule du jour, ou 2e activité (charge séparée). */
async function saveOffPlan(ctx, { type, name, duration, rpe, note }) {
  const date = ctx.today;
  const current = await ctx.repo.session(date);
  if (!current || current.type === "repos") {
    await ctx.repo.saveSession(date, { name, type, exercises: [], notes: note || null, session_rpe: rpe, session_duration_min: duration });
    await ctx.repo.saveLoad(date, { rpe, duration_min: duration });
  } else {
    await ctx.repo.saveSession(date, { ...current, secondary: { type, name, notes: note || null, session_rpe: rpe, session_duration_min: duration } }, { weekLabel: (await ctx.repo.sessionFile(date))?.week_label });
    await ctx.repo.saveLoad(date, { rpe, duration_min: duration, source: "hors_plan" });
  }
}

// ---------------------------------------------------------------------------
// Écrans plein : fin de séance, après le club, après-match (route saisie/<type>/<date>)
// ---------------------------------------------------------------------------
export async function render(view, ctx, [kind, dateParam]) {
  const date = dateParam || ctx.today;
  if (kind === "fin") return renderFin(view, ctx, date);
  if (kind === "club") return renderClub(view, ctx, date);
  return renderMatch(view, ctx, dateParam);
}

const shortDay = (date) => { const d = longDate(date); return `${d[0].toUpperCase()}${d.slice(1, 3)}. ${ddmm(date)}`; };

async function renderFin(view, ctx, date) {
  const fresh = ctx.justSaved && ctx.justSaved.date === date ? ctx.justSaved.session : null;
  ctx.justSaved = null;
  const session = fresh || await ctx.session(date);
  if (!session) { view.innerHTML = `<div class="error-box"><h2>Pas de séance ce jour-là</h2><button data-nav="aujourdhui">Retour</button></div>`; return; }
  const S = { rpe: session.session_rpe || null, gene: null, zone: [], intens: null, note: "", duration: session.session_duration_min || 60, done: false };
  const ex = session.exercises || [];
  const sets = ex.reduce((n, e) => n + (parseInt(e.executed && e.executed.sets, 10) || 0), 0);
  const planned = ex.reduce((n, e) => n + (parseInt(e.planned && e.planned.sets, 10) || 0), 0);
  const nEx = ex.filter((e) => (e.executed && e.executed.sets) || e.block_result).length;
  const paint = () => {
    if (S.done) {
      view.innerHTML = `<div class="top"><div><div class="eyebrow">${shortDay(date)} · enregistrée</div><h1>Bien joué.</h1></div></div>
        ${coachLine(`RPE ${S.rpe}, ${S.duration} min : c'est noté. Le coach regarde ta séance ; s'il ajuste la suite, sa proposition arrive dans « À valider ».`)}
        <button class="ghost" style="margin:14px 16px 0;width:calc(100% - 32px)" data-nav="aujourdhui">Retour à Aujourd'hui</button>`;
      return;
    }
    view.innerHTML = `<div class="top"><div><div class="eyebrow">${shortDay(date)} · ${esc(session.name || "séance")}</div><h1>Séance terminée</h1></div></div>
      <div class="box" style="margin-top:6px"><div class="k">Bilan</div>
        <div class="stats"><div><b class="num">${sets}/${planned || sets}</b><small>séries</small></div><div><b class="num">${S.duration}</b><small>minutes</small></div><div><b class="num">${nEx}</b><small>exercice${nEx > 1 ? "s" : ""}</small></div></div></div>
      <div class="q"><b>Durée</b>${stepper(S, "duration", 5, "min", 5, 240)}</div>
      <div class="q"><b>Effort ressenti (RPE)</b>${scale(S, "rpe", 10, ["facile", "max"], RPE_WORDS)}</div>
      <div class="q"><b>Une gêne pendant la séance ?</b>${chips(S, "gene", ["Non", "Oui"])}</div>
      ${S.gene === "Oui" ? `<div class="q"><b>Où ?</b>${chips(S, "zone", PAIN_ZONE_LABELS, true)}</div><div class="q"><b>Intensité</b>${scale(S, "intens", 10, ["à peine", "insupportable"])}</div>` : ""}
      <div class="q"><b>Un mot pour le coach ?<small>facultatif</small></b><textarea data-note placeholder="Ex. : la 4e série plus dure">${esc(S.note)}</textarea></div>
      <div class="send"><button data-save ${S.rpe && S.gene && (S.gene === "Non" || (S.zone.length && S.intens)) ? "" : "disabled"}>Terminer</button></div>`;
  };
  view.oninput = (ev) => { if (ev.target.matches("[data-note]")) S.note = ev.target.value; };
  view.onclick = async (ev) => {
    const el = ev.target.closest("button");
    if (!el) return;
    if (handleForm(el, S)) return paint();
    if (!el.hasAttribute("data-save")) return;
    el.disabled = true;
    try {
      const file = await ctx.repo.sessionFile(date);
      await ctx.repo.saveSession(date, { ...session, session_rpe: S.rpe, session_duration_min: S.duration }, { weekLabel: file?.week_label });
      await ctx.repo.saveLoad(date, { rpe: S.rpe, duration_min: S.duration });
      if (S.gene === "Oui") for (const zone of painZoneIds(S.zone)) await ctx.repo.addPain(date, { zone, level: S.intens, note: `pendant ${session.name || "la séance"}`, at: localStamp() });
      await ctx.repo.postMessage(endOfSessionMessage({ date, name: session.name || "Séance", rpe: S.rpe, duration: S.duration, gene: S.gene, zones: S.zone, note: S.note }), localStamp());
      ctx.invalidate("session", "conversation");
      S.done = true; paint();
    } catch (err) { flash(`Échec : ${err.message}`, { warn: true }); el.disabled = false; }
  };
  paint();
}

async function renderClub(view, ctx, date) {
  const S = { rpe: null, gene: null, duration: 90 };
  const paint = () => {
    view.innerHTML = `<div class="top"><div><button class="back" data-nav="aujourdhui">‹ Aujourd'hui</button><div class="eyebrow">${shortDay(date)} · club</div><h1>C'était comment ?</h1></div></div>
      <div class="q"><b>Effort ressenti</b>${scale(S, "rpe", 10, ["facile", "max"], RPE_WORDS)}</div>
      <div class="q"><b>Durée</b>${stepper(S, "duration", 15, "min", 15, 180)}</div>
      <div class="q"><b>Contact plein ?</b>${chips(S, "gene", ["Non", "Oui, sans gêne", "Oui, avec des signes"])}</div>
      <div class="hint">C'est tout. Une douleur ou autre chose à dire ? Le + est là pour ça.</div>
      <div class="send"><button data-save ${S.rpe && S.gene ? "" : "disabled"}>Enregistrer</button></div>`;
  };
  view.onclick = async (ev) => {
    const el = ev.target.closest("button");
    if (!el) return;
    if (handleForm(el, S)) return paint();
    if (!el.hasAttribute("data-save")) return;
    el.disabled = true;
    try {
      const session = await ctx.repo.session(date);
      const gym = session && session.type === "musculation";
      await ctx.repo.saveLoad(date, { rpe: S.rpe, duration_min: S.duration, ...(gym ? { source: "club" } : {}) });
      if (S.gene !== "Non") await ctx.repo.postMessage(`[Club ${date}] RPE ${S.rpe}/10, ${S.duration} min. Contact plein : ${S.gene.toLowerCase()}.`, localStamp());
      ctx.invalidate("conversation");
      flash("Club enregistré."); go("aujourdhui");
    } catch (err) { flash(`Échec : ${err.message}`, { warn: true }); el.disabled = false; }
  };
  paint();
}

async function renderMatch(view, ctx, dateParam) {
  const [played, all] = await Promise.all([ctx.played(), ctx.fixtures()]);
  const fixture = matchToLog(played, all, ctx.today, dateParam);
  if (!fixture) { view.innerHTML = `<div class="error-box"><h2>Aucun match à saisir</h2><p>Pas de match des 7 derniers jours qui reste à saisir.</p><button data-nav="aujourdhui">Retour</button></div>`; return; }
  const S = { nous: fixture.score_for ?? 0, eux: fixture.score_against ?? 0, role: null, minutes: 60, poste: null, souffle: null, contacts: null, mRpe: null, mDoul: [], note: "", done: false };
  const where = fixture.home_away === "Domicile" ? "domicile" : fixture.home_away === "Extérieur" ? "extérieur" : "";
  const paint = () => {
    const res = S.nous > S.eux ? "Victoire" : S.nous < S.eux ? "Défaite" : "Nul";
    if (S.done) {
      view.innerHTML = `<div class="top"><div><div class="eyebrow">${shortDay(fixture.date)} · ${esc(fixture.opponent)}</div><h1>${res} ${S.nous}–${S.eux}</h1></div></div>
        ${coachLine(S.role === "Pas joué" ? "Noté. Le coach adapte la semaine sans la charge du match." : `${S.role} ${S.minutes} min. Souffle à ${S.souffle}/5. Le coach prépare la récup et te propose la suite.`)}
        <p class="hint" style="margin:12px 18px 0">Temps de jeu et titularisations alimentent Progrès › Rugby.</p>
        <button class="ghost" style="margin:12px 16px 0;width:calc(100% - 32px)" data-nav="aujourdhui">Retour à Aujourd'hui</button>`;
      return;
    }
    view.innerHTML = `<div class="top"><div><div class="eyebrow">${shortDay(fixture.date)}${where ? ` · ${where}` : ""}</div><h1>${esc(fixture.opponent)}</h1></div><button class="x" data-nav="aujourdhui" aria-label="Fermer">✕</button></div>
      <div class="q"><b>Score</b><div class="score">${stepper(S, "nous", 1, "", 0, 150)}<span>nous · eux</span>${stepper(S, "eux", 1, "", 0, 150)}</div><div class="result">${res}</div></div>
      <div class="q"><b>Ta feuille</b>${chips(S, "role", ["Titulaire", "Remplaçant", "Pas joué"])}</div>
      ${S.role && S.role !== "Pas joué" ? `<div class="q"><b>Temps de jeu</b>${stepper(S, "minutes", 5, "min", 0, 80)}</div>
        <div class="q"><b>Poste</b>${chips(S, "poste", ["3e ligne aile", "N° 8", "2e ligne", "Autre"])}</div>
        <div class="q"><b>Souffle</b>${scale(S, "souffle", 5, ["à bout", "frais"])}</div>
        <div class="q"><b>Contacts</b>${scale(S, "contacts", 5, ["peu", "énormément"])}</div>
        <div class="q"><b>Effort global (RPE)</b>${scale(S, "mRpe", 10, ["facile", "max"], RPE_WORDS)}</div>
        <div class="q"><b>Douleurs ?<small>rien coché = aucune</small></b>${chips(S, "mDoul", ["Cou", "Épaule", "Bas du dos", "Genou", "Ischio", "Cheville", "Autre"], true)}</div>` : ""}
      <div class="q"><b>Un mot ?</b><textarea data-note placeholder="Ex. : bien en mêlée, fin de match difficile">${esc(S.note)}</textarea></div>
      <div class="send"><button data-save ${S.role && (S.role === "Pas joué" || (S.souffle && S.contacts && S.mRpe)) ? "" : "disabled"}>Enregistrer le match</button></div>`;
  };
  view.oninput = (ev) => { if (ev.target.matches("[data-note]")) S.note = ev.target.value; };
  view.onclick = async (ev) => {
    const el = ev.target.closest("button");
    if (!el) return;
    if (handleForm(el, S)) return paint();
    if (!el.hasAttribute("data-save")) return;
    el.disabled = true;
    try {
      const perf = matchPerformance(S, localStamp());
      await ctx.repo.saveMatch(fixture, perf);
      if (perf.pain_zones.length) await ctx.repo.postMessage(`[Après-match ${fixture.date}] Douleurs : ${S.mDoul.join(", ")}.`, localStamp());
      ctx.invalidate("fixtures", "played");
      S.done = true; paint();
    } catch (err) { flash(`Échec : ${err.message}`, { warn: true }); el.disabled = false; }
  };
  paint();
}
