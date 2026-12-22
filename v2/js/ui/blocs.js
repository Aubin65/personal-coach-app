// Forge de bloc (maquette prototype/blocs.prototype.html, variante B · Courbe, retenue le 21/12).
// #blocs : bloc en cours (retouchable), courbe d'évolution, blocs passés.
// #blocs/preparer : bilan + proposition du coach, retouchable, puis validée.
// #blocs/retouche : retouche directe du bloc en cours (le coach est prévenu, trace gardée).
// #blocs/<label> : bloc passé, en lecture seule.
import { blockOverview, fromDraft, fromProposal, toSections, blockMarkdown, mergeMarkdown, weekForm, withWeeks,
  retoucheText, etapeLine, etapeReached, nextLabel, defaultForms, FORMS, FORM_LABEL, kg } from "../domain/block.js";
import { ddmm, longDate, localStamp } from "../domain/dates.js";
import { esc, flash, flashError, backButton, ICON } from "./common.js";
import { openAdjust } from "./adjust.js";

const ADJUST_BLOCK = ["Cible plus prudente", "Cible plus ambitieuse", "Plus de vitesse", "Plus de conditionnement", "Moins de jambes", "Plus de haut du corps", "Bloc plus court", "Une semaine allégée de plus"];

/** Champ vide : pas de valeur (NaN), surtout pas 0. */
const n = (v) => (String(v).trim() === "" ? NaN : Number(String(v).replace(",", ".")));
const shown = (v) => (v != null && v !== "" && Number.isFinite(Number(v)) ? kg(v) : "");
const etapeOK = (e) => !!e && !!e.exercise && Number.isFinite(e.start) && Number.isFinite(e.target);
const pctOf = (b, got) => (b.etape && got != null && b.etape.target !== b.etape.start ? Math.round(((got - b.etape.start) / (b.etape.target - b.etape.start)) * 100) : null);
const head = (title, eyebrow, back = "progres") => `<div class="top"><div>${backButton(back === "progres" ? "Progrès" : "Blocs", `data-nav="${back}"`)}<div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1></div></div>`;

async function load(ctx) {
  const [entries, summary] = await Promise.all([ctx.blocks(), ctx.summary().catch(() => ({}))]);
  return { entries, summary, o: blockOverview(entries, ctx.today) };
}

/** Carte « Préparer le bloc Bn » (Blocs, Aujourd'hui, Semaine). */
export function prepareCard(o, cls = "blocta") {
  const prev = o.current || o.past[0];
  return `<button class="${cls}" data-nav="blocs/preparer"><span>Préparer le bloc ${esc(o.nextLabel)}<small>${prev ? `le coach fait le bilan de ${esc(prev.label)} et propose la suite` : "le coach propose ton prochain bloc"}</small></span><span aria-hidden="true">${ICON.chev}</span></button>`;
}

function weeksRow(b, today) {
  const now = weekForm(b, today);
  return `<div class="weeks" style="--n:${b.weeks}">${b.semaines.map((f, i) => `<div class="${now && i === now.n - 1 ? "now" : now && i < now.n - 1 ? "past" : ""}"><b>S${i + 1}</b>${FORM_LABEL[f]}</div>`).join("")}</div>`;
}

function curCard(b, summary, today) {
  const got = etapeReached(b, summary);
  const p = pctOf(b, got);
  const wk = weekForm(b, today);
  const status = wk ? `S${wk.n}/${b.weeks} · ${ddmm(b.start)} → ${ddmm(b.end)}` : `démarre le ${ddmm(b.start)}`;
  const etape = b.etape ? `<div class="k">Étape</div><div class="step"><b>${esc(b.etape.exercise)}</b><span class="num">${kg(got ?? b.etape.start)}<small> / ${kg(b.etape.target)} kg</small></span></div><div class="bar"><i style="width:${Math.max(0, Math.min(100, p ?? 0))}%"></i></div>` : `<div class="k">Étape</div><p class="none">Pas d'étape chiffrée : ajoute-la en retouchant le bloc.</p>`;
  const objs = b.objectifs.length ? `<div class="k">Objectifs</div><ul class="objl">${b.objectifs.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>` : "";
  const last = b.retouches.at(-1);
  return `<section class="cur"><div class="hd"><b>Bloc ${esc(b.label)} · ${wk ? "en cours" : "à venir"}</b><span>${status}</span></div>${etape}${objs}
    <div class="k">Semaines</div>${weeksRow(b, today)}
    <div class="acts"><button data-nav="blocs/retouche/${esc(b.label)}">Retoucher</button></div>
    ${last ? `<div class="trace">${b.retouches.length} retouche${b.retouches.length > 1 ? "s" : ""} · dernière le ${ddmm(last.at)}</div>` : ""}</section>`;
}

function chart(blocks, summary) {
  const pts = blocks.map((b) => ({ b, p: pctOf(b, etapeReached(b, summary)) })).filter((x) => x.p != null).slice(-6);
  if (pts.length < 2) return `<div class="card"><p class="help" style="margin:0">La courbe apparaît dès deux blocs avec une étape chiffrée.</p></div>`;
  const W = 340, H = 150, top = 18, base = H - 34, maxP = 130, bw = Math.min(46, (W - 40) / pts.length - 10);
  const y = (p) => base - (Math.max(4, Math.min(p, maxP)) / maxP) * (base - top);
  const x = (i) => 30 + (i * (W - 60)) / (pts.length - 1);
  const bars = pts.map(({ b, p }, i) => {
    const live = i === pts.length - 1 && b.end >= blocks.today;
    return `<rect x="${x(i) - bw / 2}" y="${y(p)}" width="${bw}" height="${base - y(p)}" rx="8" fill="var(--accent)" fill-opacity="${live ? 0.35 : (0.45 + (0.55 * (i + 1)) / pts.length).toFixed(2)}"${live ? ' stroke="var(--accent)" stroke-dasharray="3 3"' : ""}/>
      <text x="${x(i)}" y="${y(p) - 5}" text-anchor="middle" font-size="11.5" font-weight="600" font-family="ui-monospace,monospace" fill="currentColor">${p} %</text>
      <text x="${x(i)}" y="${base + 14}" text-anchor="middle" font-size="11" font-family="ui-monospace,monospace" fill="currentColor">${esc(b.label)}</text>
      <text x="${x(i)}" y="${base + 27}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".55">${esc(b.etape.exercise.slice(0, 12))}</text>`;
  }).join("");
  return `<div class="card chart"><svg viewBox="0 0 ${W} ${H}"><line x1="4" x2="${W - 4}" y1="${y(100)}" y2="${y(100)}" stroke="var(--muted)" stroke-dasharray="3 5"/><text x="${W - 4}" y="${y(100) - 4}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".55">cible</text>${bars}</svg>
    <p class="help">Part de l'étape atteinte dans chaque bloc (100 % = cible). L'exercice de l'étape peut changer d'un bloc à l'autre.</p></div>`;
}

const badge = (p) => (p == null ? "" : p >= 100 ? '<span class="badge ok">atteinte</span>' : p >= 70 ? '<span class="badge mid">presque</span>' : '<span class="badge ko">manquée</span>');

function home({ o, summary }, today) {
  const active = o.current || o.upcoming;
  const all = [...o.past.slice().reverse(), ...(o.current ? [o.current] : [])];
  all.today = today;
  const rows = o.past.map((b) => {
    const got = etapeReached(b, summary);
    return `<button class="rowx" data-nav="blocs/${esc(b.label)}"><span class="t">Bloc ${esc(b.label)} ${badge(pctOf(b, got))}<small>${b.etape ? `${esc(b.etape.exercise)} · ` : ""}${ddmm(b.start)} → ${ddmm(b.end)}</small></span><span class="k num">${got != null ? `${kg(got)} kg` : "—"}</span><span class="chev">${ICON.chev}</span></button>`;
  }).join("");
  return head("Blocs", "Progrès") + `<p class="lede">Le bloc en cours, modifiable à tout moment, et ton évolution d'un bloc à l'autre.</p>
    ${active ? curCard(active, summary, today) : `<div class="pad"><div class="card"><b>Pas de bloc en cours.</b><p class="help">Prépare le suivant avec le coach.</p></div></div>`}
    ${o.current && o.upcoming ? `<button class="rowx upnext" data-nav="blocs/retouche/${esc(o.upcoming.label)}"><span class="t">Bloc ${esc(o.upcoming.label)} validé<small>démarre le ${ddmm(o.upcoming.start)} · touche pour le retoucher</small></span><span class="k"></span><span class="chev">${ICON.chev}</span></button>` : ""}
    ${o.prepare ? prepareCard(o) : ""}
    <div class="sec">Ton évolution <small>étape atteinte, bloc par bloc</small></div><div class="pad">${chart(all, summary)}</div>
    ${rows ? `<div class="sec">Blocs précédents</div><div class="rows">${rows}</div>` : ""}`;
}

async function pastPage(ctx, { o, summary }, label) {
  const b = o.past.find((x) => x.label === label) || [o.current, o.upcoming].find((x) => x && x.label === label);
  if (!b) return head(`Bloc ${label}`, "Bloc", "blocs") + `<div class="pad"><p class="help">Bloc introuvable.</p></div>`;
  const coach = await ctx.repo.blockCoach(nextLabel(label)).catch(() => null);
  const bilan = coach && coach.bilan;
  const got = etapeReached(b, summary);
  const objectives = (((summary.block_progress || {})[label] || {}).objectives || []).filter((x) => !(x.kind === "lift" && b.etape && x.exercise === b.etape.exercise));
  const objRows = (objectives.length ? objectives.map((x) => [x.text, x.kind === "lift" ? `${kg(x.current)} / ${kg(x.target)} kg` : x.kind === "frequency" ? `${x.weeks_met}/${x.weeks_complete} sem.` : ""]) : b.objectifs.map((t) => [t, ""]))
    .map(([t, k]) => `<div class="rowx static"><span class="t">${esc(t)}</span><span class="k num">${esc(k)}</span></div>`).join("");
  const bil = bilan ? [["Étape", bilan.etape], ["Ce qui a marché", bilan.marche], ["Ce qui a coincé", bilan.coince], ["Ressentis", bilan.ressentis], ["Pour la suite", bilan.suite]]
    .filter(([, t]) => t).map(([k, t]) => `<p><b>${k}.</b> ${esc(t)}</p>`).join("") : `<p class="help" style="margin:0">Pas de bilan du coach enregistré pour ce bloc.</p>`;
  return head(`Bloc ${b.label}`, `Bloc terminé · ${ddmm(b.start)} → ${ddmm(b.end)}`, "blocs") + `<div class="pad">
    ${b.etape ? `<div class="card"><div class="eyebrow">Étape · ${esc(b.etape.exercise)}</div><div class="res">
      <div><div class="k">Visée</div><div class="v num">${kg(b.etape.target)}<small> kg</small></div></div>
      <div><div class="k">Atteinte</div><div class="v num">${got != null ? kg(got) : "—"}<small> kg</small></div></div>
      <div><div class="k">Départ</div><div class="v num">${kg(b.etape.start)}<small> kg</small></div></div>
      <div><div class="k">Test</div><div class="v t">${esc(b.test || "—")}</div></div></div></div>` : ""}</div>
    <div class="sec">Bilan du coach</div><div class="pad"><div class="card bilan">${bil}</div></div>
    ${objRows ? `<div class="sec">Objectifs du bloc</div><div class="rows">${objRows}</div>` : ""}
    ${b.retouches.length ? `<div class="sec">Retouches</div><div class="hist">${b.retouches.map((r) => `<div><b>${ddmm(r.at)}</b> · ${esc(r.text)}</div>`).join("")}</div>` : ""}
    <p class="note">Lecture seule : un bloc terminé ne se retouche plus.</p>`;
}

/* ---------- Formulaire (préparer / retoucher) ---------- */
let F = null;
const newForm = (x) => ({ ...x, fresh: { objectifs: "", genes: "" } });
/** Un objectif ou une gêne écrits mais pas « ajoutés » comptent quand même. */
function takeFresh() {
  for (const k of ["objectifs", "genes"]) {
    const v = F.fresh[k].trim();
    if (v && !(k === "objectifs" && F.b.objectifs.length >= 2)) { F.b[k].push(v); F.fresh[k] = ""; }
  }
}

function form(today) {
  const b = F.b, wk = F.isNext ? null : weekForm(b, today);
  const nowIdx = wk ? wk.n - 1 : -1;
  const e = b.etape || { exercise: "", start: "", target: "" };
  const intro = F.isNext ? coachIntro() : `<div class="coach"><span class="av">C</span><p>Ce que tu changes s'applique tout de suite et dès la prochaine Forge de la semaine. Le coach est prévenu et te dit si quelque chose coince.</p></div>`;
  return head(F.isNext ? `Bloc ${b.label}` : `Retoucher ${b.label}`, F.isNext ? `Forge de bloc · début ${longDate(b.start)}` : wk ? `Bloc ${b.label} en cours · S${wk.n}/${b.weeks}` : `Bloc ${b.label} à venir`, "blocs") + intro + `
    <div class="sec">Durée</div>
    <div class="field"><div class="chips">${[3, 4, 5, 6].map((w) => `<button class="${b.weeks === w ? "on" : ""}" data-weeks="${w}" ${w <= nowIdx ? "disabled" : ""}>${w} sem.</button>`).join("")}</div><div class="help">Du ${ddmm(b.start)} au ${ddmm(b.end)}.</div></div>
    <div class="sec">Étape <small>une seule, chiffrée</small></div>
    <div class="field"><input class="ex" data-f="exercise" value="${esc(e.exercise)}" placeholder="Exercice (ex. Back Squat)">
      <div class="stepf"><label>Départ<input class="v num" data-f="start" inputmode="decimal" value="${esc(shown(e.start))}"></label><span class="arr">→</span><label>Cible<input class="v num" data-f="target" inputmode="decimal" value="${esc(shown(e.target))}"></label><span class="u">kg</span></div>
      <div class="help">C'est elle qui s'affiche sur le cadran d'Aujourd'hui.</div></div>
    <div class="sec">Objectifs secondaires <small>${b.objectifs.length > 2 ? `${b.objectifs.length} · ancien bloc` : `${b.objectifs.length}/2`}</small></div>
    <div class="field">${b.objectifs.map((o, i) => `<div class="ob"><span>${esc(o)}</span><button data-rm="objectifs" data-i="${i}" aria-label="Retirer">×</button></div>`).join("")}
      ${b.objectifs.length < 2 ? `<div class="addrow"><input data-new="objectifs" value="${esc(F.fresh.objectifs)}" placeholder="Ex. Sprint 10 m sous 1,80 s"><button data-add="objectifs">Ajouter</button></div>` : `<p class="help">Deux au plus : retire-en un pour en ajouter.</p>`}</div>
    <div class="sec">Gênes à ménager</div>
    <div class="field">${b.genes.map((g, i) => `<div class="ob"><span>${esc(g)}</span><button data-rm="genes" data-i="${i}" aria-label="Retirer">×</button></div>`).join("")}
      <div class="addrow"><input data-new="genes" value="${esc(F.fresh.genes)}" placeholder="Ex. Lombaires : pas de flexion chargée"><button data-add="genes">Ajouter</button></div></div>
    <div class="sec">Forme des semaines <small>touche pour changer</small></div>
    <div class="field"><div class="wf" style="--n:${b.weeks}">${b.semaines.map((f, i) => `<button class="${f}${i < nowIdx ? " past" : ""}" data-wf="${i}" ${i < nowIdx ? "disabled" : ""}><b>S${i + 1}</b>${FORM_LABEL[f]}</button>`).join("")}</div>
      <div class="help">La Forge de la semaine s'appuie dessus : une semaine allégée baisse le volume, une semaine test place le test.</div></div>
    <div class="sec">Test de fin de bloc</div>
    <div class="field"><input data-f="test" value="${esc(b.test)}" placeholder="Ex. Back Squat 3RM, fin de S4"></div>
    ${F.isNext ? `<button class="adjbtn" data-refine><span aria-hidden="true">${ICON.pen}</span><span><b>Retoucher avec le coach</b><small>il refait sa proposition et garde ce que tu as changé ici</small></span></button>`
      : b.retouches.length ? `<div class="sec">Retouches</div><div class="hist">${b.retouches.map((r) => `<div><b>${ddmm(r.at)}</b> · ${esc(r.text)}</div>`).join("")}</div>` : ""}
    <div class="foot"><button class="sec2" data-nav="blocs">Annuler</button><button class="main" data-save>${F.isNext ? `Valider le bloc ${esc(b.label)}` : "Enregistrer"}</button></div>`;
}

function coachIntro() {
  const c = F.coach;
  const bil = c && c.bilan;
  const msg = c && c.proposal ? (c.proposal.why || (c.messages || []).at(-1)?.text || "") : "Proposition remplie à partir du bloc en cours : ajuste-la, ou demande au coach.";
  const items = bil ? [["Étape", bil.etape], ["A marché", bil.marche], ["A coincé", bil.coince], ["Ressentis", bil.ressentis]].filter(([, t]) => t).map(([k, t]) => `<li><b>${k} :</b> ${esc(t)}</li>`).join("") : "";
  return `<div class="coach"><span class="av">C</span><div><p>${esc(msg)}</p>${items ? `<ul>${items}</ul>` : ""}</div></div>`;
}

function waitPage(o, prev, sent) {
  return head(`Bloc ${o.nextLabel}`, `Forge de bloc · début ${longDate(o.nextStart)}`, "blocs") + (sent
    ? `<div class="coach"><span class="av">C</span><p>Je prépare le bilan de ${esc(prev ? prev.label : "ton dernier bloc")} et ma proposition pour ${esc(o.nextLabel)}. Tu reçois une notification dès qu'elle est prête.</p></div>
       <div class="pad"><button class="ghost" data-self>Remplir moi-même en attendant</button></div>`
    : `<div class="coach"><span class="av">C</span><p>Je fais d'abord le bilan de ${esc(prev ? prev.label : "ton dernier bloc")}, puis je te propose ${esc(o.nextLabel)} : une étape chiffrée, deux objectifs au plus, la forme de chaque semaine et un test. Tu retouches ensuite ce que tu veux.</p></div>
       <div class="pad"><button class="main wide" data-request>Demander la proposition au coach</button><button class="ghost" data-consigne>Avec une consigne d'abord</button><button class="ghost" data-self>Remplir moi-même</button></div>`);
}

function requestText(o, prev, consigne, current) {
  const base = current
    ? `[Forge bloc ${o.nextLabel}] Refais ta proposition pour ${o.nextLabel} avec ma consigne : ${consigne}. Garde ce que j'ai déjà changé : ${summaryLine(current)}.`
    : `[Forge bloc ${o.nextLabel}] Prépare le bloc ${o.nextLabel} (début ${longDate(o.nextStart)}). Fais d'abord le bilan de ${prev ? prev.label : "mon dernier bloc"}, puis une proposition structurée (\`bilan\` et \`proposal\`) : durée, UNE étape chiffrée, au plus 2 objectifs secondaires, gênes à ménager, forme de chaque semaine, test de fin de bloc.${consigne ? ` Consigne : ${consigne}` : ""}`;
  return base;
}
const summaryLine = (b) => [`${b.weeks} semaines`, etapeOK(b.etape) && etapeLine(b.etape), ...b.objectifs, ...b.genes.map((g) => `gêne : ${g}`), `semaines : ${b.semaines.map((f, i) => `S${i + 1} ${FORM_LABEL[f].toLowerCase()}`).join(", ")}`, b.test && `test : ${b.test}`].filter(Boolean).join(" ; ");

function selfProposal(o, summary) {
  const prev = o.current || o.past[0];
  const got = prev ? etapeReached(prev, summary) : null;
  const etape = prev && prev.etape ? { exercise: prev.etape.exercise, start: got ?? prev.etape.start, target: (got ?? prev.etape.start) + 7.5 } : null;
  return fromProposal(o.nextLabel, o.nextStart, { weeks: 4, etape, objectifs: [], genes: prev ? prev.genes : [], semaines: defaultForms(4), test: etape ? `${etape.exercise} 3RM, fin de S4` : "" });
}

const proposalFresh = (draft, coach) => coach && coach.proposal && (!draft || !draft.requested_at || new Date(coach.updated_at) >= new Date(draft.requested_at));

export async function render(view, ctx, params) {
  const [sub, subLabel] = params;
  const d = await load(ctx);
  if (view.stale) return;
  const { o } = d;
  const prev = o.current || o.past[0];
  const paint = (html) => { view.innerHTML = html; };

  if (sub === "retouche") {
    const b = [o.current, o.upcoming].find((x) => x && (!subLabel || x.label === subLabel));
    if (!b) { location.hash = "blocs"; return; }
    if (!F || F.isNext || F.b.label !== b.label) F = newForm({ isNext: false, b: structuredClone(b), before: b });
    paint(form(ctx.today));
  } else if (sub === "preparer") {
    if (o.upcoming) { flash(`Bloc ${o.upcoming.label} déjà validé : retouche-le depuis Blocs.`); location.hash = "blocs"; return; }
    const entry = d.entries.find((e) => e.label === o.nextLabel);
    const draft = entry && entry.draft;
    const coach = await ctx.repo.blockCoach(o.nextLabel).catch(() => null);
    if (!F || !F.isNext || F.b.label !== o.nextLabel) F = null;
    if (!F && proposalFresh(draft, coach)) F = newForm({ isNext: true, coach, b: fromProposal(o.nextLabel, o.nextStart, coach.proposal) });
    if (F) paint(form(ctx.today));
    else paint(waitPage(o, prev, !!(draft && draft.requested_at)));
  } else if (sub) {
    paint(await pastPage(ctx, d, sub));
  } else {
    F = null;
    paint(home(d, ctx.today));
  }

  const stamp = () => localStamp();
  view.oninput = (ev) => {
    const el = ev.target;
    if (F && el.dataset.new) { F.fresh[el.dataset.new] = el.value; return; }
    if (!F || !el.dataset.f) return;
    const f = el.dataset.f;
    if (f === "test") { F.b.test = el.value.trim(); return; }
    F.b.etape = { ...(F.b.etape || { exercise: "", start: NaN, target: NaN }) };
    F.b.etape[f] = f === "exercise" ? el.value.trim() : n(el.value);
  };
  view.onclick = async (ev) => {
    const el = ev.target.closest("button");
    if (!el || el.disabled) return;
    if (el.dataset.self !== undefined) { F = newForm({ isNext: true, coach: null, b: selfProposal(o, d.summary) }); return paint(form(ctx.today)); }
    const request = async (consigne) => {
      const text = requestText(o, prev, consigne), at = stamp();
      {
        await ctx.repo.saveBlockDraft(o.nextLabel, `Sillage : demande du bloc ${o.nextLabel}`, (dr) => ({ ...dr, label: o.nextLabel,
          sections: { ...(dr.sections || {}), debut: o.nextStart, duree_semaines: (dr.sections || {}).duree_semaines || 4 },
          status: "brouillon", requested_at: at, messages: [...(dr.messages || []), { role: "aubin", text, at }], updated_at: at }));
        await ctx.repo.postMessage(text, at);
      }
      ctx.invalidate("blocks", "conversation");
      flash("Demande envoyée au coach.");
      return render(view, ctx, params);
    };
    if (el.dataset.request !== undefined) {
      el.disabled = true;
      try { return await request(""); } catch (err) { el.disabled = false; return flashError(err, "Pas envoyé"); }
    }
    if (el.dataset.consigne !== undefined) {
      return openAdjust({ title: `Consigne pour ${o.nextLabel}`, lede: "Le coach en tient compte dans son bilan et sa proposition.", chips: ADJUST_BLOCK, placeholder: "Ex. : vise plutôt 110 kg, et allège la semaine du match du 10/01.", send: "Demander la proposition", onSend: request });
    }
    if (!F) return;
    const b = F.b;
    if (el.dataset.weeks) { F.b = withWeeks(b, Number(el.dataset.weeks)); return paint(form(ctx.today)); }
    if (el.dataset.rm) { b[el.dataset.rm].splice(Number(el.dataset.i), 1); return paint(form(ctx.today)); }
    if (el.dataset.add) {
      if (!F.fresh[el.dataset.add].trim()) return;
      takeFresh();
      return paint(form(ctx.today));
    }
    if (el.dataset.wf) { const i = Number(el.dataset.wf); b.semaines[i] = FORMS[(FORMS.indexOf(b.semaines[i]) + 1) % FORMS.length]; return paint(form(ctx.today)); }
    if (el.dataset.refine !== undefined) {
      return openAdjust({ title: `Retoucher ${b.label} avec le coach`, lede: "Choisis ce que tu veux revoir ; ce que tu as déjà changé dans le formulaire est gardé.",
        targets: ["Durée", "Étape", "Objectifs", "Gênes", "Forme des semaines", "Test"], chips: ADJUST_BLOCK, placeholder: "Ex. : vise plutôt 110 kg, et allège la semaine du match du 10/01.", send: "Envoyer au coach", onSend: async (consigne) => {
      const text = requestText(o, prev, consigne, b), at = stamp();
      {
        await ctx.repo.saveBlockDraft(b.label, `Sillage : consigne pour le bloc ${b.label}`, (dr) => ({ ...dr, label: b.label, sections: { ...(dr.sections || {}), ...toSections(b) },
          status: "brouillon", requested_at: at, messages: [...(dr.messages || []), { role: "aubin", text, at }], updated_at: at }));
        await ctx.repo.postMessage(text, at);
      }
      F = null;
      ctx.invalidate("blocks", "conversation");
      flash("Consigne envoyée : le coach refait sa proposition.");
      return render(view, ctx, params);
      } });
    }
    if (el.dataset.save !== undefined) {
      takeFresh();
      if (!etapeOK(b.etape)) return flash("Il faut une étape chiffrée : exercice, départ et cible.", { warn: true });
      el.disabled = true;
      const at = stamp();
      try {
        if (F.isNext) {
          await ctx.repo.saveBlockDraft(b.label, `Forge de bloc : ${b.label} validé`, (dr) => ({ ...dr, label: b.label, sections: { ...(dr.sections || {}), ...toSections(b) }, status: "valide", validated_at: at, updated_at: at }));
          await ctx.repo.writeBlockMarkdown(b.label, () => blockMarkdown(b), `Forge de bloc : ${b.label} créé`);
          flash(`Bloc ${b.label} validé : il démarre le ${ddmm(b.start)}. La Forge de la semaine s'appuie dessus.`, { ms: 4500 });
        } else {
          const text = retoucheText(F.before, b);
          if (!text) { el.disabled = false; return flash("Rien n'a changé."); }
          b.retouches = [...b.retouches, { at: ctx.today, text }];
          await ctx.repo.saveBlockDraft(b.label, `Sillage : bloc ${b.label} retouché`, (dr) => ({ ...dr, label: b.label, sections: { ...(dr.sections || {}), ...toSections(b) }, updated_at: at }));
          await ctx.repo.writeBlockMarkdown(b.label, (old) => (old ? mergeMarkdown(old, blockMarkdown(b)) : blockMarkdown(b)), `Sillage : bloc ${b.label} retouché`);
          await ctx.repo.postMessage(`[Bloc ${b.label} retouché] ${text}`, at).catch(() => null);
          flash(`Bloc ${b.label} mis à jour. Le coach est prévenu ; la prochaine Forge en tient compte.`, { ms: 4500 });
        }
      } catch (err) { el.disabled = false; return flashError(err, "Pas enregistré"); }
      F = null;
      ctx.invalidate("blocks", "conversation");
      if (location.hash === "#blocs") render(view, ctx, []); else location.hash = "blocs";
    }
  };
}
