// Contexte partagé par les écrans : dépôt, date du jour, données lues une fois
// puis gardées jusqu'à la prochaine écriture (invalidate).
import { createRepo } from "./data/repo.js";
import { playedFixtures, activeTemplate } from "./domain/week-template.js";
import { clubDays } from "./domain/today.js";
import { todayISO, mondayOf } from "./domain/dates.js";

export const WEEK_SLOTS = "data/config/week-slots.json";

export const TEMPLATES_PATH = "data/config/week-templates.json";
export const DEFAULT_TEMPLATES = {
  active: "saison",
  auto: true,
  templates: {
    saison: { name: "Saison", from: "09-01", to: "05-31", slots: [
      { m: "p", s: "l" }, { m: "l", s: "l" }, { m: "l", s: "club" }, { m: "p", s: "l" },
      { m: "l", s: "l" }, { m: "l", s: "l" }, { m: "l", s: "l" }] },
    inter: { name: "Intersaison", from: "06-01", to: "08-31", slots: [
      { m: "p", s: "l" }, { m: "l", s: "l" }, { m: "p", s: "l" }, { m: "p", s: "l" },
      { m: "l", s: "l" }, { m: "l", s: "l" }, { m: "l", s: "p" }] },
  },
};

export function createCtx(client, { mock = false } = {}) {
  const repo = createRepo(client);
  const memo = new Map();
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, fn().catch((e) => { memo.delete(key); throw e; }));
    return memo.get(key);
  };
  const ctx = {
    repo,
    mock,
    today: todayISO(),
    invalidate(...keys) { if (!keys.length) memo.clear(); else keys.forEach((k) => [...memo.keys()].filter((m) => m.startsWith(k)).forEach((m) => memo.delete(m))); },
    summary: () => once("summary", () => repo.readJSON("data/app/summary.json", {})),
    club: () => once("club", () => repo.readJSON("data/config/club-training.json", { weekdays: [3] })),
    weekSlots: () => once("slots", () => repo.readJSON(WEEK_SLOTS, {})),
    /** Jours de club de la semaine en cours, créneaux posés dans Semaine ou la Forge compris. */
    async clubWeek() { const [club, slots] = await Promise.all([ctx.club(), ctx.weekSlots().catch(() => ({}))]); return clubDays(club, (slots || {})[mondayOf(ctx.today)]); },
    fixtures: () => once("fixtures", () => repo.fixtures()),
    async played() {
      return once("played", async () => {
        const [fx, teams, weeks] = await Promise.all([ctx.fixtures(), repo.readJSON("data/config/match-teams.json", { teams: ["Première"] }), repo.readJSON("data/config/match-weeks.json", { overrides: {} })]);
        return playedFixtures(fx, teams.teams || ["Première"], weeks.overrides || {});
      });
    },
    templates: () => once("templates", () => repo.readJSON(TEMPLATES_PATH, DEFAULT_TEMPLATES)),
    async template(date) { return activeTemplate(await ctx.templates(), date); },
    cap: () => once("cap", () => repo.readJSON("data/config/cap.json", {})),
    alerts: () => once("alerts", () => repo.readJSON("data/alerts/active.json", [])),
    conversation: () => once("conversation", () => repo.conversation()),
    pending: () => once("pending", () => repo.pendingProposals()),
    drafts: null, // posés par main.js : saisies gardées sur le téléphone, navigation
    nav: null,
    session: (date) => once(`session:${date}`, () => repo.session(date)),
    week: (monday = mondayOf(ctx.today)) => once(`session:week:${monday}`, async () => {
      const dates = Array.from({ length: 7 }, (_, i) => { const d = new Date(`${monday}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10); });
      return Promise.all(dates.map((d) => repo.session(d).then((s) => ({ date: d, session: s }))));
    }),
    /** Séances du bloc (data/training/app-log), une lecture par jour qui a un fichier. */
    blockSessions: (block) => once(`session:block:${block.start}`, async () => {
      const files = await repo.listDir("data/training/app-log");
      const dates = files.map((e) => e.name.replace(/\.json$/, "")).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= block.start && d <= block.end);
      return Promise.all(dates.map((d) => ctx.session(d).then((session) => ({ date: d, session }))));
    }),
    /** Blocs connus : [{ label, hasMd, draft }] (data/blocks/*.md et drafts/*.json). */
    blocks: () => once("blocks", async () => {
      const [files, drafts] = await Promise.all([repo.listDir("data/blocks").catch(() => []), repo.listDir("data/blocks/drafts").catch(() => [])]);
      const md = new Set(files.map((e) => e.name).filter((n) => /^B\d+\.md$/.test(n)).map((n) => n.slice(0, -3)));
      const dr = new Set(drafts.map((e) => e.name).filter((n) => /^B\d+\.json$/.test(n)).map((n) => n.slice(0, -5)));
      return Promise.all([...new Set([...md, ...dr])].map(async (label) => ({ label, hasMd: md.has(label), draft: dr.has(label) ? await repo.blockDraft(label) : null })));
    }),
    strengthTargets: () => once("targets", () => repo.readJSON("data/config/strength-targets.json", {})),
  };
  return ctx;
}
