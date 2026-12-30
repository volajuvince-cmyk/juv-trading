/* Calculateur de risque : entrée + stop → TP1 à 1R (stop à BE), objectif à 1,5R, perte et gain en $ selon le lot.
   La prochaine liquidité, si elle est remplie, sert à vérifier que l'objectif est atteignable.
   La taille d'un lot dépend du courtier : elle est modifiable et gardée pour chaque marché. */
"use strict";

const CONTRACT_DEF = Object.fromEntries(MK.filter((m) => !m.ref).map((m) => [m.id, m.lot]));
const CONTRACT_HELP = Object.fromEntries(MK.map((m) => [m.id, m.aide || ""]));
const contracts = () => Object.assign({}, CONTRACT_DEF, DB.get("contracts", {}));
const RK = { m: "XAUUSD", sens: "Vente", en: "", sl: "", tp: "", lot: "0,01" };
document.addEventListener("juv:ready", () => Object.assign(RK, DB.get("riskForm", {})));

function riskCalc(id) {
  const c = contracts()[RK.m];
  return `<div class="risk" id="${id}">
    <div class="row2">
      <label class="field"><span>Marché</span><select data-rk="m">${MARKETS.map((m) => `<option ${RK.m === m ? "selected" : ""}>${m}</option>`).join("")}</select></label>
      <div class="field"><span>Sens</span><div class="seg">${["Achat", "Vente"].map((s) => `<button type="button" data-rks="${s}" class="${RK.sens === s ? "on" : ""}">${s}</button>`).join("")}</div></div>
    </div>
    <div class="row2">
      <label class="field"><span>Entrée</span><input type="number" step="any" inputmode="decimal" data-rk="en" value="${esc(RK.en)}" placeholder="prix"></label>
      <label class="field"><span>Stop loss</span><input type="number" step="any" inputmode="decimal" data-rk="sl" value="${esc(RK.sl)}" placeholder="derrière le dernier swing"></label>
      <label class="field"><span>Prochaine liquidité</span><input type="number" step="any" inputmode="decimal" data-rk="tp" value="${esc(RK.tp)}" placeholder="pour vérifier l'objectif"></label>
      <label class="field"><span>Lot</span><input type="text" inputmode="decimal" data-rk="lot" value="${esc(RK.lot)}"></label>
    </div>
    <div class="risk-out" data-rkout></div>
    <details class="risk-set"><summary>Taille d'un lot pour ${esc(RK.m)} : ${fmtNum(c, 4)} unité(s)</summary>
      <label class="field" style="margin-top:8px"><span>Unités par lot (${esc(CONTRACT_HELP[RK.m] || "")})</span><input type="number" step="any" data-rkc value="${c}"></label>
    </details>
  </div>`;
}
function riskOut(root) {
  const out = root.querySelector("[data-rkout]");
  const n = (v) => parseFloat(String(v || "").replace(",", "."));
  const en = n(RK.en), sl = n(RK.sl), lot = n(RK.lot), c = contracts()[RK.m];
  if (isNaN(en) || isNaN(sl)) { out.innerHTML = `<p class="note">Entre ton prix d'entrée et ton stop loss.</p>`; return; }
  const d = RK.sens === "Achat" ? 1 : -1, dist = Math.abs(en - sl);
  if ((d === 1 && sl >= en) || (d === -1 && sl <= en) || !dist) { out.innerHTML = `<div class="rule">${svg("warn", "ic")}<div>Le stop loss doit être ${d === 1 ? "sous" : "au-dessus de"} l'entrée pour ${RK.sens === "Achat" ? "un achat" : "une vente"}.</div></div>`; return; }
  const mk = mkOf(RK.m), dec = mk.dec != null ? mk.dec : en < 10 ? 5 : 2;
  const risk = dist * c * (isNaN(lot) ? 0 : lot);
  const cur = mk.u ? " " + mk.u : "", tp = n(RK.tp);
  const okTp = !isNaN(tp) && (tp - en) * d > 0, rr = okTp ? Math.abs(tp - en) / dist : null;
  const pts = mk.pip ? [fmtNum(dist / mk.pip, 1), "pips"] : [fmtNum(dist, dec), "points"];
  const tiles = [[`Objectif · ${rT(PLAN.tp)}`, fmtNum(en + d * PLAN.tp * dist, dec), `maximum ${rT(PLAN.max)} : ${fmtNum(en + d * PLAN.max * dist, dec)}`], ["TP1 · 1R", fmtNum(en + d * dist, dec), "atteint : stop à l'entrée (BE)"], ["Distance du stop", pts[0], pts[1]], ["Risque", isNaN(lot) ? "—" : fmtUSD(-risk) + cur, `au lot ${String(RK.lot).replace(".", ",")}`], [`Gain à ${rT(PLAN.tp)}`, isNaN(lot) ? "—" : fmtUSD(PLAN.tp * risk) + cur, "si l'objectif est atteint"]];
  out.innerHTML = `<div class="risk-tiles">${tiles.map(([l, v, s], i) => `<div class="rtile ${i === 0 ? "hot" : ""}"><span class="lbl">${l}</span><b>${v}</b><small>${s}</small></div>`).join("")}</div>
    ${!isNaN(tp) && !okTp ? `<div class="rule" style="margin-top:10px">${svg("warn", "ic")}<div>Cette liquidité est du mauvais côté de l'entrée pour ${RK.sens === "Achat" ? "un achat" : "une vente"}.</div></div>` : okTp && rr < PLAN.tp ? `<div class="rule" style="margin-top:10px">${svg("warn", "ic")}<div>La prochaine liquidité est à ${fmtNum(rr, 1)}R, <b>avant ton objectif</b> : le prix peut s'y retourner.</div></div>` : ""}
    ${mk.synth && lot > 0 ? `<p class="note" style="margin-top:10px">Un lot de synthétique ne se compare pas à un lot d'or : regarde surtout la perte en $ au stop.</p>` : !isNaN(lot) && lot > PLAN.lot ? `<div class="rule" style="margin-top:10px">${svg("warn", "ic")}<div>Ton plan dit <b>lot ${lotT()} pour le moment</b>.</div></div>` : ""}
    <div class="actions"><button type="button" class="btn" data-tc="risk">${tcGet() ? "Voir mon trade en cours" : "Je suis entré, suivre ce trade"}</button></div>`;
}
function bindRisk(root) {
  if (!root) return;
  const save = () => DB.set("riskForm", RK);
  root.querySelectorAll("[data-rk]").forEach((el) => el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
    RK[el.dataset.rk] = el.value; save();
    if (el.tagName === "SELECT") { const p = root.parentNode, y = window.scrollY; root.outerHTML = riskCalc(root.id); bindRisk(p.querySelector("#" + root.id)); window.scrollTo(0, y); return; }
    riskOut(root);
  }));
  root.querySelectorAll("[data-rks]").forEach((b) => b.addEventListener("click", () => {
    RK.sens = b.dataset.rks; save();
    root.querySelectorAll("[data-rks]").forEach((x) => x.classList.toggle("on", x === b)); riskOut(root);
  }));
  const ci = root.querySelector("[data-rkc]");
  ci && ci.addEventListener("input", () => { const v = parseFloat(ci.value); if (v > 0) { const all = DB.get("contracts", {}); all[RK.m] = v; DB.set("contracts", all); riskOut(root); } });
  riskOut(root);
}
