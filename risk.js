/* Calculatrice de lot et de risque, dans les deux sens :
   « Trouver mon lot » : capital + risque + stop → le lot, arrondi vers le bas ; « J'ai déjà mon lot » : lot + stop → la perte et le gain.
   TP1 à 1R (stop à BE), puis l'objectif de mes règles. La prochaine liquidité, si elle est remplie, sert à vérifier que l'objectif est atteignable.
   La taille d'un lot et le lot minimum dépendent du courtier : ils sont modifiables et gardés pour chaque marché. */
"use strict";

const CONTRACT_DEF = Object.fromEntries(MK.filter((m) => !m.ref).map((m) => [m.id, m.lot]));
const CONTRACT_HELP = Object.fromEntries(MK.map((m) => [m.id, m.aide || ""]));
const contracts = () => Object.assign({}, CONTRACT_DEF, DB.get("contracts", {}));
/* le plus petit lot accepté, qui est aussi le pas. Synthétiques : il change d'un indice à l'autre, je ne le devine pas */
const rkMin = (m) => { const v = +DB.get("contracts", {})["min " + m]; return v > 0 ? v : mkOf(m).synth ? null : 0.01; };
const RK = { m: "XAUUSD", sens: "Vente", en: "", sl: "", tp: "", lot: "0,01", mode: "", cap: "", cur: "USD", rk: "", ru: "%" };
document.addEventListener("juv:ready", () => Object.assign(RK, DB.get("riskForm", {})));
const rkCap = () => (RK.mode ? RK.mode === "cap" : mbIs() || PLAN.risk > 0); // un membre commence par son capital
const rkPct = () => RK.rk || (RK.ru === "%" ? String(PLAN.risk || 1).replace(".", ",") : "");

/* ── monnaie du compte ── taux du jour de la Banque centrale européenne, gardés sur l'appareil ; franc CFA : fixe avec l'euro */
const RK_CUR = { USD: "$ US", EUR: "€", CAD: "$ CA", GBP: "£", CHF: "CHF", XOF: "F CFA" };
const FX = { busy: false, no: 0 };
const fxNeed = (m) => RK.cur !== (mkOf(m).u || "USD");
function fxRate(a, b) {
  if (a === b) return 1; const r = (DB.get("fx", null) || {}).r; if (!r) return null;
  const u = (c) => (c === "USD" ? 1 : c === "XOF" ? (r.EUR ? r.EUR * 655.957 : null) : r[c] || null), x = u(a), y = u(b); return x && y ? y / x : null;
}
async function fxLoad(then) {
  const old = DB.get("fx", null); if (FX.busy || (old && Date.now() - old.t < 12 * 3600000) || Date.now() - FX.no < 60000) return; FX.busy = true;
  try { const q = await fetch("https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR,CAD,GBP,CHF", { signal: AbortSignal.timeout(15000) }), j = await q.json(); if (q.ok && j.rates && j.rates.EUR > 0) DB.set("fx", { t: Date.now(), d: j.date, r: j.rates }); else FX.no = Date.now(); } catch (e) { FX.no = Date.now(); }
  FX.busy = false; then();
}
const rkMoney = (v, c = RK.cur) => (c === "USD" ? fmtUSD(v) : `${v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("fr-CA", { minimumFractionDigits: c === "XOF" ? 0 : 2, maximumFractionDigits: c === "XOF" ? 0 : 2 })} ${RK_CUR[c]}`);
const rkP = (v) => `${fmtNum(v, v < 1 ? 2 : 1)} %`;
const rkLotT = (v) => String(+v.toFixed(5)).replace(".", ",");

/* le lot qui ne dépasse jamais le risque choisi */
function rkSize(m, en, sl) {
  const cap = tcNum(RK.cap), rk = tcNum(rkPct()), dist = Math.abs(en - sl), c = contracts()[m], fx = fxRate(mkOf(m).u || "USD", RK.cur);
  if (!(cap > 0)) return { e: "Écris ton capital." };
  if (!(rk > 0)) return { e: "Écris le risque que tu acceptes sur ce trade." };
  const money = RK.ru === "%" ? (cap * rk) / 100 : rk; if (money > cap) return { e: "Ce risque dépasse ton capital." };
  if (!(dist > 0)) return { e: "", money, cap };
  if (!fx) return { e: "", fx: true, money, cap };
  const one = dist * c * fx, min = rkMin(m), st = min || 0.001, lot = +(Math.floor(money / one / st + 1e-9) * st).toFixed(5);
  return { e: "", cap, money, one, min, st, lot, small: lot < st, loss: lot * one };
}
const rkAuto = (m, en, sl) => { const s = rkSize(m, en, sl); return s.lot > 0 && s.min ? s.lot : null; };
const rkLotNow = () => { if (!rkCap()) return RK.lot; const l = rkAuto(RK.m, tcNum(RK.en), tcNum(RK.sl)); return l ? rkLotT(l) : ""; };

function riskCalc(id) {
  const c = contracts()[RK.m], cap = rkCap(), min = rkMin(RK.m), seg = (k, L, v) => `<div class="seg">${L.map(([x, l]) => `<button type="button" data-rkb="${k}" data-v="${x}" class="${v === x ? "on" : ""}" aria-pressed="${v === x}">${l}</button>`).join("")}</div>`;
  return `<div class="risk" id="${id}">
    ${seg("mode", [["cap", "Trouver mon lot"], ["lot", "J'ai déjà mon lot"]], cap ? "cap" : "lot")}
    ${cap ? `<div class="row2"><label class="field"><span>Mon capital</span><input type="text" inputmode="decimal" data-rk="cap" value="${esc(RK.cap)}" placeholder="ex. 1000" autocomplete="off"></label>
      <label class="field"><span>Monnaie</span><select data-rk="cur">${Object.entries(RK_CUR).map(([k, l]) => `<option value="${k}" ${RK.cur === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>Mon risque</span><input type="text" inputmode="decimal" data-rk="rk" value="${esc(rkPct())}" placeholder="${RK.ru === "%" ? "ex. 1" : "ex. 10"}" autocomplete="off"></label>
      <div class="field"><span>En</span>${seg("ru", [["%", "%"], ["$", "Montant"]], RK.ru)}</div></div>` : ""}
    <div class="row2">
      <label class="field"><span>Marché</span><select data-rk="m">${MARKETS.map((m) => `<option ${RK.m === m ? "selected" : ""}>${m}</option>`).join("")}</select></label>
      <div class="field"><span>Sens</span><div class="seg">${["Achat", "Vente"].map((s) => `<button type="button" data-rks="${s}" class="${RK.sens === s ? "on" : ""}">${s}</button>`).join("")}</div></div>
    </div>
    <div class="row2">
      <label class="field"><span>Entrée</span><input type="number" step="any" inputmode="decimal" data-rk="en" value="${esc(RK.en)}" placeholder="prix"></label>
      <label class="field"><span>Stop loss</span><input type="number" step="any" inputmode="decimal" data-rk="sl" value="${esc(RK.sl)}" placeholder="derrière le dernier swing"></label>
      <label class="field"><span>Prochaine liquidité</span><input type="number" step="any" inputmode="decimal" data-rk="tp" value="${esc(RK.tp)}" placeholder="pour vérifier l'objectif"></label>
      ${cap ? `<label class="field"><span>Lot minimum</span><input type="text" inputmode="decimal" data-rkmin value="${min ? rkLotT(min) : ""}" placeholder="à lire dans MT5"></label>` : `<label class="field"><span>Lot</span><input type="text" inputmode="decimal" data-rk="lot" value="${esc(RK.lot)}"></label>`}
    </div>
    <div class="risk-out" data-rkout aria-live="polite"></div>
    <details class="risk-set"><summary>Taille d'un lot pour ${esc(RK.m)} : ${fmtNum(c, 4)} unité(s)</summary>
      <label class="field" style="margin-top:8px"><span>Unités par lot (${esc(CONTRACT_HELP[RK.m] || "")})</span><input type="number" step="any" data-rkc value="${c}"></label>
    </details>
  </div>`;
}
function riskOut(root) {
  const out = root.querySelector("[data-rkout]"), cap = rkCap(), warn = (h) => `<div class="rule" style="margin-top:10px">${svg("warn", "ic")}<div>${h}</div></div>`;
  const en = tcNum(RK.en), sl = tcNum(RK.sl), mk = mkOf(RK.m), c = contracts()[RK.m];
  if (cap && fxNeed(RK.m)) fxLoad(() => { if (root.isConnected) riskOut(root); });
  const S = cap ? rkSize(RK.m, en, sl) : null;
  if (S && S.e) { out.innerHTML = `<p class="note">${S.e}</p>`; return; }
  if (isNaN(en) || isNaN(sl)) { out.innerHTML = `<p class="note">${S ? `Je peux perdre au maximum <b>${rkMoney(S.money)}</b> sur ce trade. ` : ""}Entre ton prix d'entrée et ton stop loss.</p>`; return; }
  const d = RK.sens === "Achat" ? 1 : -1, dist = Math.abs(en - sl);
  if ((d === 1 && sl >= en) || (d === -1 && sl <= en) || !dist) { out.innerHTML = `<div class="rule">${svg("warn", "ic")}<div>Le stop loss doit être ${d === 1 ? "sous" : "au-dessus de"} l'entrée pour ${RK.sens === "Achat" ? "un achat" : "une vente"}.</div></div>`; return; }
  if (S && S.fx) { out.innerHTML = `<p class="note">${FX.busy ? "Je cherche le taux de change…" : "Taux de change introuvable. Vérifie ta connexion, puis change un chiffre pour réessayer."}</p>`; return; }
  const dec = mk.dec != null ? mk.dec : en < 10 ? 5 : 2, lot = S ? S.lot : tcNum(RK.lot), no = isNaN(lot) || (S && S.small);
  const risk = S ? S.loss : dist * c * (isNaN(lot) ? 0 : lot), money = (v) => (S ? rkMoney(v) : fmtUSD(v) + (mk.u ? " " + mk.u : "")), tp = tcNum(RK.tp);
  const okTp = !isNaN(tp) && (tp - en) * d > 0, rr = okTp ? Math.abs(tp - en) / dist : null;
  const pts = mk.pip ? [fmtNum(dist / mk.pip, 1), "pips"] : [fmtNum(dist, dec), "points"];
  const tiles = [
    ...(S && !S.small ? [["Mon lot", rkLotT(lot), `maximum pour ${rkMoney(S.money)} de risque`]] : []),
    [`Objectif · ${rT(PLAN.tp)}`, fmtNum(en + d * PLAN.tp * dist, dec), maxOn() ? `maximum ${rT(PLAN.max)} : ${fmtNum(en + d * PLAN.max * dist, dec)}` : "je prends mon gain ici"], ...(beOn() ? [["TP1 · 1R", fmtNum(en + d * dist, dec), "atteint : stop à l'entrée (BE)"]] : []), ["Distance du stop", pts[0], pts[1]],
    ["Risque", no ? "—" : money(-risk), S ? (S.small ? "pas de lot possible" : `${rkP((risk / S.cap) * 100)} de mon capital`) : `au lot ${String(RK.lot).replace(".", ",")}`], [`Gain à ${rT(PLAN.tp)}`, no ? "—" : money(PLAN.tp * risk), "si l'objectif est atteint"]];
  const pct = S ? (S.money / S.cap) * 100 : 0, day = S && !S.small && PLAN.losses > 1 ? PLAN.losses * risk : 0;
  const capMsg = !S ? "" : (S.small ? warn(`<b>Ce stop est trop grand pour ce risque.</b> ${S.min ? `Même au lot minimum (${rkLotT(S.min)}), je perdrais ${rkMoney(S.min * S.one)}, soit ${rkP((S.min * S.one * 100) / S.cap)} de mon capital, au lieu de ${rkMoney(S.money)}. Je passe ce trade, sans rapprocher mon stop.` : `Il faudrait moins de ${rkLotT(S.st)} lot.`}`) : "")
    + (!S.min ? warn(`<b>Écris le lot minimum de ${esc(RK.m)}.</b> Il change d'un indice à l'autre. Dans MT5 : clic droit sur l'indice, Spécification, « Volume minimal ». Sans lui, ce lot peut être refusé.`) : "")
    + (PLAN.risk && pct > PLAN.risk + 0.001 ? warn(`Ton plan dit <b>${rkP(PLAN.risk)} au maximum</b>. Ici, tu risques ${rkP(pct)}.`) : "")
    + `<p class="note" style="margin-top:10px">${day ? `Si je perds ${PLAN.losses} trades comme celui-ci : ${rkMoney(-day)}, soit ${rkP((day / S.cap) * 100)} de mon capital. ` : ""}Calculé avec 1 lot = ${fmtNum(c, 4)} unité${c > 1 ? "s" : ""}${mk.pip || RK.m === "XAUUSD" ? "" : ", à vérifier chez ton courtier"}.${fxNeed(RK.m) ? ` Taux du ${dateFr(DB.get("fx", {}).d)}.` : ""} Le spread, les commissions et la marge demandée ne sont pas comptés.</p>`;
  out.innerHTML = `<div class="risk-tiles">${tiles.map(([l, v, s], i) => `<div class="rtile ${i === 0 && !(S && S.small) ? "hot" : ""} ${S && !S.small && i === 0 ? "big" : ""}"><span class="lbl">${l}</span><b>${v}</b><small>${s}</small></div>`).join("")}</div>
    ${!isNaN(tp) && !okTp ? warn(`Cette liquidité est du mauvais côté de l'entrée pour ${RK.sens === "Achat" ? "un achat" : "une vente"}.`) : okTp && rr < PLAN.tp ? warn(`La prochaine liquidité est à ${fmtNum(rr, 1)}R, <b>avant ton objectif</b> : le prix peut s'y retourner.`) : ""}
    ${S ? capMsg : ""}${mk.synth && lot > 0 && !S ? `<p class="note" style="margin-top:10px">Un lot de synthétique ne se compare pas à un lot d'or : regarde surtout la perte en $ au stop.</p>` : ""}${!PLAN.risk && !mk.synth && !no && lot > PLAN.lot ? warn(`Ton plan dit <b>lot ${lotT()} pour le moment</b>.${S ? ` Pour suivre ce calcul, choisis « Selon mon risque » dans <a href="#strategie" class="lnk">Mes règles</a>.` : ""}`) : ""}
    <div class="actions"><button type="button" class="btn" data-tc="risk">${tcGet() ? "Voir mon trade en cours" : "Je suis entré, suivre ce trade"}</button></div>`;
}
function bindRisk(root) {
  if (!root) return;
  const save = () => DB.set("riskForm", RK);
  const redo = (f) => { const p = root.parentNode, y = window.scrollY; root.outerHTML = riskCalc(root.id); const n = p.querySelector("#" + root.id); bindRisk(n); window.scrollTo(0, y); const b = n.querySelector(f); if (b) b.focus({ preventScroll: true }); };
  root.querySelectorAll("[data-rkb]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.rkb; if (RK[k] !== b.dataset.v) { RK[k] = b.dataset.v; if (k === "ru") RK.rk = ""; save(); } redo(`[data-rkb="${k}"][data-v="${b.dataset.v}"]`); }));
  root.querySelectorAll("[data-rk]").forEach((el) => el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
    RK[el.dataset.rk] = el.value; save();
    if (el.tagName === "SELECT") { redo(`[data-rk="${el.dataset.rk}"]`); return; }
    riskOut(root);
  }));
  root.querySelectorAll("[data-rks]").forEach((b) => b.addEventListener("click", () => {
    RK.sens = b.dataset.rks; save();
    root.querySelectorAll("[data-rks]").forEach((x) => x.classList.toggle("on", x === b)); riskOut(root);
  }));
  const mi = root.querySelector("[data-rkmin]");
  mi && mi.addEventListener("input", () => { const v = tcNum(mi.value), all = DB.get("contracts", {}); if (v > 0 && v <= 100) all["min " + RK.m] = v; else delete all["min " + RK.m]; DB.set("contracts", all); riskOut(root); });
  const ci = root.querySelector("[data-rkc]");
  ci && ci.addEventListener("input", () => { const v = parseFloat(ci.value); if (v > 0) { const all = DB.get("contracts", {}); all[RK.m] = v; DB.set("contracts", all); riskOut(root); } });
  riskOut(root);
}

/* ── le tiroir « Mon lot » ── ouvert depuis le haut de l'écran, dans tous les onglets */
function openLot() {
  if (document.getElementById("lotOv")) return;
  if (!RK.mode) RK.mode = "cap"; // ici, on vient chercher un lot
  const back = document.activeElement, ov = document.createElement("div"); ov.id = "lotOv"; ov.className = "lot-ov";
  ov.innerHTML = `<div class="lot-in" role="dialog" aria-modal="true" aria-label="Calculatrice de lot"><div class="lot-h"><div><h2>Mon lot</h2><p>Combien je mets sur ce trade.</p></div><button type="button" class="icon-btn" data-lotx aria-label="Fermer">✕</button></div>${riskCalc("rkLot")}</div>`;
  const close = () => { document.removeEventListener("keydown", key); ov.classList.add("out"); setTimeout(() => ov.remove(), 180); if (back && back.isConnected) back.focus({ preventScroll: true }); };
  const key = (e) => {
    if (e.key === "Escape") { close(); return; } if (e.key !== "Tab") return;
    const L = [...ov.querySelectorAll("button, input, select, summary, a[href]")].filter((x) => x.offsetParent), a = document.activeElement; // le clavier reste dans le tiroir
    if (!ov.contains(a) || (e.shiftKey ? a === L[0] : a === L[L.length - 1])) { e.preventDefault(); L[e.shiftKey ? L.length - 1 : 0].focus(); }
  };
  ov.addEventListener("click", (e) => { if (e.target === ov || e.target.closest("[data-lotx], [data-tc], a[href]")) close(); });
  document.addEventListener("keydown", key); document.body.appendChild(ov); bindRisk(ov.querySelector("#rkLot"));
  const i = ov.querySelector('[data-rk="cap"]'); (i && !i.value ? i : ov.querySelector("[data-lotx]")).focus({ preventScroll: true });
}
{ const b = document.getElementById("btnCalc"); if (b) { b.innerHTML = `${svg("calc")}<span>Mon lot</span>`; b.addEventListener("click", openLot); } }
