// Liens des notifications (docs/adr/0120) : le serveur écrit `?go=<cible>[&date=ISO]`, la même forme pour les deux apps.
// Ici, la route (hash) de Sillage qui correspond ; null s'il n'y a pas de lien.
const ROUTES = { match: "saisie/match", coach: "coach", forge: "forge", semaine: "semaine", blocs: "blocs/preparer" };

export function deepLinkRoute(search, today) {
  const q = new URLSearchParams(search || "");
  const go = q.get("go");
  if (!go) return null;
  if (go === "session") {
    const date = q.get("date");
    return `seance/${/^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : today}`;
  }
  return ROUTES[go] || "aujourdhui";
}
