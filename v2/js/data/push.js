// Notifications push (Web Push, VAPID, docs/adr/0025). Le serveur (src/coach/push.py) écrit à un seul abonnement,
// data/app/push-subscription.json : l'activer ici remplace celui de l'ancienne app, les notifications arrivent alors dans Sillage.
// La clé publique ne protège rien (seule la clé privée, secret GitHub Actions, signe un envoi) : elle peut être dans le client.
const VAPID_PUBLIC_KEY = "BLFn9QoifLmwUBlO7AXZmG8A0qFTZUUZKdYr6apkpSw82iE6NFRapZ-HQ7dn9DpYi8MC7ju_VUyM96FyCyTxlh0";
export const SUBSCRIPTION_PATH = "data/app/push-subscription.json";

const key = (b64) => {
  const s = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
/** Le service worker prêt, ou une erreur claire : `ready` attend sans fin s'il n'a pas pu s'installer. */
const ready = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("l'app n'est pas encore prête, rouvre-la puis réessaie")), 5000))]);
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** "on" : cet appareil reçoit les notifications ; "ailleurs" : abonné ici mais le serveur en sert un autre ;
 *  "off" ; "bloque" (refusé dans Réglages iOS) ; "indispo" (pas installée sur l'écran d'accueil, iOS < 16.4, mode test). */
export async function pushState(repo) {
  if (!supported()) return "indispo";
  if (Notification.permission === "denied") return "bloque";
  const reg = await ready();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return "off";
  const stored = await repo.readJSON(SUBSCRIPTION_PATH, null).catch(() => null);
  return stored && stored.endpoint === sub.endpoint ? "on" : "ailleurs";
}

export async function enablePush(repo) {
  const reg = await ready();
  const sub = (await reg.pushManager.getSubscription())
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key(VAPID_PUBLIC_KEY) });
  await repo.updateJSON(SUBSCRIPTION_PATH, null, "Sillage : notifications activées sur ce téléphone", () => sub.toJSON());
}

export async function disablePush(repo) {
  const reg = await ready();
  const sub = await reg.pushManager.getSubscription();
  const stored = await repo.readJSON(SUBSCRIPTION_PATH, null).catch(() => null);
  if (sub) await sub.unsubscribe();
  // On ne retire l'abonnement du serveur que s'il est bien celui de cet appareil.
  if (stored && sub && stored.endpoint === sub.endpoint) {
    const f = await repo.client.get(SUBSCRIPTION_PATH);
    if (f) await repo.client.del(SUBSCRIPTION_PATH, "Sillage : notifications désactivées", f.sha);
  }
}
