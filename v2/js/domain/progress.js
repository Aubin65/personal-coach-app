// Progrès (VERDICTS › Progrès A + progrès récents de C) : chiffre clé et ce qui a
// bougé ces trois dernières semaines, à partir de summary.json › exercise_history.
import { addDays, ddmm } from "./dates.js";

const RECENT_DAYS = 21;
const RM_DAYS = 56;
const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : null; };
const kg = (v) => String(Math.round(v * 10) / 10).replace(".", ",");

/** Séries d'une entrée d'historique : [{ load, reps }], à tirets ou valeur unique. */
function setsOf(entry) {
  const reps = String(entry.reps ?? "").split("-");
  const loads = String(entry.load ?? "").split("-");
  const n = Math.max(parseInt(entry.sets, 10) || 1, reps.length, loads.length);
  return Array.from({ length: n }, (_, i) => ({
    reps: num(reps.length > 1 ? reps[i] : reps[0]),
    load: num(loads.length > 1 ? loads[i] : loads[0]),
  })).filter((s) => s.load != null);
}
function bestSet(entry) {
  return setsOf(entry).reduce((b, s) => (!b || s.load > b.load || (s.load === b.load && (s.reps || 0) > (b.reps || 0)) ? s : b), null);
}

export function liftTrend(history, today) {
  if (!history.length) return { last: "pas encore fait", trend: "—", dir: "flat", sub: "" };
  const lastEntry = history[history.length - 1];
  const top = bestSet(lastEntry);
  const last = top ? `${ddmm(lastEntry.date)} · ${kg(top.load)} kg × ${top.reps}` : `${ddmm(lastEntry.date)} · ${lastEntry.sets} × ${lastEntry.reps}`;
  const recent = history.filter((e) => e.date > addDays(today, -RECENT_DAYS));
  if (!recent.length) return { last, trend: "pause", dir: "flat", sub: "rien depuis 3 semaines" };
  const first = bestSet(recent[0]);
  const delta = recent.length > 1 && first && top ? top.load - first.load : 0;
  if (!delta) return { last, trend: "=", dir: "flat", sub: "sur 3 semaines" };
  return { last, trend: `${delta > 0 ? "+" : "−"}${kg(Math.abs(delta))} kg`, dir: delta > 0 ? "up" : "down", sub: "sur 3 semaines" };
}

export function best4RM(history, today) {
  let best = null;
  for (const e of history) {
    if (e.date <= addDays(today, -RM_DAYS)) continue;
    for (const s of setsOf(e)) if ((s.reps || 0) >= 4 && (best == null || s.load > best)) best = s.load;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Sections du sommaire : un chiffre clé + ce qui a bougé récemment.
// ---------------------------------------------------------------------------
const dec = (v, n = 2) => (Math.round(v * 10 ** n) / 10 ** n).toFixed(n).replace(".", ",");
const ZONE = { sous_charge: "sous-charge", optimale: "zone optimale", elevee: "élevée", danger: "danger" };
const arrow = (a, b, eps) => (Math.abs(b - a) < eps ? "flat" : b > a ? "up" : "down");

export function recoveryRow(summary) {
  const w = summary.workload || {};
  const recent = [];
  const hist = summary.workload_history || [];
  const weekAgo = w.date ? hist.find((h) => h.date === addDays(w.date, -7)) : null;
  if (weekAgo && w.ratio != null) recent.push({ dir: arrow(weekAgo.ratio, w.ratio, 0.05), text: `Charge ${dec(weekAgo.ratio)} → ${dec(w.ratio)} en une semaine` });
  const sl = summary.sleep_recent || {};
  if (sl.avg_7d != null && sl.avg_prior_7d != null) recent.push({ dir: arrow(sl.avg_prior_7d, sl.avg_7d, 0.2), text: `Sommeil ${dec(sl.avg_prior_7d, 1)} → ${dec(sl.avg_7d, 1)} h` });
  return {
    key: w.ratio != null ? dec(w.ratio) : "—",
    keySub: `charge · ${ZONE[w.zone] || "pas de donnée"}`,
    tone: w.zone === "danger" || w.zone === "elevee" ? "warn" : w.zone === "optimale" ? "ok" : "",
    recent,
  };
}

export function bodyRow(summary) {
  const cur = summary.bodyweight_progress && summary.bodyweight_progress.current_kg;
  const h = (summary.bodyweight_recent && summary.bodyweight_recent.history) || [];
  const recent = [];
  if (h.length >= 2) {
    const a = h[Math.max(0, h.length - 4)].weight_kg, b = h[h.length - 1].weight_kg;
    const d = b - a;
    recent.push(Math.abs(d) < 0.5 ? { dir: "flat", text: "Poids stable sur 3 semaines" } : { dir: d > 0 ? "up" : "down", text: `Poids ${dec(a, 1)} → ${dec(b, 1)} kg sur 3 semaines` });
  }
  return { key: cur != null ? `${dec(cur, 1)} kg` : "—", keySub: "poids", tone: "", recent };
}

export function healthRow(summary, alerts, today) {
  const list = alerts || [];
  const recent = list.slice(0, 2).map((a) => ({ dir: "warn", text: String(a.message || "").split(/(?<=\.)\s/)[0] }));
  const eps = (summary.pain_recent && summary.pain_recent.episodes) || [];
  const open = eps.filter((e) => !e.end_date);
  const lastEnd = eps.reduce((m, e) => (e.end_date && e.end_date > m ? e.end_date : m), "");
  if (open.length) recent.push({ dir: "down", text: `Douleur en cours : ${open.map((e) => e.zone.replace(/_/g, " ")).join(", ")}` });
  else if (!lastEnd || lastEnd <= addDays(today, -21)) recent.push({ dir: "up", text: "Aucune douleur notée depuis 3 semaines" });
  else recent.push({ dir: "flat", text: `Dernière douleur terminée le ${ddmm(lastEnd)}` });
  return { key: String(list.length), keySub: list.length > 1 ? "alertes en cours" : list.length ? "alerte en cours" : "aucune alerte", tone: list.length ? "warn" : "ok", recent };
}
