// Hauteur de l'app (--app-h) et clavier du téléphone.
//
// Tout l'écran tient dans #app, qui a sa propre hauteur ; rien n'est accroché au « viewport » d'iOS.
// Raison : sur iOS 26, dans une app de l'écran d'accueil, le viewport garde la hauteur réduite après la
// fermeture du clavier, et tout ce qui est en `position: fixed` reste en l'air au milieu de l'écran.
// Ici on retient la pleine hauteur connue, et on n'en descend que pendant la saisie.
const FIELD = "input:not([type=checkbox]):not([type=radio]):not([type=range]), textarea, [contenteditable]";
export const isTyping = () => !!(document.activeElement && document.activeElement.matches && document.activeElement.matches(FIELD));

const installed = navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
let fullH = 0, fullW = 0;

function fit() {
  const vv = window.visualViewport, typing = isTyping();
  if (window.innerWidth !== fullW) { fullW = window.innerWidth; fullH = 0; }
  if (!typing || !fullH) fullH = installed ? Math.max(fullH, window.innerHeight) : window.innerHeight;
  const h = typing && vv ? Math.min(fullH, Math.round(vv.height)) : fullH;
  const root = document.documentElement.style;
  root.setProperty("--app-h", `${h}px`);
  root.setProperty("--app-y", `${typing && vv ? Math.max(0, Math.round(vv.offsetTop)) : 0}px`);
  document.body.classList.toggle("kb-open", h < fullH - 120);
  if (window.scrollY) window.scrollTo(0, 0);
}

/** Le champ actif reste visible au-dessus du clavier ; la conversation reste calée sur le dernier message. */
function reveal() {
  if (!isTyping()) return;
  fit();
  const el = document.activeElement;
  if (el.matches("[data-draft]")) { const v = el.closest(".phone"); if (v) v.scrollTop = v.scrollHeight; }
  else el.scrollIntoView({ block: "center" });
  if (window.scrollY) window.scrollTo(0, 0);
}

export function watchViewport() {
  fit();
  window.addEventListener("resize", fit);
  window.addEventListener("orientationchange", () => setTimeout(fit, 300));
  document.addEventListener("focusin", () => { fit(); setTimeout(reveal, 350); });
  document.addEventListener("focusout", () => { setTimeout(fit, 50); setTimeout(fit, 400); });
  if (window.visualViewport) for (const ev of ["resize", "scroll"]) window.visualViewport.addEventListener(ev, fit);
}
