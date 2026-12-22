// Coach « B · Fil » (VERDICTS 4) : phrase du jour + Pourquoi ?, À valider,
// Le coach a remarqué, la conversation (deux derniers messages), puis #coach/chat.
import { splitTag, waitingReply } from "../domain/chat.js";
import { dayState } from "../domain/today.js";
import { sessionChanges } from "../domain/proposal.js";
import { addDays, longDate, ddmm, localStamp } from "../domain/dates.js";
import { phrase } from "./today.js";
import { esc, flash, flashError, proposalHTML, backButton, ICON } from "./common.js";

const POLL_MS = 15000;
const POLL_MAX = 20; // ~5 min
const SUGG = ["Comment je récupère ?", "Adapte ma séance de demain", "Adapte ma semaine", "J'ai une gêne"];
let S = null;
let timer = null;

const typing = () => { const l = S.conv[S.conv.length - 1]; return waitingReply(S.conv) && Date.now() - Date.parse(l.at) < 10 * 60000; };
const md = (t) => esc(t).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
const whenLabel = (at) => { const d = String(at || "").slice(0, 10); return d ? `${longDate(d)} · ${String(at).slice(11, 16)}` : ""; };

function msgHTML(m) {
  const { tag, body } = m.role === "user" ? splitTag(m.text) : { tag: null, body: m.text };
  return `<div class="msg ${m.role === "user" ? "me" : "co"}">${tag ? `<span class="ctx">À propos de : ${esc(tag)}</span>` : ""}${md(body)}</div>`;
}

async function proposalCards(ctx, pending) {
  return Promise.all(pending.map(async (p, i) => {
    if (p.kind === "seance") {
      const before = await ctx.session(p.date);
      const diff = sessionChanges(before, p.session).flatMap((c) => (c.to == null ? [["-", `${c.name} ${c.from}`]] : c.from == null ? [["+", `${c.name} ${c.to}`]] : [["-", `${c.name} ${c.from}`], ["+", `${c.name} ${c.to}`]]));
      return proposalHTML({ title: `${longDate(p.date)} · ${p.session.name || "séance"}`, diff: diff.length ? diff : [["+", "Consignes retouchées, mêmes exercices"]], why: p.rationale }, { id: i, state: S.done[i] });
    }
    if (p.kind === "forge") {
      return `<div class="prop"><div class="h">Le coach propose</div><div class="t">Squelette de la semaine du ${ddmm(p.monday)}</div>
        <div class="why">${esc(String(p.rationale || "").split(/(?<=\.)\s/)[0])}</div><div class="acts" style="grid-template-columns:1fr"><button class="yes" data-nav="forge/${p.monday}">Ouvrir dans la Forge</button></div></div>`;
    }
    const lines = p.text.split("\n").filter((l) => l.trim() && !l.startsWith("#")).slice(0, 4).map((l) => ["+", l.replace(/[*|_`]/g, "").trim()]);
    return proposalHTML({ title: `Planning de la semaine du ${ddmm(p.monday)}`, diff: lines }, { id: i, state: S.done[i] });
  }));
}

function noticeHTML(a, i) {
  const advice = (a.advice || [])[0];
  const warn = a.category === "blessure" || a.category === "sante";
  const quick = warn ? `<div class="r"><button data-quick="${i}|ok">Ça va bien</button><button data-quick="${i}|ko">Encore des signes</button></div>` : "";
  return `<div class="note${warn ? " warn" : ""}"><b>${esc(a.title || (warn ? "Alerte" : "À surveiller"))}${a.created_at ? ` · ${ddmm(a.created_at.slice(0, 10))}` : ""}</b>${esc(String(a.message || "").split(/(?<=\.)\s/)[0])}${advice ? `<br><small>${esc(advice)}</small>` : ""}${quick}</div>`;
}

function fil() {
  const last = S.conv.slice(-2);
  return `<div class="top"><div><div class="eyebrow">${esc(longDate(S.ctx.today))}</div><h1>Coach</h1></div></div>
    <div class="today"><div class="eyebrow">Aujourd'hui</div><p>${esc(S.phrase)}</p>
      ${S.why.length ? `<button class="why" data-why>${S.whyOpen ? "Masquer" : "Pourquoi ?"}</button>${S.whyOpen ? `<ul class="more">${S.why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}` : ""}</div>
    ${S.cards.length ? `<div class="sec">À valider</div><div class="feedp">${S.cards.join("")}</div>` : ""}
    ${S.alerts.length ? `<div class="sec">Le coach a remarqué</div>${S.alerts.map(noticeHTML).join("")}` : ""}
    <div class="sec">Conversation</div>
    <div class="chat">${last.map(msgHTML).join("")}${typing() ? `<div class="typing">Le coach écrit…</div>` : ""}</div>
    <button class="openchat" data-nav="coach/chat">Ouvrir la conversation</button>`;
}

function thread() {
  const items = [];
  let day = "";
  for (const m of S.conv.slice(-60)) {
    const d = String(m.at || "").slice(0, 10);
    if (d && d !== day) { items.push(`<div class="when">${esc(whenLabel(m.at))}</div>`); day = d; }
    items.push(msgHTML(m));
  }
  return `${items.join("") || '<p class="none">Pose ta première question, le coach connaît ton programme.</p>'}${typing() ? `<div class="typing">Le coach écrit…</div>` : ""}`;
}
const ctxChip = () => (S.chatCtx ? `<div class="ctxchip">À propos de : ${esc(S.chatCtx.label)}<button data-noctx aria-label="Retirer le contexte">${ICON.close}</button></div>` : "");
function chat() {
  return `<div class="top chathead">${backButton("Coach", 'data-nav="coach"')}<div><h1>Conversation</h1><small>répond en quelques minutes</small></div></div>
    <div class="chat">${thread()}</div>
    <div class="composer"><div class="sugg">${SUGG.map((s) => `<button data-sugg="${esc(s)}">${esc(s)}</button>`).join("")}</div><div data-ctxslot>${ctxChip()}</div>
      <div class="inrow"><textarea data-draft rows="1" placeholder="Écris au coach…" aria-label="Message au coach">${esc(S.draft)}</textarea><button data-mic aria-label="Dicter">${ICON.mic}</button><button class="send" data-send aria-label="Envoyer">${ICON.send}</button></div></div>`;
}
/** Le champ grandit avec le texte, jusqu'à six lignes environ. */
function grow(el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight + 2, 150)}px`; }
const toBottom = () => { S.view.scrollTop = S.view.scrollHeight; };

function paint() {
  if (S.mode !== "chat") { S.view.innerHTML = fil(); return; }
  const input = S.view.querySelector("[data-draft]");
  if (!input) S.view.innerHTML = chat();
  else {
    // Le champ reste en place : le remplacer fermerait le clavier pendant qu'on écrit.
    S.view.querySelector(".chat").innerHTML = thread();
    S.view.querySelector("[data-ctxslot]").innerHTML = ctxChip();
    if (input.value !== S.draft) { input.value = S.draft; grow(input); }
  }
  if (S.scroll) { toBottom(); S.scroll = false; }
}
export function mounted() {
  if (!S || S.mode !== "chat") return;
  const input = S.view.querySelector("[data-draft]");
  if (input && S.draft) grow(input);
  toBottom();
}

async function load(ctx) {
  const today = ctx.today;
  const [conv, pending, alerts, session, tomorrowSession, club, played, summary] = await Promise.all([
    ctx.conversation(), ctx.pending().catch(() => []), ctx.alerts().catch(() => []),
    ctx.session(today).then((s) => ctx.drafts.latest(today, s)), ctx.session(addDays(today, 1)), ctx.clubWeek(), ctx.played(), ctx.summary(),
  ]);
  const state = dayState({ date: today, session, club, fixtures: played });
  const tomorrow = { date: addDays(today, 1), session: tomorrowSession, match: played.find((f) => f.date === addDays(today, 1)) || null };
  const why = [];
  if (session && session.notes) why.push(session.notes);
  const r = summary.readiness;
  if (r && r.date >= addDays(today, -1)) why.push(`Forme du jour : ${r.score}/100${r.components && r.components.sommeil && r.components.sommeil.detail ? `, sommeil ${String(Math.round(r.components.sommeil.detail.avg_7d_hours * 10) / 10).replace(".", ",")} h sur 7 jours` : ""}.`);
  if (summary.workload && summary.workload.ratio != null) why.push(`Charge à ${String(Math.round(summary.workload.ratio * 100) / 100).replace(".", ",")} (${String(summary.workload.zone || "").replace("_", "-")}).`);
  return { conv: Array.isArray(conv) ? conv : [], pending, alerts: Array.isArray(alerts) ? alerts : [], phrase: phrase(state, tomorrow, alerts), why };
}

function poll() {
  clearInterval(timer);
  let n = 0;
  timer = setInterval(async () => {
    if (!S || ++n > POLL_MAX) return clearInterval(timer);
    S.ctx.invalidate("conversation", "pending");
    const conv = await S.ctx.conversation().catch(() => null);
    if (!S || !conv || conv.length <= S.conv.length) return; // rien de neuf, ou copie pas encore à jour
    S.conv = conv; S.scroll = true;
    if (!waitingReply(conv)) {
      clearInterval(timer);
      S.pending = await S.ctx.pending().catch(() => S.pending);
      S.done = {};
      S.cards = await proposalCards(S.ctx, S.pending);
    }
    paint();
  }, POLL_MS);
}

async function send(text) {
  const body = text.trim();
  if (!body) return;
  const st = S, chatCtx = S.chatCtx;
  const full = S.chatCtx ? `${S.chatCtx.prefix} ${body}` : body;
  const at = localStamp();
  S.conv = [...S.conv, { role: "user", text: full, at }];
  S.draft = ""; S.chatCtx = null; S.scroll = true;
  sessionStorage.removeItem("cap_coach_ctx");
  paint();
  try {
    const out = await st.ctx.repo.postMessage(full, at);
    st.ctx.invalidate("conversation");
    if (!out.dispatched) flash("Message gardé. Le coach le lira au prochain passage automatique.", { warn: true, ms: 5000 });
    if (S === st) poll();
  } catch (err) {
    // Le texte revient dans le champ : rien à retaper.
    st.conv = st.conv.filter((m) => m.at !== at || m.text !== full);
    st.draft = st.draft ? `${body}\n${st.draft}` : body; st.chatCtx = chatCtx;
    if (S === st) paint();
    flashError(err, "Pas envoyé");
  }
}

export async function render(view, ctx, [mode]) {
  const chatCtx = JSON.parse(sessionStorage.getItem("cap_coach_ctx") || "null");
  const data = await load(ctx);
  if (view.stale) return;
  const st = (S = { ctx, view, mode: mode === "chat" || chatCtx ? "chat" : "fil", draft: "", chatCtx, whyOpen: false, done: {}, scroll: true, cards: [], ...data });
  st.cards = await proposalCards(ctx, st.pending);
  if (view.stale) return;
  if (chatCtx && mode !== "chat") history.replaceState(null, "", "#coach/chat");
  view.onclick = onClick;
  view.oninput = (ev) => { if (ev.target.matches("[data-draft]")) { S.draft = ev.target.value; grow(ev.target); } };
  // Au clavier d'ordinateur, Entrée envoie ; sur le téléphone, elle va à la ligne.
  const desktop = matchMedia("(hover: hover) and (pointer: fine)").matches;
  view.onkeydown = (ev) => { if (desktop && ev.key === "Enter" && !ev.shiftKey && ev.target.matches("[data-draft]")) { ev.preventDefault(); send(S.draft); } };
  paint();
  if (waitingReply(S.conv)) poll();
}

async function onClick(ev) {
  const el = ev.target.closest("button");
  if (!el) return;
  const d = el.dataset;
  if (d.why !== undefined) { S.whyOpen = !S.whyOpen; return paint(); }
  if (d.send !== undefined) return send(S.draft);
  if (d.sugg) { const input = S.view.querySelector("[data-draft]"); S.draft = input.value = d.sugg; grow(input); input.focus(); return; }
  if (d.noctx !== undefined) { S.chatCtx = null; sessionStorage.removeItem("cap_coach_ctx"); return paint(); }
  if (d.mic !== undefined) return dictate();
  if (d.quick) {
    const [i, k] = d.quick.split("|");
    const a = S.alerts[Number(i)];
    S.mode = "chat";
    history.replaceState(null, "", "#coach/chat");
    S.ctx.nav.tabs(false);
    return send(`[Suivi alerte ${a.id}] ${k === "ok" ? "Ça va bien, aucun signe depuis." : "J'ai encore des signes."}`);
  }
  if (d.pok || d.pno) {
    const i = Number(d.pok || d.pno), p = S.pending[i];
    el.disabled = true;
    try {
      if (d.pok) await S.ctx.repo.acceptProposal(p); else await S.ctx.repo.rejectProposal(p);
      S.ctx.invalidate("pending", "session");
      S.done[i] = d.pok ? "ok" : "no";
      S.cards = await proposalCards(S.ctx, S.pending);
      paint();
    } catch (err) { flashError(err); el.disabled = false; }
  }
}

function dictate() {
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return flash("Dictée indisponible ici : utilise le micro du clavier.", { warn: true });
  const rec = new R();
  rec.lang = "fr-FR";
  rec.interimResults = false;
  rec.onresult = (e) => { S.draft = `${S.draft ? `${S.draft} ` : ""}${e.results[0][0].transcript}`; paint(); };
  rec.onerror = () => flash("Je n'ai pas entendu.", { warn: true });
  rec.start();
  flash("Je t'écoute…");
}

export function leave() { clearInterval(timer); }
