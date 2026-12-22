// Le cap, derrière un tap sur le cadran (VERDICTS 1 : le port reste caché là) :
// le port (choisi par l'utilisateur, data/config/cap.json), l'étape du bloc, l'échéance.
import { ddmm } from "../domain/dates.js";
import { esc, kg, flash, flashError, ICON } from "./common.js";

export function openCap(ctx, { port, step, next }) {
  let editing = false, text = port || "";
  document.querySelector(".adj-layer")?.remove();
  const layer = document.createElement("div");
  layer.className = "adj-layer layer";
  layer.close = () => layer.remove();
  document.getElementById("app").appendChild(layer);
  const row = (k, v, sub, extra = "") => `<div class="cap-row"><div class="k">${k}</div><p class="v">${v}</p>${sub ? `<small>${sub}</small>` : ""}${extra}</div>`;
  const paint = () => {
    layer.innerHTML = `<button class="adj-scrim" data-x aria-label="Fermer"></button><div class="adj-sheet cap" role="dialog" aria-label="Mon cap"><div class="adj-grab"></div>
      <div class="adj-head"><h2>Mon cap</h2><button class="adj-x" data-x aria-label="Fermer">${ICON.close}</button></div>
      ${editing ? `<div class="cap-row"><div class="k">Port</div><div class="adj-text"><textarea data-port rows="3" placeholder="Ex. : être titulaire en équipe première">${esc(text)}</textarea></div>
          <div class="adj-foot"><button class="adj-cancel" data-stop>Annuler</button><button class="adj-send" data-save>Enregistrer</button></div></div>`
        : row("Port", port ? esc(port) : "Pas encore choisi", "l'objectif à long terme, sans date", `<button class="cap-edit" data-edit>${port ? "Modifier" : "Choisir mon port"}</button>`)}
      ${row("Étape", step ? `${esc(step.exercise)} à ${kg(step.target)} kg` : "Pas d'étape chiffrée", step ? `${kg(step.current)} kg aujourd'hui · ${step.pct >= 100 ? "étape atteinte" : `${step.pct} % du chemin`}` : "elle se fixe dans le bloc en cours", '<button class="cap-edit" data-nav="blocs">Voir le bloc</button>')}
      ${row("Échéance", next ? esc(next.opponent) : "Pas de match au calendrier", next ? `le ${ddmm(next.date)}${next.home_away ? ` · ${esc(next.home_away.toLowerCase())}` : ""}` : "")}</div>`;
  };
  layer.addEventListener("input", (ev) => { if (ev.target.matches("[data-port]")) text = ev.target.value; });
  layer.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.x !== undefined) return layer.close();
    if (b.dataset.edit !== undefined) { editing = true; paint(); return layer.querySelector("textarea").focus(); }
    if (b.dataset.stop !== undefined) { editing = false; text = port || ""; return paint(); }
    if (b.dataset.save === undefined) return;
    b.disabled = true;
    try {
      await ctx.repo.updateJSON("data/config/cap.json", {}, "Sillage : port modifié", (c) => ({ ...c, port: text.trim() }));
      ctx.invalidate("cap");
      port = text.trim(); editing = false; paint(); flash("Port enregistré.");
    } catch (err) { b.disabled = false; flashError(err, "Port non enregistré"); }
  });
  paint();
}
