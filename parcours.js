/* Le parcours de l'Académie : les vidéos dans l'ordre, des bases à la stratégie complète.
   L'ordre vient du titre de chaque vidéo ; le responsable peut le changer, et son choix passe toujours avant. */
"use strict";

const PC = { edit: false };
const PC_N = [["Je commence", "Le trading, mon plan, mon risque."], ["Je lis le marché", "Structure, tendance et liquidité."], ["Je trouve mes zones", "Premium, discount, FVG et order blocks."], ["J'entre en position", "Les modèles d'entrée, sans me presser."], ["Je trade avec ma stratégie", "Tout ensemble, du Daily à l'entrée."]];
/* [étape, rang, mots du titre], du plus précis au plus général : la première ligne qui correspond gagne */
const PC_R = [
  [2, 90, /(volume.*fibo|fibo.*volume)/],
  [3, 20, /(modele|model)s? d.?\s?entree/],
  [2, 60, /(fvg.*\b(ou|vs|et|entre)\b.*(order ?block|\bob\b)|(order ?block|\bob\b).*\b(ou|vs|et|entre)\b.*fvg).*choi|choi.*(fvg.*(order ?block|\bob\b)|(order ?block|\bob\b).*fvg)/],
  [0, 30, /(choisir|quel).*(marche|style|actif|paire)|style de trading|scalping|swing trading|day trading/],
  [0, 40, /\bplan\b/],
  [0, 50, /risque|\blots?\b|money management|gestion|psycholog|discipline|emotion|stop ?loss/],
  [4, 30, /backtest/],
  [4, 10, /strateg|trade complet|de a a z|analyse complete/],
  [0, 20, /tradingview|plateforme|metatrader|\bmt[45]\b|broker|courtier|ouvrir un compte|configur/],
  [0, 10, /introduction|bienvenue|debut(er|ant)|c.?est quoi le trading|qu.?est.ce que le trading|commencer/],
  [1, 10, /bougie|chandelier|unites? de temps|timeframe/],
  [1, 20, /structure|\bbos\b|choch|tendance|\bdow\b|swing (high|low)/],
  [1, 30, /liquidite|\bpdh\b|\bpdl\b|sweep|prise de/],
  [1, 40, /biais|\bbias\b|daily|weekly/],
  [2, 10, /fibo/],
  [2, 20, /premium|discount|\bgann\b|boite a gain/],
  [2, 80, /volume/],
  [2, 30, /\bsmc\b|smart money/],
  [3, 10, /\bmss\b/],
  [2, 70, /\bifvg\b|breaker|inversion/],
  [2, 40, /\bfvg\b|fair value|imbalance/],
  [2, 50, /order ?block|\bob\b/],
  [3, 15, /entree/],
  [4, 20, /\blive\b|session|trade|analyse/],
];
const PC_TH = { "Gestion du risque": [0, 50], "Biais journalier": [1, 40], "Liquidité": [1, 30], FVG: [2, 40], "IFVG et breaker": [2, 70], "Trade complet": [4, 20] };
const pcTxt = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/* étape et rang proposés ; si le titre ne dit rien, je regarde le thème */
function pcAuto(x) { const t = pcTxt(x.titre), r = PC_R.find((q) => q[2].test(t)); return r ? [r[0], r[1]] : PC_TH[x.th] || [0, 60]; }
const pcLv = (x) => (Number.isInteger(x.niv) && PC_N[x.niv] ? x.niv : pcAuto(x)[0]);
const pcKey = (x) => (Number.isFinite(x.pos) ? x.pos : pcAuto(x)[1]);
const pcSort = (a, b) => pcLv(a) - pcLv(b) || pcKey(a) - pcKey(b) || a.at - b.at;
const pcAll = () => acSee().filter((x) => x.k === "video").sort(pcSort);

/* ── ce que j'ai déjà vu : reste dans mon compte, personne d'autre ne le voit ── */
const pcSeen = (id) => !!DB.get("acVu", {})[id];
const pcNext = () => pcAll().find((x) => !pcSeen(x.id)) || null;
function pcMark(id) { const v = { ...DB.get("acVu", {}) }; v[id] = v[id] ? 0 : Date.now(); DB.set("acVu", v); return !!v[id]; }

/* ── changer l'ordre ── */
function pcSave(fn) { const L = getAcad().map((x) => ({ ...x })), now = Date.now(); fn(L.filter((x) => x.k === "video").sort(pcSort), (x) => { x._t = now; }); DB.set("acad", L); }
/* monter depuis le haut d'une étape : la vidéo passe à la fin de l'étape d'avant, et l'inverse pour descendre */
function pcMove(id, d) {
  pcSave((V, ch) => {
    const x = V.find((y) => y.id === id); if (!x) return; const n = pcLv(x), G = V.filter((y) => pcLv(y) === n), i = G.indexOf(x), j = i + d; let T;
    if (G[j]) { G.splice(i, 1); G.splice(j, 0, x); T = G; } else { if (!PC_N[n + d]) return; x.niv = n + d; const H = V.filter((y) => y !== x && pcLv(y) === n + d); T = d < 0 ? [...H, x] : [x, ...H]; }
    x.niv = pcLv(x); const k = T.indexOf(x), a = T[k - 1], b = T[k + 1]; x.pos = a && b ? (pcKey(a) + pcKey(b)) / 2 : a ? pcKey(a) + 1 : b ? pcKey(b) - 1 : 50; ch(x);
    for (let q = 1; q < T.length; q++) if (pcKey(T[q]) <= pcKey(T[q - 1])) { T[q].niv = pcLv(T[q]); T[q].pos = pcKey(T[q - 1]) + 0.01; ch(T[q]); }
  });
}
const pcReset = () => pcSave((V, ch) => V.forEach((x) => { if (x.niv != null || x.pos != null) { delete x.niv; delete x.pos; ch(x); } }));

/* ── écrans ── */
function pcTop(V) {
  const n = V.filter((x) => pcSeen(x.id)).length, x = pcNext();
  return `<section class="card pc-t"><div><small>${n ? `${n} vidéo${n > 1 ? "s" : ""} sur ${V.length}` : "Mon parcours"}</small><h2>${x ? (n ? "Je continue ici" : "Je commence ici") : "Parcours terminé"}</h2><p>${x ? esc(acName(x)) : "Je peux revoir chaque vidéo quand je veux."}</p><div class="pc-b" role="img" aria-label="${n} sur ${V.length}">${V.map((y) => `<i class="${pcSeen(y.id) ? "on" : ""}"></i>`).join("")}</div></div>${x ? `<button type="button" class="btn red" data-aco="${esc(x.id)}">${n ? "Continuer" : "Commencer"}</button>` : ""}</section>`;
}
function pcEdit(V) {
  return `<section class="card pc-e" id="pcE"><div class="sec-head"><h2>L'ordre des vidéos</h2><button type="button" class="btn" data-pc="edit">Terminé</button></div><p class="note">Un débutant suit cette liste de haut en bas. Les flèches déplacent une vidéo, même d'une étape à l'autre.</p>
    ${PC_N.map((s, n) => `<h3><i>${n + 1}</i>${s[0]}</h3>${V.some((x) => pcLv(x) === n) ? `<ol>${V.filter((x) => pcLv(x) === n).map((x) => { const i = V.indexOf(x); return `<li><b>${i + 1}</b><span>${esc(acName(x))}</span><button type="button" class="icon-btn" data-pcu="${esc(x.id)}" aria-label="Monter ${esc(acName(x))}" ${!i && !n ? "disabled" : ""}>↑</button><button type="button" class="icon-btn" data-pcd="${esc(x.id)}" aria-label="Descendre ${esc(acName(x))}" ${i === V.length - 1 && n === PC_N.length - 1 ? "disabled" : ""}>↓</button></li>`; }).join("")}</ol>` : `<p class="pc-0">Aucune vidéo dans cette étape.</p>`}`).join("")}
    <div class="actions"><button type="button" class="btn ghost" data-pc="auto">Remettre l'ordre proposé</button></div></section>`;
}
function pcList(F) {
  const V = pcAll(), chef = !AC.mem; if (!V.length) return ""; if (chef && PC.edit) return pcEdit(V);
  return `${chef ? `<div class="sec-head pc-h"><h2>Vidéos, dans l'ordre</h2>${V.length > 1 ? `<button type="button" class="btn ghost" data-pc="edit">Changer l'ordre</button>` : ""}</div>` : pcTop(V)}${PC_N.map((s, n) => { const G = F.filter((x) => pcLv(x) === n); return G.length ? `<section class="et-s pc-s"><div class="pc-l"><i>${n + 1}</i><div><h2>${s[0]}</h2><p>${s[1]}</p></div></div><div class="et-g">${G.map((x) => acCard(x, V.findIndex((y) => y.id === x.id) + 1)).join("")}</div></section>` : ""; }).join("")}`;
}
/* sous la vidéo : je dis que je l'ai vue, puis je passe à la suivante */
function pcFoot(x) {
  const V = pcAll(), i = V.indexOf(V.find((y) => y.id === x.id)), nx = V[i + 1], on = pcSeen(x.id);
  return `<div class="pc-f"><button type="button" class="btn ${on ? "ghost" : "red"}" data-pc="vu" aria-pressed="${on}">${on ? "✓ Vue" : "J'ai vu cette vidéo"}</button>${nx ? `<button type="button" class="btn ${on ? "red" : ""} pc-n" data-aco="${esc(nx.id)}"><small>Ensuite</small>${esc(acName(nx))}</button>` : `<span class="note">C'est la dernière vidéo du parcours.</span>`}</div>`;
}
function pcClick(d) {
  const foc = (s) => { const b = document.querySelector(s); if (b) b.focus({ preventScroll: true }); };
  if (d.pcu || d.pcd) { const id = d.pcu || d.pcd, k = d.pcu ? "pcu" : "pcd"; pcMove(id, d.pcu ? -1 : 1); etRefresh(); const b = document.querySelector(`[data-${k}="${CSS.escape(id)}"]`); if (b) (b.disabled ? b.parentElement.querySelector("button:not([disabled])") : b).focus({ preventScroll: true }); return true; }
  if (d.pc === "edit") { PC.edit = !PC.edit; etRefresh(); foc('[data-pc="edit"]'); return true; }
  if (d.pc === "auto") { if (confirm("Remettre l'ordre proposé ? Tes changements seront perdus.")) { pcReset(); etRefresh(); toast("Ordre proposé remis."); } return true; }
  if (d.pc === "vu") { const on = pcMark(AC.id); etRefresh(); foc('[data-pc="vu"]'); toast(on ? "Vidéo vue." : "Remise à voir."); return true; }
  return false;
}
