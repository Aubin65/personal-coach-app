// Progrès « A · Sommaire » enrichi des progrès récents de C (VERDICTS 4).
// #progres : étape, force (mouvements de référence), sections.
// #progres/ex/<nom>, #progres/sec/<id>, #progres/force, #progres/reglages.
import { liftTrend, best4RM, recoveryRow, bodyRow, healthRow } from "../domain/progress.js";
import { addDays, ddmm, dayShort } from "../domain/dates.js";
import { currentBlock, blockLabel, liftProgress } from "../domain/today.js";
import { esc, kg, flash, flashError, backButton, ICON } from "./common.js";
import { pushState, enablePush, disablePush } from "../data/push.js";

const REFS = [
  ["back_squat", "Back Squat", "four_rm_kg"],
  ["bench", "Bench", "four_rm_kg"],
  ["trap_bar_deadlift", "Trap Bar Deadlift", "four_rm_kg"],
  ["strict_press", "Strict Press", "four_rm_kg"],
  ["chin_up", "Chin-ups lestés", "added_four_rm_kg"],
];
const RANGES = [["bloc", "Bloc"], ["3m", "3 mois"], ["saison", "Saison"]];
let range = "bloc";

const head = (title, eyebrow, back) => `<div class="top"><div>${back ? backButton(back === "progres" ? "Progrès" : "Retour", `data-nav="${back}"`) : ""}<div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(title)}</h1></div>${back ? "" : `<button class="icon" data-nav="progres/reglages" aria-label="Réglages">${ICON.gear}</button>`}</div>`;
const recentHTML = (r) => r.map(({ dir, text }) => `<span class="recent ${dir === "warn" ? "down" : dir}"><b>${dir === "up" ? "↑" : dir === "down" ? "↓" : dir === "warn" ? "!" : "="}</b>${esc(text)}</span>`).join("");
const pct = (a, b) => Math.max(0, Math.min(100, Math.round((a / b) * 100)));
const loadsOf = (e) => String(e.load ?? "").split("-").map((x) => parseFloat(String(x).replace(",", "."))).filter(Number.isFinite);
const bestLoad = (e) => { const l = loadsOf(e); return l.length ? Math.max(...l) : null; };

function etapeCard(block, summary, today) {
  if (!block) return `<div class="card etape"><div class="eyebrow">Étape</div><h2>Pas de bloc en cours</h2><div class="more">Voir les blocs ${ICON.chev}</div></div>`;
  const hist = summary.exercise_history || {};
  const rows = (block.objectives || []).map((o) => {
    const text = o.text.split(" (")[0];
    if (o.kind === "lift" && o.target) {
      const { current: cur, pct: p } = liftProgress(o, hist, block.start);
      return `<div class="jal"><span>${esc(o.exercise)} à ${kg(o.target)} kg</span><b class="${p >= 100 ? "ok" : ""}">${p >= 100 ? `✓ ${kg(cur)} kg` : `${kg(cur)} / ${kg(o.target)} kg`}</b><div class="bar"><i style="width:${p}%"></i></div></div>`;
    }
    return `<div class="jal"><span>${esc(text)}</span></div>`;
  }).join("");
  const weekTxt = block.week && today <= block.end ? `S${block.week}/${block.weeks} · fin ${ddmm(block.end)}` : `fin ${ddmm(block.end)}`;
  return `<div class="card etape"><div class="eyebrow">Étape · bloc ${esc(block.label)}</div><h2>${today > block.end ? "Bloc terminé" : block.week === block.weeks ? "Dernière semaine du bloc" : `Semaine ${block.week || "—"} du bloc`} <small>${weekTxt}</small></h2>${rows}<div class="more">Retoucher le bloc, voir les précédents ${ICON.chev}</div></div>`;
}

function refRows(summary, targets, today) {
  const hist = summary.exercise_history || {};
  return REFS.map(([key, name, kind]) => {
    const h = hist[name] || [];
    const t = liftTrend(h, today);
    const target = (targets[kind] || {})[key];
    return { key, name, target, rm: best4RM(h, today), ...t };
  });
}

function rugbyRow(fixtures) {
  const played = fixtures.filter((f) => f.performance && f.performance.status !== "pas_joue").sort((a, b) => a.date.localeCompare(b.date));
  const last = played[played.length - 1];
  const souffle = played.map((f) => f.performance.feel && f.performance.feel.souffle).filter((x) => x != null);
  const recent = [];
  if (souffle.length >= 2) {
    const a = souffle[souffle.length - 2], b = souffle[souffle.length - 1];
    recent.push({ dir: b > a ? "up" : b < a ? "down" : "flat", text: `Souffle ${a} → ${b}/5 sur les deux derniers matchs` });
  } else if (last) recent.push({ dir: "flat", text: `Dernier match : ${last.opponent}` });
  return { key: souffle.length ? `${souffle[souffle.length - 1]}/5` : last ? "—" : "—", keySub: last ? `souffle · ${last.opponent}` : "pas de match noté", tone: "", recent };
}
function testsRow(summary) {
  const sh = (summary.exercise_history || {})["Test de Shirado"] || [];
  const last = sh[sh.length - 1];
  return { key: last ? ddmm(last.date) : "—", keySub: "Shirado · dernier test", tone: "", recent: last ? [{ dir: "flat", text: `${sh.length} test${sh.length > 1 ? "s" : ""} de Shirado notés` }] : [] };
}
function historyRow(summary, block) {
  const dates = new Set();
  for (const h of Object.values(summary.exercise_history || {})) for (const e of h) if (block && e.date >= block.start) dates.add(e.date);
  const n = Object.keys(summary.block_progress || {}).length;
  return { key: block ? block.label : "—", keySub: block ? `depuis le ${ddmm(block.start)}` : `${n} bloc${n > 1 ? "s" : ""}`, tone: "", recent: [{ dir: "flat", text: `${dates.size} séance${dates.size > 1 ? "s" : ""} dans le bloc ${block ? block.label : ""}` }] };
}

async function data(ctx) {
  const [summary, targets, alerts, fixtures] = await Promise.all([ctx.summary(), ctx.strengthTargets(), ctx.alerts().catch(() => []), ctx.fixtures().catch(() => [])]);
  const block = currentBlock(summary, ctx.today);
  return { summary, targets, alerts: Array.isArray(alerts) ? alerts : [], fixtures, block };
}

function home(d, today) {
  const refs = refRows(d.summary, d.targets, today);
  const squat = refs[0];
  const rows = [
    ["recup", "Récupération", recoveryRow(d.summary)],
    ["corps", "Corps", bodyRow(d.summary)],
    ["rugby", "Rugby", rugbyRow(d.fixtures)],
    ["tests", "Tests", testsRow(d.summary)],
    ["sante", "Santé", healthRow(d.summary, d.alerts, today)],
    ["histo", "Historique", historyRow(d.summary, d.block)],
  ];
  const refHTML = refs.map((e) => `<button class="refrow" data-nav="progres/ex/${encodeURIComponent(e.name)}"><span>${esc(e.name)}<small>${esc(e.last)}</small></span><span class="tr ${e.dir}">${e.dir === "up" ? "↑ " : ""}${esc(e.trend)}<small>${esc(e.sub)}</small></span></button>`).join("");
  const force = `<div class="rowx static"><button class="t" data-nav="progres/force" style="text-align:left">Force<small>${squat.rm ? `4RM squat ${kg(squat.rm)} kg` : "4RM squat —"}${squat.target ? ` · cible ${squat.target}` : ""}</small></button><span class="k num">${squat.rm ? `${kg(squat.rm)} kg` : "—"}<small>squat 4RM</small></span><button class="chev" data-nav="progres/force" aria-label="Force, le détail">${ICON.chev}</button></div><div class="refs">${refHTML}</div>`;
  return head("Progrès", d.block ? blockLabel(d.block, today) : "Progrès") + `<div class="pad"><div class="etape-link" data-nav="blocs" role="button">${etapeCard(d.block, d.summary, today)}</div></div><div class="sec">Sections</div>
    <div class="rows">${force}${rows.map(([id, t, r]) => `<button class="rowx" data-nav="${id === "histo" ? "blocs" : `progres/sec/${id}`}"><span class="t">${t}${recentHTML(r.recent)}</span><span class="k num ${r.tone}">${esc(r.key)}<small>${esc(r.keySub)}</small></span><span class="chev">${ICON.chev}</span></button>`).join("")}</div>
    <p class="help" style="margin:8px 18px 0">Progrès récents : sur les trois dernières semaines.</p>`;
}

function chart(points, target) {
  if (points.length < 2) return `<p class="help">Pas assez de séances sur cette période pour une courbe.</p>`;
  const W = 340, H = 150, P = 26;
  const vals = points.map((p) => p[1]).concat(target ? [target] : []);
  const min = Math.floor((Math.min(...vals) - 5) / 10) * 10, max = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
  const n = points.length;
  const X = (i) => P + (i / (n - 1)) * (W - P - 20), Y = (v) => H - 18 - ((v - min) / (max - min)) * (H - 30);
  const grid = [min, (min + max) / 2, max].map((v) => `<line x1="${P}" x2="${W}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--rule)"/><text x="0" y="${Y(v) + 4}" font-size="10" fill="var(--muted)" font-family="ui-monospace,monospace">${Math.round(v)}</text>`).join("");
  const tl = target ? `<line x1="${P}" x2="${W}" y1="${Y(target)}" y2="${Y(target)}" stroke="var(--accent)" stroke-dasharray="4 4"/><text x="${W - 4}" y="${Y(target) - 5}" font-size="10.5" fill="var(--accent)" text-anchor="end" font-family="system-ui,sans-serif" font-weight="600">cible ${target} kg</text>` : "";
  const step = Math.ceil(n / 6);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">${grid}${tl}
    <polyline fill="none" stroke="var(--ink)" stroke-width="2.5" stroke-linejoin="round" points="${points.map(([, v], i) => `${X(i)},${Y(v)}`).join(" ")}"/>
    ${points.map(([d, v], i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" fill="var(--card)" stroke="var(--ink)" stroke-width="2"/>${i % step === 0 || i === n - 1 ? `<text x="${X(i)}" y="${H - 3}" font-size="9.5" fill="var(--muted)" text-anchor="middle" font-family="ui-monospace,monospace">${ddmm(d)}</text>` : ""}`).join("")}</svg>`;
}

function exPage(d, name, today) {
  const h = (d.summary.exercise_history || {})[name] || [];
  const ref = REFS.find((r) => r[1] === name);
  const target = ref ? (d.targets[ref[2]] || {})[ref[0]] : null;
  const from = range === "bloc" && d.block ? d.block.start : range === "3m" ? addDays(today, -91) : "0000";
  const pts = h.filter((e) => e.date >= from).map((e) => [e.date, bestLoad(e)]).filter(([, v]) => v != null);
  const rm = best4RM(h, today);
  const t = liftTrend(h, today);
  const last = h.slice(-5).reverse().map((e) => `<div><span>${dayShort(e.date)} ${ddmm(e.date)}</span><span>${esc(e.sets)} × ${esc(e.reps)}${e.load ? ` · ${esc(String(e.load).replace(/\./g, ","))} kg` : ""}${e.rir ? ` · RIR ${esc(e.rir)}` : ""}</span></div>`).join("");
  return head(name, ref ? "Mouvement de référence" : "Exercice", "progres") + `<div class="pad">
    ${pts.length || rm ? `<div class="card"><div class="eyebrow">${rm ? "4RM estimé · 8 semaines" : "Dernière fois"}</div><div class="big num">${rm ? `${kg(rm)} kg` : esc(t.last)}${target ? `<small>/ ${target} kg visés</small>` : ""}</div>
      ${target && rm ? `<div class="bar" style="margin-top:10px"><i style="width:${pct(rm, target)}%"></i></div><div class="sub">${pct(rm, target)} % de la cible · dernière fois ${esc(t.last)}</div>` : `<div class="sub">${esc(t.trend)} ${esc(t.sub)}</div>`}
      <div class="seg">${RANGES.map(([k, l]) => `<button class="${range === k ? "on" : ""}" data-range="${k}">${l}</button>`).join("")}</div>
      ${chart(pts, target)}<p class="help">Meilleure charge de chaque séance.</p></div>` : ""}
    <div class="card"><div class="eyebrow">Dernières séances</div><div class="hist">${last || `<div><span>Pas encore fait</span><span></span></div>`}</div></div>
    <button class="openchat" data-ask="${esc(name)}">Demander au coach</button></div>`;
}

function forcePage(d, today) {
  const refs = refRows(d.summary, d.targets, today);
  return head("Force", "Trajectoire", "progres") + `<div class="rows">${refs.map((e) => `<button class="exr" data-nav="progres/ex/${encodeURIComponent(e.name)}"><span class="t">${esc(e.name)}<small>${esc(e.last)}</small></span><span class="tr ${e.dir}">${e.rm && e.target ? `${kg(e.rm)} / ${e.target}` : e.target ? `— / ${e.target}` : "—"}<small>${e.rm && e.target ? `${pct(e.rm, e.target)} %` : "4RM visé"}</small></span></button>`).join("")}</div>
    <p class="help" style="margin:10px 18px">4RM : meilleure charge tenue 4 fois sur 8 semaines. Tractions : lest ajouté.${d.targets.set_on ? ` Cibles fixées le ${ddmm(d.targets.set_on)}.` : ""}</p>`;
}

function secPage(d, id, today) {
  const s = d.summary;
  const r1 = (a, b) => `<div><span>${esc(a)}</span><small>${esc(b)}</small></div>`;
  const dec = (v, n = 1) => (v == null ? "—" : (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ","));
  let title = "", rows = [];
  if (id === "recup") {
    title = "Récupération";
    const rec = (s.recovery_recent && s.recovery_recent.history) || [];
    const hrv = [...rec].reverse().find((x) => x.hrv_ms != null);
    rows = [r1("Charge aiguë : chronique", `${dec(s.workload && s.workload.ratio, 2)} · ${(s.workload && s.workload.zone || "").replace("_", "-")}`),
      r1("Sommeil, 7 jours", `${dec(s.sleep_recent && s.sleep_recent.avg_7d)} h en moyenne`),
      r1("7 jours d'avant", `${dec(s.sleep_recent && s.sleep_recent.avg_prior_7d)} h`),
      hrv ? r1(`VFC du ${ddmm(hrv.date)}`, `${Math.round(hrv.hrv_ms)} ms`) : "",
      s.readiness ? r1("Forme du jour", `${s.readiness.score}/100`) : ""];
  } else if (id === "corps") {
    title = "Corps";
    const ib = (s.inbody && s.inbody.scans) || [];
    const last = ib[ib.length - 1];
    rows = [r1("Poids", `${dec(s.bodyweight_progress && s.bodyweight_progress.current_kg)} kg`),
      s.bodyweight_progress ? r1("Depuis le départ", `${dec(s.bodyweight_progress.baseline_kg)} kg le ${ddmm(s.bodyweight_progress.baseline_date)}`) : "",
      last ? r1(`InBody du ${ddmm(last.date)}`, `${dec(last.muscle_kg)} kg de muscle · ${dec(last.body_fat_percent)} % de gras`) : ""];
  } else if (id === "rugby") {
    title = "Rugby";
    const played = d.fixtures.filter((f) => f.performance).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
    const next = d.fixtures.filter((f) => f.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    rows = [next ? r1("Prochain match", `${next.opponent} · ${dayShort(next.date).toLowerCase()}. ${ddmm(next.date)}`) : "",
      ...played.map((f) => r1(`${ddmm(f.date)} · ${f.opponent}`, [f.performance.minutes_played ? `${f.performance.minutes_played} min` : f.performance.status === "pas_joue" ? "pas joué" : "", f.performance.feel && f.performance.feel.souffle ? `souffle ${f.performance.feel.souffle}/5` : "", f.performance.rpe ? `RPE ${f.performance.rpe}` : ""].filter(Boolean).join(" · ")))];
  } else if (id === "tests") {
    title = "Tests";
    const sh = (s.exercise_history || {})["Test de Shirado"] || [];
    rows = [...sh.slice(-4).reverse().map((e) => r1(`Shirado · ${ddmm(e.date)}`, "fait")), r1("Test force-vitesse", (s.fv_history || []).length ? `${s.fv_history.length} mesures` : "pas encore")];
  } else if (id === "sante") {
    title = "Santé";
    const eps = ((s.pain_recent && s.pain_recent.episodes) || []).slice(-5).reverse();
    rows = [...d.alerts.map((a) => r1(a.category === "blessure" ? "Alerte" : "À surveiller", String(a.message || "").split(/(?<=\.)\s/)[0])),
      ...eps.map((e) => r1(e.zone.replace(/_/g, " "), `${ddmm(e.start_date)}${e.end_date ? ` → ${ddmm(e.end_date)}` : " · en cours"}${e.level_peak ? ` · pic ${e.level_peak}/10` : ""}`))];
  } else {
    title = "Historique";
    rows = Object.values(s.block_progress || {}).reverse().map((b) => r1(`Bloc ${b.label}`, `${ddmm(b.start)} → ${ddmm(b.end)}${b.status === "en_cours" ? " · en cours" : ""}`));
  }
  return head(title, "Section", "progres") + `<div class="set">${rows.filter(Boolean).join("") || r1("Rien pour l'instant", "")}</div>`;
}

const CLUB_PATH = "data/config/club-training.json";
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const themeChips = () => { const pref = localStorage.getItem("cap_theme") || "auto"; return [["auto", "Auto"], ["jour", "Jour"], ["salle", "Salle"]].map(([k, l]) => `<button class="${pref === k ? "on" : ""}" data-theme="${k}" aria-pressed="${pref === k}">${l}</button>`).join(""); };
const dayChips = (club) => DAYS.map((l, i) => { const on = (club.weekdays || []).includes(i + 1); return `<button class="${on ? "on" : ""}" data-club="${i + 1}" aria-pressed="${on}">${l}</button>`; }).join("");
function reglages(club) {
  return head("Réglages", "Sillage", "progres") + `<div class="set block"><b>Thème</b><small>Auto : sombre le soir et pendant la séance.</small><div class="seg" data-themes>${themeChips()}</div></div>
    <div class="set block"><b>Entraînement club</b><small>Ces jours-là, l'app te propose de noter ton entraînement.</small><div class="days7" data-clubs>${dayChips(club)}</div></div>
    <div class="set"><button data-nav="forge/type">Semaines types<small>saison, intersaison ${ICON.chev}</small></button><button data-nav="blocs">Blocs<small>en cours, précédents ${ICON.chev}</small></button></div>
    <div class="set" data-push-row><div><span>Notifications</span><small>…</small></div></div>
    <div class="set"><button data-logout>Se déconnecter de GitHub<small>sur ce téléphone</small></button></div>`;
}

export async function render(view, ctx, params) {
  const [kind, arg] = params;
  const d = await data(ctx);
  let club = kind === "reglages" ? await ctx.club() : null;
  if (view.stale) return;
  const html = kind === "ex" ? exPage(d, arg, ctx.today) : kind === "force" ? forcePage(d, ctx.today) : kind === "sec" ? secPage(d, arg, ctx.today) : kind === "reglages" ? reglages(club) : home(d, ctx.today);
  view.innerHTML = html;
  const pushRow = async () => {
    const row = view.querySelector("[data-push-row]");
    if (!row) return;
    const st = await pushState(ctx.repo).catch(() => "indispo");
    const txt = { on: "activées sur ce téléphone", ailleurs: "envoyées à un autre appareil ou à l'ancienne app", off: "désactivées", bloque: "bloquées dans Réglages iOS › Notifications › Sillage", indispo: "installe Sillage sur l'écran d'accueil (iOS 16.4+) pour les recevoir" }[st];
    const btn = st === "on" ? '<button class="pushbtn" data-push="off">Désactiver</button>' : st === "off" || st === "ailleurs" ? '<button class="pushbtn" data-push="on">Recevoir ici</button>' : "";
    row.innerHTML = `<div><span>Notifications</span><small>${txt}</small></div>${btn}`;
  };
  if (kind === "reglages") pushRow();
  view.onclick = async (ev) => {
    const el = ev.target.closest("button");
    if (!el) return;
    if (el.dataset.push) {
      el.disabled = true;
      try { if (el.dataset.push === "on") await enablePush(ctx.repo); else await disablePush(ctx.repo); }
      catch (err) { flashError(err, "Notifications"); }
      return pushRow();
    }
    if (el.dataset.range) { range = el.dataset.range; view.innerHTML = exPage(d, arg, ctx.today); }
    if (el.dataset.theme) { localStorage.setItem("cap_theme", el.dataset.theme); ctx.nav.theme("progres"); view.querySelector("[data-themes]").innerHTML = themeChips(); }
    if (el.dataset.club) {
      const day = Number(el.dataset.club), had = (club.weekdays || []).includes(day), before = club;
      const change = (c) => ({ ...c, weekdays: had ? (c.weekdays || []).filter((x) => x !== day) : [...new Set([...(c.weekdays || []), day])].sort() });
      const show = (c) => { club = c; view.querySelector("[data-clubs]").innerHTML = dayChips(c); };
      show(change(club));
      try { await ctx.repo.updateJSON(CLUB_PATH, before, "Sillage : jours d'entraînement club", change); ctx.invalidate("club"); }
      catch (err) { show({ ...club, weekdays: had ? [...club.weekdays, day].sort() : club.weekdays.filter((x) => x !== day) }); flashError(err, "Jour non enregistré"); }
    }
    if (el.dataset.ask) { sessionStorage.setItem("cap_coach_ctx", JSON.stringify({ label: el.dataset.ask, prefix: `[Progrès ${el.dataset.ask}]` })); ctx.nav.go("coach/chat"); }
    if (el.dataset.logout !== undefined && confirm("Se déconnecter ? Il faudra recoller le jeton.")) { localStorage.removeItem("coach_gh_token"); location.reload(); }
  };
}
