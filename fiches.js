/* Checklists enregistrées : une photo de la checklist au moment où tu l'enregistres (cases, confirmation, marché, note).
   Elle ne bouge plus quand la checklist repart à zéro. */
"use strict";

const FI = { all: false, open: {} };
const getFiches = () => DB.get("checklists", []);
const ficheNow = () => getFiches().find((f) => f.id === CL.savedId) || null;
const ficheItems = () => CHECK.flatMap((s) => s.items.map((i) => [i.t, CL.checked[i.id] ? 1 : 0]));
/* la checklist à l'écran est-elle déjà enregistrée telle quelle ? */
function ficheSame() {
  const f = ficheNow();
  return !!f && JSON.stringify([f.items, f.conf, f.blocked, f.marche, f.note]) === JSON.stringify([ficheItems(), CL.modele || null, !!CL.blocked, CL.marche || "", CL.note || ""]);
}
/* enregistre, ou met à jour si cette checklist l'est déjà */
function saveFiche() {
  if (!nChecked() && !CL.modele && !CL.blocked) { toast("Coche d'abord au moins une case."); return false; }
  const old = ficheNow(), t = torontoNow(), s = sessionAt(t.mins), v = verdict();
  const f = Object.assign({ id: uid(), at: Date.now(), date: isoToday(), h: `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`, ses: s ? s.id : "", n0: CL.trade || 1, strat: "3.0" }, old || {},
    { _t: Date.now(), items: ficheItems(), conf: CL.modele || null, blocked: !!CL.blocked, k: v.k, marche: CL.marche || "", note: CL.note || "" });
  if (!DB.set("checklists", [...getFiches().filter((x) => x.id !== f.id), f])) return false;
  CL.savedId = f.id; saveCL();
  toast(old ? "Checklist mise à jour." : "Checklist enregistrée.");
  return true;
}
/* le trade noté au journal est rattaché à la checklist enregistrée */
function linkFiche(tradeId) {
  const f = ficheNow();
  if (f) DB.set("checklists", getFiches().map((x) => (x.id === f.id ? { ...x, tradeId, _t: Date.now() } : x)));
}

function ficheSaveHtml() {
  const same = ficheSame(), old = ficheNow(), mk = withCur(MK.filter((m) => !m.ref).map((m) => m.id), CL.marche || "");
  return `<section class="card" style="margin-top:16px"><div class="card-title"><h2>Enregistrer cette checklist</h2></div>
    <div class="clsave"><div class="field"><span>Marché</span><div class="seg wrap">${mk.map((m) => `<button type="button" data-fm="${esc(m)}" class="${CL.marche === m ? "on" : ""}" aria-pressed="${CL.marche === m}">${esc(m)}</button>`).join("")}</div></div>
    <label class="field"><span>Note (facultatif)</span><input type="text" id="fiNote" maxlength="300" value="${esc(CL.note || "")}" placeholder="Ce que je vois, pourquoi je prends ou je passe"></label>
    <div class="actions"><button class="btn red" id="fiSave" ${same ? "disabled" : ""}>${same ? "Enregistrée" : old ? "Mettre à jour" : "Enregistrer ma checklist"}</button></div></div></section>`;
}
function ficheRow(f) {
  const n = f.items.filter((x) => x[1]).length, tr = f.tradeId && getTrades().find((t) => t.id === f.tradeId);
  const st = f.k === "go" ? ["ok", "Complète"] : f.k === "stop" ? ["red", "Pas de trade"] : ["dim", n === f.items.length ? "Confirmation non choisie" : "Incomplète"];
  return `<details data-fi="${esc(f.id)}" ${FI.open[f.id] ? "open" : ""}><summary><span class="clh-n ${n === f.items.length ? "full" : ""}">${n}/${f.items.length}</span>
      <span class="clh-m"><b>${esc(f.marche || "Marché non précisé")}${f.conf && f.conf !== "none" ? " · " + esc(f.conf) : ""}</b><small>${dateFr(f.date)} · ${esc(f.h)}${f.ses ? " · " + esc(f.ses) : ""}</small></span>
      <span class="chip ${st[0]}">${st[1]}</span>${tr ? `<span class="chip">${tr.r > 0 ? "+" : ""}${fmtNum(tr.r, 2)}R</span>` : ""}</summary>
    <ul>${f.items.map(([t, ok]) => `<li class="${ok ? "y" : ""}"><i>${ok ? "✓" : "✕"}</i><span>${esc(t)}</span></li>`).join("")}</ul>
    ${f.conf === "none" ? "<p>Aucune confirmation.</p>" : ""}${f.blocked ? "<p>Une case ne pouvait pas être cochée.</p>" : ""}${f.note ? `<p>« ${esc(f.note)} »</p>` : ""}
    <div class="actions">${tr ? `<button class="btn" data-ftr="${esc(tr.id)}">Voir le trade</button>` : ""}<button class="btn ghost" data-fdel="${esc(f.id)}">Supprimer</button></div></details>`;
}
function fichesHtml() {
  const L = getFiches().sort((a, b) => b.at - a.at), show = FI.all ? L : L.slice(0, 8);
  return `<section class="card clh" id="fiches" style="margin-top:16px"><div class="card-title"><h2>Mes checklists enregistrées</h2>${L.length ? `<span class="sec-count">${L.length}</span>` : ""}</div>
    ${L.length ? show.map(ficheRow).join("") : `<div class="et-0">${svg("check")}<div><b>Ma première checklist</b><p>Elle restera ici, même quand je repars à zéro.</p></div></div>`}
    ${L.length > show.length ? `<button class="btn ghost" id="fiAll">Voir les ${L.length}</button>` : ""}</section>`;
}
function bindFiches(view) {
  const all = (s, f) => view.querySelectorAll(s).forEach(f), stay = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
  all("[data-fm]", (b) => b.addEventListener("click", () => { CL.marche = CL.marche === b.dataset.fm ? "" : b.dataset.fm; saveCL(); stay(); }));
  const nt = view.querySelector("#fiNote"), sv = view.querySelector("#fiSave");
  const top = view.querySelector("#fiTop"), save = () => { if (saveFiche()) stay(); };
  top.addEventListener("click", save);
  nt.addEventListener("input", () => { CL.note = nt.value; saveCL(); const s = ficheSame(); sv.disabled = top.disabled = s; top.textContent = s ? "Enregistrée" : "Enregistrer"; sv.textContent = s ? "Enregistrée" : ficheNow() ? "Mettre à jour" : "Enregistrer ma checklist"; });
  sv.addEventListener("click", save);
  all("[data-fi]", (d) => d.addEventListener("toggle", () => { FI.open[d.dataset.fi] = d.open; }));
  all("[data-ftr]", (b) => b.addEventListener("click", () => { J.view = "show"; J.back = "list"; J.editId = b.dataset.ftr; location.hash = "#journal"; }));
  all("[data-fdel]", (b) => b.addEventListener("click", () => {
    if (!confirm("Supprimer définitivement cette checklist enregistrée ? Ce n'est pas réversible.")) return;
    const id = b.dataset.fdel;
    DB.set("checklistsDel", [...DB.get("checklistsDel", []), id].slice(-300)); // pour que la synchronisation l'efface aussi ailleurs
    DB.set("checklists", getFiches().filter((x) => x.id !== id)); toast("Checklist supprimée."); stay();
  }));
  const fa = view.querySelector("#fiAll"); fa && fa.addEventListener("click", () => { FI.all = true; stay(); });
}
