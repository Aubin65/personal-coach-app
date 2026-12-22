// Panneau « Retoucher avec le coach » (remplace le petit champ « Une consigne ? »
// de la Forge et de la Forge de bloc) : on choisit sur quoi porte la retouche,
// on touche des raccourcis, on écrit ou on dicte librement dans un grand champ.
import { composeAdjust } from "../domain/adjust.js";
import { esc, flash, flashError, repaint, ICON } from "./common.js";

/**
 * openAdjust({ title, lede, targets: [libellé], chips: [libellé], keep: [texte], send: "Envoyer au coach", onSend(text) })
 * onSend reçoit la consigne composée ; s'il lève une erreur, le panneau reste ouvert.
 */
export function openAdjust({ title = "Retoucher avec le coach", lede = "", targets = [], chips = [], keep = [], send = "Envoyer au coach", draft = "", placeholder = "Ex. : je préfère la séance de force mardi midi, et rien de lourd la veille du club.", onSend }) {
  const A = { targets: new Set(), chips: new Set(), text: draft, busy: false, rec: null };
  document.querySelector(".adj-layer")?.remove();
  const layer = document.createElement("div");
  layer.className = "adj-layer layer";
  document.getElementById("app").appendChild(layer);
  const message = () => composeAdjust({ targets: targets.filter((t) => A.targets.has(t)), chips: chips.filter((c) => A.chips.has(c)), text: A.text });
  const chipRow = (list, set, kind) => `<div class="adj-chips">${list.map((x) => `<button class="${set.has(x) ? "on" : ""}" data-${kind}="${esc(x)}" aria-pressed="${set.has(x)}">${esc(x)}</button>`).join("")}</div>`;
  const refresh = () => {
    const ok = !!message() && !A.busy;
    layer.querySelector("[data-adjsend]").disabled = !ok;
    layer.querySelector(".adj-preview").textContent = message() || "Choisis un raccourci ou écris ce que tu veux changer.";
  };
  const paint = () => {
    repaint(layer, `<button class="adj-scrim" data-adjclose aria-label="Fermer"></button>
      <div class="adj-sheet" role="dialog" aria-label="${esc(title)}"><div class="adj-grab"></div>
        <div class="adj-head"><h2>${esc(title)}</h2><button class="adj-x" data-adjclose aria-label="Fermer">${ICON.close}</button></div>
        ${lede ? `<p class="adj-lede">${esc(lede)}</p>` : ""}
        ${targets.length ? `<div class="adj-k">Sur quoi <small>facultatif, plusieurs possibles</small></div>${chipRow(targets, A.targets, "adjt")}` : ""}
        ${chips.length ? `<div class="adj-k">Quoi</div>${chipRow(chips, A.chips, "adjc")}` : ""}
        <div class="adj-k">Dis-le avec tes mots</div>
        <div class="adj-text"><textarea data-adjtext rows="5" placeholder="${esc(placeholder)}">${esc(A.text)}</textarea>
          <button class="adj-mic${A.rec ? " on" : ""}" data-adjmic aria-label="Dicter">${A.rec ? ICON.stop : ICON.mic}</button></div>
        ${keep.length ? `<p class="adj-keep"><b>Reste en place :</b> ${keep.map(esc).join(" · ")}</p>` : ""}
        <div class="adj-k">Ce que le coach recevra</div><p class="adj-preview"></p>
        <div class="adj-foot"><button class="adj-cancel" data-adjclose>Annuler</button><button class="adj-send" data-adjsend>${esc(send)}</button></div>
      </div>`, ".adj-sheet");
    refresh();
  };
  const close = () => { try { A.rec?.stop(); } catch { /* déjà arrêtée */ } layer.remove(); };
  layer.close = close;
  // La puce change sur place : ni le défilement ni le clavier ne bougent.
  const toggle = (el, set, key) => { set.has(key) ? set.delete(key) : set.add(key); el.classList.toggle("on", set.has(key)); el.setAttribute("aria-pressed", set.has(key)); refresh(); };
  layer.addEventListener("input", (ev) => {
    if (!ev.target.matches("[data-adjtext]")) return;
    A.text = ev.target.value;
    ev.target.style.height = "auto";
    ev.target.style.height = `${Math.min(ev.target.scrollHeight, 260)}px`;
    refresh();
  });
  layer.addEventListener("click", async (ev) => {
    const el = ev.target.closest("button");
    if (!el || el.disabled) return;
    if (el.dataset.adjclose !== undefined) return close();
    if (el.dataset.adjt) return toggle(el, A.targets, el.dataset.adjt);
    if (el.dataset.adjc) return toggle(el, A.chips, el.dataset.adjc);
    if (el.dataset.adjmic !== undefined) return dictate();
    if (el.dataset.adjsend !== undefined) {
      const text = message();
      if (!text) return;
      A.busy = true; refresh();
      try { await onSend(text); close(); }
      catch (err) { A.busy = false; refresh(); flashError(err, "Pas envoyé"); }
    }
  });
  function dictate() {
    if (A.rec) { A.rec.stop(); return; }
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!R) return flash("Dictée indisponible ici : utilise le micro du clavier.", { warn: true });
    const rec = new R();
    rec.lang = "fr-FR";
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (e) => {
      const said = [...e.results].slice(e.resultIndex).filter((r) => r.isFinal).map((r) => r[0].transcript).join(" ").trim();
      if (said) A.text = `${A.text.trim() ? `${A.text.trim()} ` : ""}${said}`;
      paint();
    };
    rec.onerror = () => flash("Je n'ai pas entendu.", { warn: true });
    rec.onend = () => { A.rec = null; paint(); };
    A.rec = rec;
    rec.start();
    paint();
  }
  paint();
  if (!targets.length && !chips.length) layer.querySelector("[data-adjtext]")?.focus();
}
