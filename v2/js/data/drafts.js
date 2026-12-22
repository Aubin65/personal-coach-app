// Saisies gardées sur le téléphone : la séance à chaque changement, la fin de séance si le réseau manque.
// Tant qu'une saisie n'est pas partie, elle prime sur le dépôt ; une fois partie, elle s'efface
// (sinon un vieux brouillon écraserait une correction du coach). `sync` renvoie ce qui attend.
import { painZoneIds, endOfSessionMessage } from "../domain/saisies.js";

const SESSION = "cap_seance_", FINISH = "cap_fin_";
const FORMAT = 2; // l'ancien format ne disait pas si la séance était partie : on ne peut ni la montrer ni la renvoyer
const SETTLE_MS = 2 * 60000; // GitHub peut servir l'ancienne version un court moment après l'écriture

/** Panne de réseau (et non refus de GitHub, qui porte un statut). */
export const isNetworkError = (err) => err && err.status == null && (err instanceof TypeError || err.name === "AbortError" || err.name === "TimeoutError");

export function createDrafts(storage, now = () => Date.now()) {
  const read = (key) => { try { return JSON.parse(storage.getItem(key) || "null"); } catch { return null; } };
  const write = (key, value) => { try { storage.setItem(key, JSON.stringify(value)); } catch { /* stockage plein : l'envoi direct reste */ } };
  const readSession = (date) => { const d = read(SESSION + date); return d && d.v === FORMAT && d.session ? d : null; };
  const dates = (prefix) => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k && k.startsWith(prefix)).map((k) => k.slice(prefix.length));

  async function submitFinish(repo, f) {
    const file = await repo.sessionFile(f.date);
    await repo.saveSession(f.date, { ...f.session, session_rpe: f.rpe, session_duration_min: f.duration }, { weekLabel: file?.week_label || f.weekLabel || "app" });
    await repo.saveLoad(f.date, { rpe: f.rpe, duration_min: f.duration });
    const name = f.session.name || "Séance";
    if (f.gene === "Oui") for (const zone of painZoneIds(f.zones)) await repo.addPain(f.date, { zone, level: f.intens, note: `pendant ${f.session.name || "la séance"}`, at: f.at });
    await repo.postMessage(endOfSessionMessage({ date: f.date, name, rpe: f.rpe, duration: f.duration, gene: f.gene, zones: f.zones, note: f.note }), f.at);
  }

  const drafts = {
    keep(date, session, weekLabel) { write(SESSION + date, { v: FORMAT, session, weekLabel }); },
    /** La séance gardée vient d'arriver sur le dépôt. */
    sent(date) { const d = readSession(date); if (d) write(SESSION + date, { ...d, sentAt: now() }); },
    clear(date) { storage.removeItem(SESSION + date); },

    /** La version à montrer : ce qui est sur le téléphone si ce n'est pas parti (ou parti à l'instant), sinon le dépôt. */
    latest(date, fromRepo) {
      const d = readSession(date);
      if (d && (d.sentAt == null || now() - d.sentAt < SETTLE_MS)) return d.session;
      drafts.clear(date);
      return fromRepo;
    },

    /** Fin de séance : « envoyee », ou « gardee » si le réseau manque. Un refus de GitHub remonte. */
    async finish(repo, f) {
      write(FINISH + f.date, f);
      try { await submitFinish(repo, f); }
      catch (err) { if (isNetworkError(err)) return "gardee"; storage.removeItem(FINISH + f.date); throw err; }
      storage.removeItem(FINISH + f.date);
      drafts.clear(f.date);
      return "envoyee";
    },

    async sync(repo) {
      const out = { sent: 0, waiting: 0 };
      for (const date of dates(FINISH)) {
        const f = read(FINISH + date);
        if (!f) continue;
        try { await submitFinish(repo, f); storage.removeItem(FINISH + date); drafts.clear(date); out.sent++; } catch { out.waiting++; }
      }
      for (const date of dates(SESSION)) {
        const d = readSession(date);
        // Une fin de séance encore en attente contient déjà la séance.
        if (!d || d.sentAt != null || read(FINISH + date)) continue;
        try { await repo.saveSession(date, d.session, { weekLabel: d.weekLabel || "app" }); drafts.sent(date); out.sent++; } catch { out.waiting++; }
      }
      return out;
    },
  };
  return drafts;
}
