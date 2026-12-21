// Semaine type et planning des matchs (CONTEXT.md › Semaine type, Planning des matchs).
// Une case (midi `m`, soir `s`) vaut : "l" libre · "p" pris · "club" entraînement · "match".
import { weekDates } from "./dates.js";

/** Semaine de la Forge = semaine type + matchs du planning ; un match prend toute la journée. */
export function composeWeek(template, fixtures, monday) {
  return weekDates(monday).map((date, i) => {
    const match = fixtures.find((f) => f.date === date) || null;
    const base = template.slots[i];
    return match ? { date, m: "match", s: "match", match } : { date, m: base.m, s: base.s, match: null };
  });
}

const NO_TEAM = "aucune";

/** Matchs que je joue : choix d'équipe du week-end s'il existe, sinon l'équipe suivie (ADR-0118). */
export function playedFixtures(fixtures, teams, overrides = {}) {
  return fixtures.filter((f) => {
    const team = f.team || "Première";
    const choice = overrides[f.date];
    if (choice) return choice !== NO_TEAM && team === choice;
    return teams.includes(team);
  });
}

/** Une date « MM-JJ » est-elle dans [from, to] (période qui peut passer le 31/12) ? */
function inPeriod(mmdd, from, to) {
  return from <= to ? mmdd >= from && mmdd <= to : mmdd >= from || mmdd <= to;
}

/** Semaine type active : celle choisie à la main, ou celle dont la période contient la date. */
export function activeTemplate(config, date) {
  const all = config.templates;
  if (config.auto) {
    const mmdd = date.slice(5);
    const hit = Object.values(all).find((t) => t.from && t.to && inPeriod(mmdd, t.from, t.to));
    if (hit) return hit;
  }
  return all[config.active] || Object.values(all)[0];
}

/** Semaine type tirée d'une semaine : les matchs ne s'y enregistrent pas. */
export function templateFromWeek(week) {
  const clean = (v) => (v === "match" ? "l" : v);
  return { slots: week.map((d) => ({ m: clean(d.m), s: clean(d.s) })) };
}
