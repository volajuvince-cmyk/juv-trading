/* Point marché (haut du Calendrier) : pour chaque vrai marché, ce qui se passe, pourquoi, ce que dit ta lecture, et ce que tu adaptes aujourd'hui.
   Les prix et la lecture sont ceux de l'Analyse. Les titres viennent de data/infos.json, relevés chaque heure en ligne (outils/infos.mjs).
   Jamais de « achète » ou « vends », jamais de cause inventée : une explication est toujours un titre de presse, avec sa source. */
"use strict";

const PM = { t: "bref", px: {}, an: {}, b: {}, m: null, at: 0, news: null, newsAt: 0, err: "", busy: false, all: false };
const PM_URL = "https://volajuvince-cmyk.github.io/juv-trading/data/infos.json"; // l'ordinateur relit les nouvelles déjà relevées par le site
const PM_MK = ["XAUUSD", "BTC", "NASDAQ", "EURUSD", "GBPUSD", "AUDCAD"];
/* nom, avec article, et ce qui le pousse d'habitude : par = l'autre marché à regarder, s = même sens (1) ou sens contraire (-1) */
const PM_INF = {
  DXY: { n: "Dollar", le: "Le dollar" },
  XAUUSD: { n: "Or", le: "L'or", par: "DXY", s: -1, pq: "L'or se paie en dollars. Quand le dollar monte, l'or coûte plus cher au reste du monde : il a tendance à baisser. En période de peur, il peut monter quand même, car on s'y réfugie." },
  BTC: { n: "Bitcoin", le: "Le Bitcoin", par: "NASDAQ", s: 1, pq: "Le Bitcoin suit souvent l'appétit pour le risque : quand les gros investisseurs achètent la technologie, ils achètent aussi du BTC. Il a aussi ses propres nouvelles : ETF, lois, piratages." },
  NASDAQ: { n: "Nasdaq", le: "Le Nasdaq", par: "DXY", s: -1, pq: "Le Nasdaq, c'est la technologie américaine. Il craint les taux élevés. Quand la Fed se montre ferme, le dollar monte et le Nasdaq souffre souvent." },
  EURUSD: { n: "Euro", le: "L'euro", par: "DXY", s: -1, pq: "EURUSD, c'est l'euro contre le dollar. Si le dollar se renforce, la paire descend presque toujours. C'est le lien le plus direct de ta liste." },
  GBPUSD: { n: "Livre", le: "La livre", par: "DXY", s: -1, pq: "GBPUSD, c'est la livre contre le dollar. Si le dollar se renforce, la paire descend le plus souvent. La Banque d'Angleterre peut la faire bouger seule." },
  AUDCAD: { n: "AUDCAD", le: "AUDCAD", pq: "Le dollar américain n'est pas dans cette paire. Regarde plutôt la Chine et les métaux pour l'Australie, et le pétrole pour le Canada." },
};
/* de quoi parle un titre, quels marchés il peut toucher, et comment le comprendre */
const PM_SUJ = [
  { n: "Fed", w: 3, mk: ["XAUUSD", "BTC", "NASDAQ", "EURUSD", "GBPUSD"], re: /\b(fed|fomc|powell)\b|réserve fédérale|(inflation|ipc|pce|emploi|chômage|pib|rendements?)\b.*(améric|états-unis)|(améric\S*|états-unis)\b.*\b(inflation|ipc|pce|emploi|chômage|pib|rendements)/i, le: "Taux élevés ou Fed ferme : le dollar monte souvent, l'or, le BTC et le Nasdaq souffrent. Fed plus souple : l'inverse.", m: { XAUUSD: "Taux élevés ou Fed ferme : l'or souffre souvent, car il ne rapporte pas d'intérêts. Fed plus souple : il respire.", EURUSD: "Taux américains élevés : le dollar attire l'argent, et l'euro baisse souvent. Fed plus souple : l'inverse.", GBPUSD: "Taux américains élevés : le dollar attire l'argent, et la livre baisse souvent. Fed plus souple : l'inverse.", BTC: "Taux élevés : moins d'argent pour les placements risqués, et le BTC souffre souvent. Fed plus souple : il respire.", NASDAQ: "Taux élevés : la technologie souffre souvent. Fed plus souple : elle respire." } },
  { n: "Dollar", w: 3, mk: ["XAUUSD", "EURUSD", "GBPUSD", "NASDAQ"], re: /\b(le|du|au) (dollar|billet vert)\b(?! (canadien|australien|néo))|dollar américain/i, not: /huard|dollar canadien/i, le: "Dollar qui monte : l'or, l'euro et la livre ont tendance à baisser. Dollar qui baisse : l'inverse." },
  { n: "Or", w: 3, mk: ["XAUUSD"], re: /\b[ld]['’]or\b|\bonce\b|métaux précieux/i, le: "Regarde surtout la raison donnée : si elle vient du dollar, vérifie que le dollar va bien dans ce sens." },
  { n: "Bitcoin", w: 3, mk: ["BTC"], re: /\b(bitcoins?|btc)\b/i, le: "Une nouvelle sur le BTC peut lancer le mouvement, mais le prix revient souvent chercher la liquidité ensuite." },
  { n: "Piratage", w: 2, mk: ["BTC"], re: /pirat|exploit|faille|volé/i, only: /crypto(?!graph)|coinbase|binance|ethereum|bitcoin/i, le: "Un piratage peut faire peur sur le moment. Souvent la baisse est courte, avec de longues mèches." },
  { n: "Crypto", w: 1, mk: ["BTC"], re: /crypto(?!graph)|coinbase|binance|ethereum|stablecoin/i, le: "Nouvelle du monde crypto : effet sur le BTC souvent limité, sauf grosse surprise." },
  { n: "Bourse", w: 3, mk: ["NASDAQ", "BTC"], re: /wall street|nasdaq|s&p ?500|dow jones|nvidia|semi-conducteurs|\bpuces\b/i, le: "Technologie en hausse : bon signe pour le Nasdaq, et souvent pour le BTC. En baisse : prudence sur les deux." },
  { n: "Euro", w: 3, mk: ["EURUSD"], re: /\b(bce|eur\/usd)\b|zone euro|\bl['’]euro\b/i, le: "BCE ferme : l'euro se renforce souvent. BCE souple : il faiblit." },
  { n: "Livre", w: 3, mk: ["GBPUSD"], re: /livre sterling|gbp\/usd|banque d['’]angleterre|\bboe\b/i, le: "Banque d'Angleterre ferme : la livre se renforce souvent. Souple : elle faiblit." },
  { n: "Canada / Australie", w: 3, mk: ["AUDCAD"], re: /huard|dollar (canadien|australien)|banque du canada|\brba\b|banque (centrale|de réserve) (d['’])?austral/i, le: "Dollar canadien plus fort : AUDCAD descend. Dollar australien plus fort : AUDCAD monte." },
  { n: "Pétrole", w: 1, mk: ["AUDCAD"], re: /\b(le|du|prix du) (pétrole|brut)\b/i, le: "Pétrole en hausse : le dollar canadien se renforce souvent, donc AUDCAD a tendance à baisser." },
  { n: "Commerce", w: 3.5, mk: ["NASDAQ", "BTC", "AUDCAD"], re: /guerre commerciale|trêve commerciale|droits de douane|restrictions américaines/i, le: "Tensions commerciales : la technologie souffre souvent. Apaisement : elle respire.", m: { AUDCAD: "L'Australie vend beaucoup à la Chine. Tensions avec la Chine : le dollar australien faiblit souvent, donc AUDCAD descend.", BTC: "Tensions commerciales : les investisseurs prennent moins de risque, et le BTC baisse souvent avec la Bourse. Apaisement : l'inverse." } },
  { n: "Tensions", w: 2, mk: ["XAUUSD"], re: /\biran|israël|ukrain|kyiv|taïwan|navire de guerre|base américaine|ormuz|cessez-le-feu/i, le: "Quand la peur monte, l'argent va souvent vers l'or. Quand ça se calme, l'or peut rendre ce qu'il a gagné." },
];
const PM_UP = /progress|grimpe|bondit|hausse|monte|s['’]envole|rebondit|atteint|avance|se redress|gagne|porté/i, PM_DN = /recule|chute|baisse|plonge|s['’]affaibli|cède|perd|repli|dévisse|s['’]effondre|glisse|sous pression/i;
const PM_CAUSE = /\b(alors que|après|face (à|aux)|grâce|porté|sur fond|avant|en raison|à cause|suite (à|aux)|sous l['’]effet|dans l['’]attente)\b/i;
const PM_MOU = /magazine|bilan|prévisions? .*20\d\d|\bregistre\b|façons|questions|révolutionnaire|prochaine décennie/i; // dossiers et avis : rien qui bouge aujourd'hui

const pmTags = (t) => PM_SUJ.filter((s) => s.re.test(t) && (!s.only || s.only.test(t)) && !(s.not && s.not.test(t)));
/* sens annoncé par le titre : le premier mot de mouvement compte (« l'or progresse alors que le dollar recule » = hausse) */
function pmDir(t) { const u = t.search(PM_UP), d = t.search(PM_DN); return u < 0 && d < 0 ? 0 : d < 0 || (u >= 0 && u < d) ? 1 : -1; }
/* le titre qui explique ce mouvement : ce marché en sujet, même sens, une raison donnée, publié pendant le mouvement */
const PM_SELF = { DXY: "Dollar", XAUUSD: "Or", BTC: "Bitcoin", NASDAQ: "Bourse", EURUSD: "Euro", GBPUSD: "Livre" };
function pmWhy(m, x, news) {
  if (!x || x.k === "calme" || !PM_SELF[m]) return null;
  const re = PM_SUJ.find((s) => s.n === PM_SELF[m]).re;
  return news.find((n) => { const i = n.t.search(re); return i >= 0 && i < 24 && n.at >= x.from && n.at <= x.t + 6 * 36e5 && pmDir(n.t) === Math.sign(x.pc) && PM_CAUSE.test(n.t); }) || null;
}
/* les nouvelles d'un marché, la plus utile d'abord : le sujet, un vrai mouvement, une raison, et la fraîcheur */
function pmFor(m, news, now = Date.now()) {
  return news.map((n) => {
    const g = pmTags(n.t).filter((s) => !m || s.mk.includes(m)).sort((a, b) => b.w - a.w), h = (now - n.at) / 36e5;
    return { n, g, p: g.length ? g[0].w + (m && g.some((s) => s.n === PM_SELF[m]) ? 2 : 0) + (pmDir(n.t) ? 1 : 0) + (PM_CAUSE.test(n.t) ? 1 : 0) - (PM_MOU.test(n.t) || /\?\s*$/.test(n.t) ? 4 : 0) - h / 16 : -9, h };
  }).filter((x) => x.g.length && x.h < 60 && x.p > 0).sort((a, b) => b.p - a.p);
}
/* variation sur 24 h de cotation, comparée à celles des 3 dernières semaines */
function pmMove(B, now = Date.now()) {
  if (!B || B.length < 60) return null;
  const c = B.map((b) => b.c), n = B.length - 1, ch = (i) => (c[i] / c[i - 24] - 1) * 100, H = [];
  for (let i = n - 24; i >= 24; i -= 6) H.push(Math.abs(ch(i)));
  const usual = H.reduce((a, b) => a + b, 0) / H.length, pc = ch(n), r = Math.abs(pc) / usual;
  return { px: c[n], pc, usual, t: B[n].t, from: B[n - 24].t, shut: now - B[n].t > 3 * 36e5, k: r >= 1.8 ? "fort" : r < 0.35 ? "calme" : "normal" };
}
const pmPc = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
const pmAgo = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 6e4)); return m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
const pmSrc = (n) => `<a href="${esc(n.u)}" target="_blank" rel="noopener noreferrer">${esc(n.t)}</a><small>${esc(n.s)} · ${pmAgo(n.at)}</small>`;

/* le lien entre deux marchés tient-il en ce moment ? Corrélation des variations d'heure en heure sur les 5 derniers jours cotés */
function pmLink(A, B, s) {
  if (!A || !B) return null;
  const mp = new Map(B.map((b) => [b.t, b.c])), X = [], Y = [];
  for (let i = A.length - 1; i > 0 && X.length < 120; i--) { const p = mp.get(A[i].t), q = mp.get(A[i - 1].t); if (p && q && A[i].t - A[i - 1].t === 36e5) { X.push(A[i].c / A[i - 1].c - 1); Y.push(p / q - 1); } }
  if (X.length < 60) return null;
  const av = (L) => L.reduce((a, b) => a + b, 0) / L.length, mx = av(X), my = av(Y);
  let xy = 0, xx = 0, yy = 0; X.forEach((v, i) => { const a = v - mx, b = Y[i] - my; xy += a * b; xx += a * a; yy += b * b; });
  const r = (xy / Math.sqrt(xx * yy)) * s; return { r, k: r >= 0.5 ? "fort" : r >= 0.25 ? "moyen" : "faible" };
}
/* ce marché est-il poussé dans un sens par celui qui le guide ? 1 hausse, -1 baisse, 0 rien de net */
function pmWind(m) {
  const I = PM_INF[m], d = I.par && PM.px[I.par]; if (!d) return null;
  const L = pmLink(PM.b[m], PM.b[I.par], I.s), v = d.shut || d.k === "calme" ? 0 : Math.sign(d.pc) * I.s;
  return { d, L, v: L && L.k === "faible" ? 0 : v, raw: v };
}
const pmEv = (m, h = 24) => uniqEv(getEvents().filter((e) => e.prem !== false && e.time && minutesUntil(e) > -30 && minutesUntil(e) < h * 60 && evMarkets(e).includes(m))).sort((a, b) => minutesUntil(a) - minutesUntil(b))[0];
/* l'état d'un marché en deux mots, pour la tuile et la fiche */
function pmState(m) {
  const x = PM.px[m], r = PM.an[m];
  if (!r) return r === null ? ["off", "Pas de données"] : ["off", "Lecture…"];
  if (r.dq.k === "bad") return ["bad", "Pas de trade"];
  if (!r.zone) return ["bad", "Pas de zone"];
  if (x && x.shut) return ["off", "Fermé"];
  if (!r.day) return ["off", "Hors plan"];
  if (r.dq.k === "warn" || pmEv(m, 12)) return ["warn", "Prudence"];
  if (anNow(r, m).k === "stop") return ["off", "Trop tard"];
  return r.where === "En cours" ? ["off", "J'attends"] : ["ok", r.where === "Proche" ? "Zone proche" : "Dans la zone"];
}
/* petite courbe des 48 dernières heures cotées */
function pmSpark(B) {
  if (!B || B.length < 48) return "";
  const c = B.slice(-48).map((b) => b.c), lo = Math.min(...c), hi = Math.max(...c), P = c.map((v, i) => [2 + (i / 47) * 94, 25 - ((v - lo) / (hi - lo || 1)) * 22]);
  return `<svg class="pm-sp" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points="${P.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}"/></svg>`;
}
const pmAr = (v) => (v > 0 ? "▲" : v < 0 ? "▼" : "–"), pmC = (v) => (v > 0 ? "pos" : v < 0 ? "neg" : "");
/* pastille du marché : une paire montre ses deux devises, la première devant */
const PM_BG = { XAUUSD: ["Au"], BTC: ["₿"], NASDAQ: ["NQ"], EURUSD: ["€", "$"], GBPUSD: ["£", "$"], AUDCAD: ["A$", "C$"] };
const pmBadge = (m) => `<span class="pm-bg ${PM_BG[m].length > 1 ? "duo" : ""}" aria-hidden="true">${PM_BG[m].map((s) => `<i>${s}</i>`).join("")}</span>`;
/* barre centrée : le mouvement du jour comparé à une journée habituelle (demi-barre = une journée normale, pleine = le double ou plus) */
function pmBar(x) { const w = x ? Math.min(1, Math.abs(x.pc) / x.usual / 2) * 50 : 0; return `<span class="pm-br" aria-hidden="true"><i class="${x ? pmC(x.pc) : ""}" style="width:${w.toFixed(1)}%;${x && x.pc < 0 ? "right" : "left"}:50%"></i></span>`; }
function pmTile(m) {
  const x = PM.px[m], [k, t] = pmState(m);
  return `<button type="button" class="pm-t t-${k} ${PM.m === m ? "on" : ""}" data-pm-m="${m}" aria-pressed="${PM.m === m}">${pmBadge(m)}<span class="pm-nm"><b>${PM_INF[m].n}</b><em>${t}</em></span>${pmSpark(PM.b[m])}<span class="pm-v"><b class="pm-p ${x ? pmC(x.pc) : ""}">${x ? pmPc(x.pc) : x === null ? "—" : "…"}</b>${pmBar(x)}</span></button>`;
}
/* le dollar : la boussole, et ce que ça pousse */
function pmCompass() {
  const D = PM.px.DXY; if (!D) return `<div class="pm-d"><div><small>Ta boussole</small><b>Dollar ${D === null ? "indisponible" : "…"}</b></div></div>`;
  const v = D.shut || D.k === "calme" ? 0 : Math.sign(D.pc);
  return `<div class="pm-d"><div><small>Ta boussole</small><b>Dollar <span class="${pmC(D.pc)}">${pmPc(D.pc)}</span></b><span>${D.shut ? `Marché fermé${[0, 6].includes(weekdayOf(isoToday())) ? " : il reprend dimanche à 17h" : ""}.` : v ? `Il ${v > 0 ? "monte" : "baisse"}. D'habitude, ça ${v > 0 ? "pèse sur" : "aide"} :` : "Il est calme : il ne pousse rien pour l'instant."}</span></div>
    ${v ? `<div class="pm-dv">${["XAUUSD", "EURUSD", "GBPUSD", "NASDAQ"].map((m) => { const w = pmWind(m); return w && w.L && w.L.k === "faible" ? `<span class="chip dim" title="Le lien ne tient pas ces derniers jours">${PM_INF[m].n} · lien faible</span>` : `<span class="chip">${PM_INF[m].n} <i class="${pmC(-v)}">${pmAr(-v)}</i></span>`; }).join("")}</div>` : ""}</div>`;
}
/* 1 · ce qui se passe */
function pmWhat(m) {
  const I = PM_INF[m], x = PM.px[m]; if (!x) return `<p>${x === null ? "Prix indisponible pour l'instant. Touche « Relire »." : "Je lis le prix…"}</p>`;
  const w = pmWhy(m, x, PM.news || []), dir = x.pc > 0 ? "monte" : "baisse", past = x.pc > 0 ? "monté" : "baissé", v = pmPc(Math.abs(x.pc)).replace("+", "");
  const p = x.k === "calme" ? `<b>${I.le} bouge peu</b> (${pmPc(x.pc)} sur 24 h de cotation).` : x.shut ? `<b>${I.le} a ${past} de ${v}</b> sur sa dernière journée.` : `<b>${I.le} ${dir} de ${v}</b> en 24 h.`;
  return `<p>${p} D'habitude, c'est environ ${fmtNum(x.usual, 1)} % par jour${x.k === "fort" ? " : <b>c'est un gros mouvement</b>" : ""}.${x.shut ? " Marché fermé en ce moment." : ""}</p>
    ${w ? `<div class="pm-q"><small>L'explication donnée par la presse</small>${pmSrc(w)}</div>` : x.k === "calme" ? "" : `<p class="note">Aucun titre récent n'explique ce mouvement. C'est normal : le prix bouge souvent juste pour aller chercher de la liquidité.</p>`}`;
}
/* 2 · pourquoi : le lien à connaître, et s'il tient en ce moment */
function pmLesson(m) {
  const I = PM_INF[m], w = pmWind(m), P = I.par && PM_INF[I.par];
  const st = w && w.L ? { fort: ["ok", "Le lien tient bien ces 5 derniers jours"], moyen: ["gold", "Le lien tient à moitié ces 5 derniers jours"], faible: ["dim", "Le lien ne tient pas ces 5 derniers jours : ne t'y fie pas"] }[w.L.k] : null;
  const box = (n, v, l) => `<span class="pm-n1"><small>${l}</small><b>${n} <i class="${pmC(v)}">${pmAr(v)}</i></b></span>`, v = w && w.raw ? Math.sign(w.d.pc) : 1;
  return `${P ? `<div class="pm-ch">${box(P.n, v, w && w.raw ? "En ce moment" : "Quand")}<u aria-hidden="true">→</u>${box(I.n, v * I.s, "souvent")}</div>` : ""}<p>${I.pq}</p>${st ? `<span class="chip ${st[0]}">${st[1]}</span>` : ""}`;
}
/* 3 · ta lecture : la même que l'Analyse */
function pmRead(m) {
  const r = PM.an[m]; if (!r) return `<p>${r === null ? "Lecture indisponible pour l'instant." : "Je lis ta zone…"}</p>`;
  const n = anNow(r, m), z = r.zone, f = anF(r);
  return `${z ? `<p><b>${zK(z, "FVG", "OB")} ${z.tf} ${zAdj(z)}, en ${z.side.toLowerCase()}.</b> Tu cherches des ${r.dir === 1 ? "achats" : "ventes"}, entre ${f(z.bot)} et ${f(z.top)}.</p>${anFib(r)}` : ""}<p class="pm-now"><b>${esc(n.t)}.</b> ${esc(n.s)}</p>`;
}
/* 4 · ce que tu adaptes aujourd'hui : du plus important au moins important, quatre points au plus */
function pmAdapt(m) {
  const I = PM_INF[m], r = PM.an[m], x = PM.px[m]; if (!r) return [];
  const L = [], e = pmEv(m), w = pmWind(m), z = r.zone, f = anF(r), buy = r.dir === 1, stop = r.dq.k === "bad", par = I.par && PM_INF[I.par];
  if (stop) L.push(["bad", "Pas de trade aujourd'hui", `${r.dq.reasons.filter((q) => q.k === "bad").map((q) => q.s || q.t).join(", ")}. Lis le graphique pour t'entraîner, sans entrer.`]);
  else if (!r.day) L.push(["off", "Aujourd'hui, tu prépares seulement", "Ce n'est pas un jour de ton plan pour ce marché. Trace ta zone, tu seras en avance."]);
  if (!z && r.con) { L.push(["bad", "Laisse ce marché de côté", `${zK(r.con, "La FVG", "L'OB")} ${r.con.tf} demande des ${anGo(r.con.dir)}, mais le Daily est ${anBT(r.bias)} : ce serait contre la tendance.`]); return L; }
  if (!z) { L.push(["bad", "Laisse ce marché de côté", `${r.lost ? lostSay(r) + " " : ""}Aucune zone valable du bon côté du Fibonacci : pas de zone, pas de trade.`]); return L; }
  if (r.hold) L.push(["warn", r.al ? holdT(r) : `Attends que le ${pdN(r.pd.d)} soit pris`, pdWait(r)]);
  else if (r.pd && r.pd.d) L.push([r.pd.hit ? "off" : "ok", r.pd.hit ? "Liquidité du jour déjà prise" : `Liquidité à viser : ${pdN(r.pd.d)} ${f(r.pd.tgt)}`, pdSay(r)]);
  if (e) { const T = toMin(e.time), q = e.date === isoToday() ? "" : " demain"; L.push(["warn", `${e.title} à ${e.time}${q}`, `Pas de nouvelle entrée dès ${fromMin(T - 30)}. Trade ouvert : breakeven ou fermé avant. Laisse passer le spike, puis attends une clôture après ${fromMin(T + 30)}.`]); }
  if (w && w.v) {
    const ok = w.v === r.dir, mv = `${par.le} ${w.d.pc > 0 ? "monte" : "baisse"}`;
    L.push(ok ? ["ok", `${mv} : ça va dans ton sens`, `C'est un plus pour tes ${buy ? "achats" : "ventes"}, jamais une raison d'entrer. La séquence complète reste obligatoire.`]
      : ["warn", `${mv} : ça va contre ton idée`, `Ta tendance ne change pas, car elle vient du Daily et de ta zone. Mais sois plus exigeant : séquence complète, et breakeven dès 1R.`]);
  } else if (w && w.L && w.L.k === "faible" && w.raw) L.push(["off", `Ne te fie pas ${I.par === "DXY" ? "au dollar" : "au Nasdaq"} aujourd'hui`, `Ces derniers jours, ${I.le.replace(/^L/, "l")} ne le suit pas. Lis seulement ton graphique.`]);
  if (x && x.k === "fort" && !x.shut) L.push(["warn", "Ne cours pas après le mouvement", `Il a déjà fait plus que sa journée normale. Laisse le prix ${r.where === "En cours" ? "revenir dans ta zone" : "te donner une vraie prise de liquidité"}.`]);
  if (stop) L.push(["off", "Entraîne-toi sur ta zone", `Elle va de ${f(z.bot)} à ${f(z.top)}. Note ce que fait le prix quand il y arrive, tu compareras avec ta stratégie.`]);
  else if (r.x.n === 0) {
    const inn = r.px <= z.top && r.px >= z.bot, past = buy ? r.px < z.bot : r.px > z.top, edge = buy ? z.top : z.bot;
    L.push(inn ? ["ok", `Passe en ${RULE.ltf.join(", puis ")}`, "Le prix est dans ta zone. Repère la liquidité qu'il peut aller prendre."] : past ? ["warn", "Vérifie que ta zone tient encore", `Le prix l'a dépassée. Une clôture ${z.tf} ${buy ? "sous" : "au-dessus de"} ${f(buy ? z.bot : z.top)} l'annule.`]
      : ["off", `Mets une alerte à ${f(edge)}`, `Il reste ${fmtNum((Math.abs(r.px - edge) / r.px) * 100, 2)} % avant ta zone. Inutile de rester devant l'écran.`]);
  } else { const n = anNow(r, m); L.push([n.k === "go" ? "ok" : n.k === "stop" ? "bad" : "off", n.t, n.s]); }
  return L.slice(0, 4);
}
function pmNews(m) {
  if (!PM.news) return `<p class="note">${PM.err ? "Nouvelles indisponibles pour l'instant." : "Je cherche les nouvelles…"}</p>`;
  const L = pmFor(PM.all ? null : m, PM.news).slice(0, PM.all ? 12 : 3);
  return `${L.length ? `<ul class="pm-nl">${L.map(({ n, g }) => `<li><span class="chip dim">${esc(g[0].n)}</span><div>${pmSrc(n)}<p><b>Comment le lire :</b> ${(!PM.all && g[0].m && g[0].m[m]) || g[0].le}</p></div></li>`).join("")}</ul>` : `<p class="note">Rien d'important pour ce marché ces derniers jours. Pas de nouvelle, c'est aussi une information : lis seulement ton graphique.</p>`}
    <button type="button" class="btn ghost" data-pm="all">${PM.all ? `Seulement ${PM_INF[m].le.replace(/^L/, "l")}` : "Toutes les nouvelles de mes marchés"}</button>`;
}
function pmInner() {
  if (!PM.m) PM.m = [0, 6].includes(weekdayOf(isoToday())) ? "BTC" : "XAUUSD";
  const m = PM.m, I = PM_INF[m], old = PM.newsAt && Date.now() - PM.newsAt > 5 * 36e5, [k, st] = pmState(m), A = pmAdapt(m);
  const step = (t, h) => `<div class="pm-s"><h3>${t}</h3>${h}</div>`, x = PM.px[m], T = [["bref", "En bref"], ["pq", "Pourquoi"], ["zone", "Ma zone"], ["news", "Nouvelles"]];
  return `<div class="sec-head"><div><h2>Point marché</h2><p class="note">${PM.at ? `Prix à ${anHm(PM.at)}` : "Lecture des prix"}${PM.newsAt ? ` · <span class="${old ? "k-warn" : ""}">nouvelles ${pmAgo(PM.newsAt)}</span>` : ""}</p></div><button type="button" class="btn ghost" data-pm="go" ${PM.busy ? "disabled" : ""}>${PM.busy ? "Lecture…" : "Relire"}</button></div>
    ${pmCompass()}
    <div class="pm-w"><div class="pm-ts" role="group" aria-label="Choisis un marché">${PM_MK.map(pmTile).join("")}</div>
    <div class="pm-f" id="pmF"><div class="pm-fh">${pmBadge(m)}<div><h2>${I.n}</h2><span class="pm-st t-${k}">${st}</span></div><div class="pm-big"><b class="${x ? pmC(x.pc) : ""}">${x ? pmPc(x.pc) : "…"}</b><small>sur 24 h</small></div></div>
      <div class="seg pm-sg" role="group" aria-label="Que veux-tu voir ?">${T.map(([v, t]) => `<button type="button" data-pm-t="${v}" class="${PM.t === v ? "on" : ""}" aria-pressed="${PM.t === v}">${t}</button>`).join("")}</div>
      <div class="pm-g">${PM.t === "pq" ? pmLesson(m) : PM.t === "zone" ? pmRead(m) : PM.t === "news" ? pmNews(m) : `${step("Ce qui se passe", pmWhat(m))}${step("Ce que tu fais aujourd'hui", A.length ? `<ol class="pm-a">${A.map(([c, t, s]) => `<li class="k-${c}"><b>${esc(t)}</b><span>${esc(s)}</span></li>`).join("")}</ol>` : "<p>Je prépare ton plan…</p>")}`}</div>
      <button type="button" class="btn ghost" data-pm="an">Ouvrir l'analyse complète</button></div></div>`;
}
const pointHtml = () => `<section class="card pm" id="point" aria-label="Point marché">${pmInner()}</section>`;
function pmShow() { const b = document.getElementById("point"); if (b) b.innerHTML = pmInner(); }

async function pmLoadNews() {
  let last;
  for (const u of SERVED ? [PM_URL, "data/infos.json"] : ["data/infos.json"]) {
    try {
      const r = await fetch(u, { cache: "no-store" }); if (!r.ok) throw new Error("HTTP " + r.status);
      const j = await r.json(); if (!j.ok || !Array.isArray(j.items)) throw new Error("vide");
      PM.news = j.items.filter((n) => n && n.t && /^https:\/\//.test(n.u) && n.at); PM.newsAt = j.fetched; PM.err = ""; return;
    } catch (e) { last = e; }
  }
  PM.err = last.message;
}
async function pointLoad(force) {
  if (PM.busy || (!force && Date.now() - PM.at < 5 * 6e4)) return;
  PM.busy = true; pmShow();
  const one = async (m) => {
    try {
      if (m === "DXY") { PM.b[m] = await liveBars(m, "H1"); PM.px[m] = pmMove(PM.b[m]); }
      else { const D = await loadBars(m); PM.b[m] = D.H1; PM.px[m] = pmMove(D.H1); PM.an[m] = analyse(D, m); }
    } catch (e) { if (!PM.px[m]) { PM.px[m] = null; PM.an[m] = null; } }
    pmShow();
  };
  const line = async (L) => { for (const m of L) await one(m); };
  // Kraken limite les rafales : ses marchés passent l'un après l'autre, les autres sources en même temps
  await Promise.all([pmLoadNews().then(pmShow), line(["DXY", "EURUSD", "GBPUSD", "AUDCAD"]), line(["XAUUSD", "NASDAQ"]), line(["BTC"])]);
  PM.at = Date.now(); PM.busy = false; pmShow();
}
function bindPoint(view) {
  const b = view.querySelector("#point"); if (!b) return;
  b.addEventListener("click", (e) => {
    const x = e.target.closest("[data-pm],[data-pm-m],[data-pm-t]"); if (!x) return;
    if (x.dataset.pmT) { PM.t = x.dataset.pmT; pmShow(); const t = b.querySelector(`[data-pm-t="${PM.t}"]`); if (t) t.focus({ preventScroll: true }); return; }
    if (x.dataset.pmM) { PM.m = x.dataset.pmM; PM.all = false; pmShow(); const t = b.querySelector(`[data-pm-m="${PM.m}"]`); if (t) t.focus({ preventScroll: true }); const f = document.getElementById("pmF"); if (f && f.getBoundingClientRect().top > window.innerHeight * 0.6) f.scrollIntoView({ behavior: "smooth", block: "start" }); }
    else if (x.dataset.pm === "go") pointLoad(true);
    else if (x.dataset.pm === "all") { PM.all = !PM.all; pmShow(); }
    else { A.market = PM.m; location.hash = "#analyse"; }
  });
  pointLoad();
}
