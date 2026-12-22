// Fichiers du repo lus et écrits par l'app — mêmes chemins et formats que app/
// (docs/agents/codebase-map.md › data/), pour que le coach et les scripts Python
// n'y voient aucune différence. `client` : github-client.js ou memory-client.js.

const appLogPath = (date) => `data/training/app-log/${date}.json`;
const checkinPath = (date) => `data/checkin/${date}.json`;
const PENDING_DIR = "data/training/app-log/pending";
const PLANS_PENDING_DIR = "data/plans/pending";
const CONVERSATION = "data/app-chat/conversation.json";

export function createRepo(client) {
  async function readJSON(path, fallback = null) {
    const f = await client.get(path);
    if (!f) return fallback;
    try { return JSON.parse(f.content); } catch { return fallback; }
  }
  /**
   * Lire, modifier, écrire. Si le fichier a bougé entre la lecture et l'écriture (le coach vient d'écrire),
   * on relit et on rejoue la modification dessus : rien n'est écrasé.
   */
  async function rewrite(path, build, message) {
    for (let left = 3; ; left--) {
      const f = await client.get(path);
      const { content, value } = build(f ? f.content : null);
      try { await client.put(path, content, message, f ? f.sha : null); return value; }
      catch (err) { if ((err.status !== 409 && err.status !== 422) || left <= 1) throw err; }
    }
  }
  function updateJSON(path, fallback, message, mutate) {
    return rewrite(path, (old) => {
      const value = mutate(old != null ? JSON.parse(old) : structuredClone(fallback));
      return { content: JSON.stringify(value, null, 2) + "\n", value };
    }, message);
  }

  const repo = {
    readJSON,
    updateJSON,
    client,

    async listDir(dir) { return client.list(dir); },

    async sessionFile(date) { return readJSON(appLogPath(date)); },

    async session(date) {
      const file = await readJSON(appLogPath(date));
      return file ? (file.sessions || []).find((s) => s.date === date) || null : null;
    },

    /** Remplace la séance de la date (format data/training/app-log). */
    async saveSession(date, session, { weekLabel = "app", message } = {}) {
      return updateJSON(appLogPath(date), { week_label: weekLabel, objective: null, bodyweight: {}, sessions: [] },
        message || `App : séance du ${date}`, (file) => {
          const next = { ...session, date };
          const sessions = (file.sessions || []).filter((s) => s.date !== date);
          return { ...file, sessions: [...sessions, next] };
        });
    },

    /** Retire la séance d'une date ; le fichier disparaît s'il ne reste rien. */
    async removeSession(date, message) {
      const f = await client.get(appLogPath(date));
      if (!f) return;
      const file = JSON.parse(f.content);
      const sessions = (file.sessions || []).filter((s) => s.date !== date);
      if (sessions.length) await client.put(appLogPath(date), JSON.stringify({ ...file, sessions }, null, 2) + "\n", message || `App : séance retirée du ${date}`, f.sha);
      else await client.del(appLogPath(date), message || `App : séance retirée du ${date}`, f.sha);
    },

    /** RPE et durée d'une activité du jour. source : absent (séance), "club" ou "match". */
    async saveLoad(date, { rpe, duration_min, source }) {
      return updateJSON(checkinPath(date), { date }, `App : charge du ${date}`, (c) => {
        const base = { ...c, date };
        const loads = Array.isArray(base.session_loads)
          ? [...base.session_loads]
          : base.session_rpe != null && base.session_duration_min != null ? [{ rpe: base.session_rpe, duration_min: base.session_duration_min }] : [];
        const entry = source ? { rpe, duration_min, source } : { rpe, duration_min };
        const i = loads.findIndex((l) => (l.source || null) === (source || null));
        if (i >= 0) loads[i] = entry; else loads.push(entry);
        if (loads.length > 1) {
          base.session_loads = loads;
          delete base.session_rpe; delete base.session_duration_min;
        } else {
          base.session_rpe = loads[0].rpe; base.session_duration_min = loads[0].duration_min;
          delete base.session_loads;
        }
        return base;
      });
    },

    async addPain(date, entry) {
      return updateJSON(checkinPath(date), { date }, `App : douleur du ${date}`, (c) => {
        // Même zone, même heure : la même saisie renvoyée après une coupure, pas une deuxième douleur.
        const pain = c.pain || [];
        return { ...c, date, pain: pain.some((p) => p.at && p.at === entry.at && p.zone === entry.zone) ? pain : [...pain, entry] };
      });
    },

    async addNote(text, stamp) {
      const path = `data/notes/${stamp}.md`;
      if (await client.get(path)) return;
      await client.put(path, `${stamp}\n\n${text}`, `Note depuis l'app (${stamp})`);
    },

    async scheduleFiles() {
      const entries = await client.list("data/schedule");
      return entries.filter((e) => /^matches-.*\.json$/.test(e.name));
    },

    async fixtures() {
      const out = [];
      for (const e of await repo.scheduleFiles()) {
        const season = await readJSON(e.path);
        if (season && season.fixtures) out.push(...season.fixtures.map((f) => ({ ...f, _file: e.path })));
      }
      return out.sort((a, b) => a.date.localeCompare(b.date));
    },

    /** Après-match : performance sur la rencontre du calendrier + charge du jour. */
    async saveMatch(fixture, performance) {
      let done = false;
      for (const e of await repo.scheduleFiles()) {
        const f = await client.get(e.path);
        if (!f) continue;
        const season = JSON.parse(f.content);
        const i = season.fixtures.findIndex((x) => x.date === fixture.date && x.opponent === fixture.opponent && (x.team || "Première") === (fixture.team || "Première"));
        if (i < 0) continue;
        season.fixtures[i] = { ...season.fixtures[i], performance };
        await client.put(e.path, JSON.stringify(season, null, 2) + "\n", `Match : performance du ${fixture.date} (${fixture.opponent})`, f.sha);
        done = true;
        break;
      }
      if (!done) throw new Error("Match introuvable dans le calendrier.");
      if (performance.rpe != null && performance.duration_min != null) {
        await repo.saveLoad(fixture.date, { rpe: performance.rpe, duration_min: performance.duration_min, source: "match" });
      }
    },

    /** Forge de bloc : brouillon (écrit par l'app), réponse du coach (écrite par le coach), fiche .md. */
    blockDraft(label) { return readJSON(`data/blocks/drafts/${label}.json`); },
    blockCoach(label) { return readJSON(`data/blocks/drafts/${label}.coach.json`); },
    saveBlockDraft(label, message, mutate) {
      return updateJSON(`data/blocks/drafts/${label}.json`, { label, sections: {}, messages: [] }, message, mutate);
    },
    async writeBlockMarkdown(label, build, message) {
      await rewrite(`data/blocks/${label}.md`, (old) => ({ content: build(old) }), message);
    },

    async conversation() { return readJSON(CONVERSATION, []); },

    async postMessage(text, at) {
      await updateJSON(CONVERSATION, [], "App : nouveau message utilisateur",
        (conv) => (conv.some((t) => t.role === "user" && t.at === at && t.text === text) ? conv : [...conv, { role: "user", text, at }]));
      try { await client.dispatch("app-chat.yml"); return { dispatched: true }; }
      catch (err) { return { dispatched: false, error: err.message }; }
    },

    /** Propositions en attente : séance (adjust-<date>), semaine Forge (<lundi>.json), plan en prose. */
    async pendingProposals() {
      const out = [];
      for (const e of await client.list(PENDING_DIR)) {
        if (!e.name.endsWith(".json")) continue;
        const f = await client.get(e.path);
        if (!f) continue;
        let data; try { data = JSON.parse(f.content); } catch { continue; }
        if (e.name.startsWith("adjust-")) out.push({ kind: "seance", path: e.path, sha: f.sha, date: data.date, rationale: data.rationale, session: data.session });
        else out.push({ kind: "forge", path: e.path, sha: f.sha, monday: data.monday, rationale: data.rationale, data });
      }
      for (const e of await client.list(PLANS_PENDING_DIR)) {
        if (!e.name.endsWith(".md")) continue;
        const f = await client.get(e.path);
        if (f) out.push({ kind: "semaine", path: e.path, sha: f.sha, monday: e.name.slice(0, 10), text: f.content });
      }
      return out;
    },

    async acceptProposal(p) {
      if (p.kind === "seance") {
        const current = await readJSON(appLogPath(p.date));
        await repo.saveSession(p.date, p.session, { weekLabel: current ? current.week_label : "app", message: `Ajustement de séance validé : ${p.date}` });
      } else if (p.kind === "semaine") {
        await rewrite(`data/plans/${p.monday}.md`, () => ({ content: p.text }), `Planning validé : semaine du ${p.monday}`);
      }
      await client.del(p.path, `Proposition validée : ${p.path.split("/").pop()}`, p.sha);
    },

    async rejectProposal(p) {
      await client.del(p.path, `Proposition refusée : ${p.path.split("/").pop()}`, p.sha);
    },
  };
  return repo;
}
