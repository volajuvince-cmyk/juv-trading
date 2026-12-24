/* (fichier renommé : les bloqueurs de publicité bloquent tout fichier appelé « analyse.js »)
   Module G — Analyse de marché (phase 5) : lecture mécanique de la séquence de Juvince, à comparer avec sa préparation.
   BTC et or : Binance. EURUSD et GBPUSD : Kraken. AUDCAD et DXY : calculés à partir des paires de Kraken.
   NASDAQ : contrat qui suit l'indice (Hyperliquid). US30 et synthétiques : import des bougies (CSV).
   Stratégie 3.0 : FVG H4 (sinon H1) dans la bonne zone Fibonacci, puis confirmation M30 / M15 (exec.js). Aucun signal. */
"use strict";

const A = { market: "BTC", busy: false, res: null, err: null, tf: "M15" };
const TFS = [["H4", "H4"], ["H1", "H1"], ["M15", "M15"]];
const TRADE_DAYS = Object.fromEntries(MK.map((m) => [m.id, m.days]));

/* ═════════ données ═════════ */
async function binance(interval, limit, symbol = "BTCUSDT") {
  const urls = [`https://data-api.binance.vision/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`, `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`];
  let last;
  for (const u of urls) {
    try { const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); const j = await r.json(); return j.map((k) => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] })); }
    catch (e) { last = e; }
  }
  throw new Error("Binance ne répond pas (" + (last && last.message) + ")");
}
async function kraken(min, pair) {
  let j = null;
  for (let a = 0; a < 4; a++) {
    const r = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${min}`);
    if (!r.ok) throw new Error("Kraken ne répond pas (HTTP " + r.status + ")");
    j = await r.json();
    if (!(j.error && j.error.length)) break;
    if (a === 3 || !/Too many|limit/i.test(j.error[0])) throw new Error("Kraken : " + j.error[0]);
    await new Promise((ok) => setTimeout(ok, 1500 * (a + 1))); // Kraken demande de ralentir
  }
  const k = Object.keys(j.result).find((x) => x !== "last");
  return cleanFx(j.result[k].map((b) => ({ t: b[0] * 1000, o: +b[1], h: +b[2], l: +b[3], c: +b[4] })));
}
/* Kraken cote aussi le week-end et laisse parfois des mèches aberrantes : on garde les heures du vrai forex
   (dimanche 22 h → vendredi 22 h UTC) et on ramène une mèche démesurée à une taille plausible */
/* mèche max = 1 fois la bougie médiane autour : réglage le plus proche des vraies bougies sur 2 ans (Yahoo) */
function cleanFx(B, wick = 1) {
  const open = (b) => { const d = new Date(b.t), w = d.getUTCDay(), h = d.getUTCHours(); return !(w === 6 || (w === 5 && h >= 22) || (w === 0 && h < 22)); };
  // une cotation folle (ex. USDCAD à 1,06 le 20/11/2026 sur Kraken) : la bougie est retirée
  const mid = (l) => l.sort((x, y) => x - y)[l.length >> 1], rg = mid(B.map((b) => b.h - b.l));
  const sane = (b, i, l) => { const m = mid(l.slice(Math.max(0, i - 5), i + 6).map((x) => x.c)); return Math.abs(b.c - m) < 8 * rg && Math.abs(b.o - m) < 8 * rg; };
  const O = B.filter(open).filter(sane), r = O.map((b) => b.h - b.l);
  return O.map((b, i) => {
    const near = r.slice(Math.max(0, i - 15), i + 16).sort((x, y) => x - y), lim = wick * near[Math.floor(near.length / 2)], hi = Math.max(b.o, b.c), lo = Math.min(b.o, b.c);
    return { ...b, h: Math.min(b.h, hi + lim), l: Math.max(b.l, lo - lim) };
  });
}
/* contrat perpétuel qui suit le Nasdaq 100 ; il cote aussi la nuit et le week-end, on garde les heures du marché */
async function hyper(iv, n, coin) {
  const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval: iv, startTime: Date.now() - n * 1.5 * { "1d": 86400000, "4h": 14400000, "1h": 3600000, "15m": 900000, "5m": 300000 }[iv], endTime: Date.now() } }) });
  if (!r.ok) throw new Error("source du NASDAQ indisponible (HTTP " + r.status + ")");
  return cleanFx((await r.json()).map((b) => ({ t: b.t, o: +b.o, h: +b.h, l: +b.l, c: +b.c })), 5);
}
/* marchés calculés. DXY = formule officielle (6 devises) ; couronne suédoise : taux du jour de la BCE.
   Hauts et bas estimés à mi-chemin des extrêmes possibles : vérifié sur 250 jours, écart médian ≈ 0,1 point de DXY */
const CALC = {
  DXY: { k: 50.14348112, w: { EURUSD: -0.576, USDJPY: 0.136, GBPUSD: -0.119, USDCAD: 0.091, USDCHF: 0.036 }, sek: 0.042 },
  AUDCAD: { k: 1, w: { AUDUSD: 1, USDCAD: 1 } },
};
async function calcBars(id, min) {
  const C = CALC[id], ps = Object.keys(C.w), maps = [];
  // le yen est trop peu échangé sur Kraken sous le Daily : on le lit ailleurs
  const ivH = { 240: "4h", 60: "1h", 15: "15m", 5: "5m" }[min];
  for (const p of ps) maps.push(new Map((await (p === "USDJPY" && ivH ? once(`h|JPY|${min}`, () => hyper(ivH, 700, "xyz:JPY")) : once(`k|${p}|${min}`, () => kraken(min, p)))).map((b) => [b.t, b])));
  let sek = null, days = [];
  if (C.sek) {
    sek = await once("sek", async () => { const r = await fetch(`https://api.frankfurter.dev/v1/${new Date(Date.now() - 1100 * 86400000).toISOString().slice(0, 10)}..?base=USD&symbols=SEK`); if (!r.ok) throw new Error("taux de la couronne suédoise indisponible"); return (await r.json()).rates; });
    days = Object.keys(sek).sort();
  }
  let di = 0;
  return [...maps[0].keys()].sort((a, b) => a - b).map((t) => {
    const bs = maps.map((x) => x.get(t)); if (bs.some((b) => !b)) return null;
    let k = C.k;
    if (sek) { const d = new Date(t).toISOString().slice(0, 10); while (di + 1 < days.length && days[di + 1] <= d) di++; k *= Math.pow(sek[days[di]].SEK, C.sek); }
    const f = (g) => bs.reduce((a, b, i) => a * Math.pow(g(b, C.w[ps[i]]), C.w[ps[i]]), k), o = f((b) => b.o), c = f((b) => b.c), hi = Math.max(o, c), lo = Math.min(o, c);
    return { t, o, c, h: (hi + f((b, w) => (w > 0 ? b.h : b.l))) / 2, l: (lo + f((b, w) => (w > 0 ? b.l : b.h))) / 2 };
  }).filter(Boolean);
}
/* même demande dans les 2 minutes = même réponse */
const ONCE = {};
function once(key, get) {
  const o = ONCE[key];
  if (o && Date.now() - o.at < 120000) return o.p;
  const p = get(); ONCE[key] = { at: Date.now(), p };
  p.catch(() => { delete ONCE[key]; });
  return p;
}
/* d'où viennent les bougies, en une phrase */
const liveNote = (m) => ({ XAUUSD: "Or lu sur PAXG, un jeton adossé à l'or : jusqu'à 1 % d'écart avec ton XAUUSD.", BTC: "Bougies de Binance.", DXY: "DXY calculé avec sa formule officielle : jusqu'à 0,5 point d'écart avec TradingView.", AUDCAD: "AUDCAD calculé avec AUDUSD et USDCAD : une vingtaine de pips d'écart possibles.", NASDAQ: "NASDAQ lu sur un contrat qui suit l'indice : les niveaux peuvent différer de ton courtier." }[m] || "Bougies de Kraken : quelques pips d'écart possibles avec ton courtier.");
/* semaines du lundi au vendredi, à partir du Daily */
function weeksFrom(D) {
  const out = [];
  D.forEach((b) => {
    const d = new Date(b.t), t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)), w = out[out.length - 1];
    if (w && w.t === t) { w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; } else out.push({ ...b, t });
  });
  return out;
}
const LIVE_IV = { W: ["1w", 10080, 300], D: ["1d", 1440, 300], H4: ["4h", 240, 500], H1: ["1h", 60, 500], M15: ["15m", 15, 500], M5: ["5m", 5, 500] };
const TF_MS = { W: 5 * 86400000, D: 86400000, H4: 14400000, H1: 3600000, M15: 900000, M5: 300000 };
/* seules les bougies clôturées sont lues */
const closed = (B, tf, src7 = false) => B.filter((b) => b.t + (tf === "W" && src7 ? 7 * 86400000 : TF_MS[tf]) <= Date.now());
/* bougies en direct d'un marché à lecture automatique ; la dernière peut être en cours */
function liveBars(market, tf) {
  const [src, ...rest] = (mkOf(market).auto || "").split(":"), sym = rest.join(":"), iv = LIVE_IV[tf];
  if (src === "binance") return once(`b|${sym}|${tf}`, () => binance(iv[0], iv[2], sym));
  if (src && tf === "W") return liveBars(market, "D").then(weeksFrom);
  if (src === "kraken") return once(`k|${sym}|${iv[1]}`, () => kraken(iv[1], sym));
  if (src === "calc") return calcBars(sym, iv[1]);
  if (src === "hl") return once(`h|${sym}|${tf}`, () => hyper(iv[0], tf === "D" ? 700 : iv[2], sym));
  return Promise.reject(new Error("pas de source automatique pour " + market));
}
const csvComplete = (market) => { const c = (DB.get("csv", {})[market]) || {}; return TFS.every(([k]) => c[k] && c[k].length >= 30); };
const isLive = (market) => !!mkOf(market).auto && !(market === "XAUUSD" && csvComplete("XAUUSD"));
async function loadBars(market) {
  // or : tes bougies importées si elles sont complètes, sinon PAXG/USDT (or physique tokenisé)
  if (isLive(market)) {
    const all = [];
    for (const t of ["D", "H4", "H1", "M15"]) all.push(await liveBars(market, t)); // l'une après l'autre : Kraken limite les rafales
    const [D, H4, H1, M15] = all;
    return { D: closed(D, "D"), H4: closed(H4, "H4"), H1: closed(H1, "H1"), M15: closed(M15, "M15"), px: M15[M15.length - 1].c, live: true, proxy: market === "XAUUSD" };
  }
  const c = (DB.get("csv", {})[market]) || {};
  const miss = TFS.filter(([k]) => !(c[k] && c[k].length >= 30)).map(([, n]) => n);
  if (miss.length) throw new Error("Bougies manquantes : " + miss.join(", ") + ". Importe-les ci-dessous (au moins 30 bougies par unité).");
  // toutes les unités doivent finir à peu près au même moment, sinon l'analyse mélangerait deux périodes
  const ends = TFS.map(([k, n]) => [n, c[k][c[k].length - 1].t]);
  const ref = c.M15[c.M15.length - 1].t;
  const off = ends.filter(([n, t]) => Math.abs(ref - t) > 1.5 * 86400000).map(([n]) => n);
  if (off.length) throw new Error(`Les bougies ne couvrent pas la même période : ${off.join(", ")} ne finissent pas au même moment que le M15. Réimporte les 3 unités le même jour.`);
  return { D: null, H4: c.H4, H1: c.H1, M15: c.M15, px: c.M15[c.M15.length - 1].c, live: false };
}
function csvStatus(market) {
  const c = (DB.get("csv", {})[market]) || {};
  return TFS.map(([k, n]) => ({ k, n, count: (c[k] || []).length, last: (c[k] || []).length ? c[k][c[k].length - 1].t : null }));
}
function parseCSV(txt) {
  const lines = txt.trim().split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const delim = lines[0].includes(";") ? ";" : lines[0].includes("\t") ? "\t" : ",";
  const split = (l) => l.split(delim).map((x) => x.trim().replace(/^"|"$/g, ""));
  let head = split(lines[0]).map((h) => h.toLowerCase());
  let start = 1;
  const idx = (re, def) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? i : def; };
  let iT, iO, iH, iL, iC;
  if (head.some((h) => /open|ouverture|high|haut/.test(h))) {
    iT = idx(/time|date|epoch|heure/, 0); iO = idx(/^open|ouverture/, 1); iH = idx(/^high|haut/, 2); iL = idx(/^low|bas/, 3); iC = idx(/^close|clôture|cloture/, 4);
  } else { iT = 0; iO = 1; iH = 2; iL = 3; iC = 4; start = 0; }
  const out = [];
  for (let i = start; i < lines.length; i++) {
    const f = split(lines[i]);
    const nb = (s) => parseFloat(String(s).replace(/\s/g, "").replace(",", "."));
    let t = f[iT], tm;
    if (/^\d+(\.\d+)?$/.test(t)) { tm = +t; if (tm < 1e12) tm *= 1000; } else tm = Date.parse(t);
    const b = { t: tm, o: nb(f[iO]), h: nb(f[iH]), l: nb(f[iL]), c: nb(f[iC]) };
    if (!isNaN(b.t) && [b.o, b.h, b.l, b.c].every((x) => !isNaN(x))) out.push(b);
  }
  out.sort((a, b) => a.t - b.t);
  return out.filter((b, i) => i === 0 || b.t !== out[i - 1].t);
}

/* ═════════ moteur : ATR, structure de Dow (règles validées), FVG ═════════ */
function atrArr(B, n = 14) {
  const out = []; let a = null;
  B.forEach((b, i) => {
    const tr = i ? Math.max(b.h - b.l, Math.abs(b.h - B[i - 1].c), Math.abs(b.l - B[i - 1].c)) : b.h - b.l;
    a = a == null ? tr : (a * (n - 1) + tr) / n;
    out.push(a);
  });
  return out;
}
function structure(B, pLen = 3) {
  let st = 0, prot = null, protI = null, brkI = null, phUsed = false, plUsed = false, ext = null;
  const ph = [], pl = [], events = [];
  const hiFrom = (a, b) => { let v = -Infinity, k = a; for (let j = a; j <= b; j++) if (B[j].h > v) { v = B[j].h; k = j; } return [v, k]; };
  const loFrom = (a, b) => { let v = Infinity, k = a; for (let j = a; j <= b; j++) if (B[j].l < v) { v = B[j].l; k = j; } return [v, k]; };
  for (let i = 0; i < B.length; i++) {
    const c = i - pLen;
    if (c - pLen >= 0) {
      let isH = true, isL = true;
      for (let j = c - pLen; j <= c + pLen; j++) {
        if (j === c) continue;
        if ((j < c && B[j].h >= B[c].h) || (j > c && B[j].h > B[c].h)) isH = false;
        if ((j < c && B[j].l <= B[c].l) || (j > c && B[j].l < B[c].l)) isL = false;
      }
      if (isH) { ph.push({ p: B[c].h, i: c }); phUsed = false; }
      if (isL) { pl.push({ p: B[c].l, i: c }); plUsed = false; }
    }
    const cl = B[i].c;
    // protégé après un CHoCH = le dernier pivot du repli avant la cassure (comme après un BOS) ;
    // sinon l'extrême depuis le niveau cassé. (Corrigé le 26/11 : l'ancien protégé pouvait remonter à des mois, ex. BTC)
    if (st === 1 && prot != null && cl < prot) {
      let [hv, hi] = hiFrom(protI, i);
      if (ph.length && ph[ph.length - 1].i > protI) { hv = ph[ph.length - 1].p; hi = ph[ph.length - 1].i; }
      events.push({ type: "CHoCH", dir: -1, lvl: prot, i0: protI, i });
      st = -1; prot = hv; protI = hi; brkI = i; plUsed = true; ext = B[i].l;
    } else if (st === -1 && prot != null && cl > prot) {
      let [lv, li] = loFrom(protI, i);
      if (pl.length && pl[pl.length - 1].i > protI) { lv = pl[pl.length - 1].p; li = pl[pl.length - 1].i; }
      events.push({ type: "CHoCH", dir: 1, lvl: prot, i0: protI, i });
      st = 1; prot = lv; protI = li; brkI = i; phUsed = true; ext = B[i].h;
    } else {
      let bU = ph.length ? ph[ph.length - 1] : null, bD = pl.length ? pl[pl.length - 1] : null;
      if (st === 1 && brkI != null) { bU = null; for (let k = ph.length - 1; k >= 0 && ph[k].i >= brkI; k--) if (!bU || ph[k].p > bU.p) bU = ph[k]; }
      if (st === -1 && brkI != null) { bD = null; for (let k = pl.length - 1; k >= 0 && pl[k].i >= brkI; k--) if (!bD || pl[k].p < bD.p) bD = pl[k]; }
      if (st >= 0 && !phUsed && bU && cl > bU.p) {
        let [lv, li] = loFrom(bU.i, i);
        if (pl.length && pl[pl.length - 1].i >= bU.i) { lv = pl[pl.length - 1].p; li = pl[pl.length - 1].i; }
        events.push({ type: "BOS", dir: 1, lvl: bU.p, i0: bU.i, i });
        st = 1; prot = lv; protI = li; brkI = i; phUsed = true; ext = ext == null ? B[i].h : Math.max(ext, B[i].h);
      } else if (st <= 0 && !plUsed && bD && cl < bD.p) {
        let [hv, hi] = hiFrom(bD.i, i);
        if (ph.length && ph[ph.length - 1].i >= bD.i) { hv = ph[ph.length - 1].p; hi = ph[ph.length - 1].i; }
        events.push({ type: "BOS", dir: -1, lvl: bD.p, i0: bD.i, i });
        st = -1; prot = hv; protI = hi; brkI = i; plUsed = true; ext = ext == null ? B[i].l : Math.min(ext, B[i].l);
      }
    }
    if (st === 1) ext = ext == null ? B[i].h : Math.max(ext, B[i].h);
    if (st === -1) ext = ext == null ? B[i].l : Math.min(ext, B[i].l);
  }
  const legHi = st === 1 ? ext : st === -1 ? prot : null, legLo = st === 1 ? prot : st === -1 ? ext : null;
  return { st, prot, protI, events, last: events[events.length - 1] || null, legHi, legLo, ph, pl };
}
function fvgList(B, minAtr = 0.1) {
  const at = atrArr(B), out = [];
  for (let i = 2; i < B.length; i++) {
    if (B[i].l > B[i - 2].h && B[i].l - B[i - 2].h >= minAtr * at[i]) out.push({ dir: 1, top: B[i].l, bot: B[i - 2].h, i0: i - 2, iEnd: i });
    else if (B[i].h < B[i - 2].l && B[i - 2].l - B[i].h >= minAtr * at[i]) out.push({ dir: -1, top: B[i - 2].l, bot: B[i].h, i0: i - 2, iEnd: i });
  }
  out.forEach((f) => {
    f.valid = true; f.touches = 0; let inside = false;
    for (let k = f.iEnd + 1; k < B.length; k++) {
      if ((f.dir === 1 && B[k].c < f.bot) || (f.dir === -1 && B[k].c > f.top)) { f.valid = false; f.brokeAt = k; break; }
      const now = f.dir === 1 ? B[k].l <= f.top : B[k].h >= f.bot;
      if (now && !inside) f.touches++;
      inside = now;
    }
    f.inNow = f.valid && inside;
    f.mid = (f.top + f.bot) / 2;
  });
  return out;
}
function legInfo(s) {
  if (s.legHi == null || s.legLo == null || s.legHi <= s.legLo) return null;
  const r = s.legHi - s.legLo, eq = s.legLo + r / 2;
  const ote = s.st === -1 ? [s.legLo + 0.62 * r, s.legLo + 0.79 * r] : [s.legLo + 0.21 * r, s.legLo + 0.38 * r];
  return { hi: s.legHi, lo: s.legLo, eq, ote };
}
/* mes FVG d'une unité, avec le filtre Fibonacci : le tracé va du départ à l'extrême du mouvement en cours.
   Haussière valable sous 50 % (discount), baissière valable au-dessus (premium) ; la plus récente d'abord */
function fibZone(B, tf, px) {
  const s = structure(B, 3), leg = legInfo(s), L = !leg ? [] : fvgList(B)
    .filter((f) => f.valid && f.iEnd >= s.protI && f.top > leg.lo && f.bot < leg.hi && (f.dir === 1 ? px > f.bot : px < f.top))
    .map((f) => ({ ...f, tf, tEnd: B[f.iEnd].t + TF_MS[tf], side: f.mid >= leg.eq ? "Premium" : "Discount", pd: f.dir === -1 ? f.mid >= leg.eq : f.mid <= leg.eq })).reverse();
  return { tf, s, leg, f: L.find((f) => f.pd) || null, bad: L.find((f) => !f.pd) || null };
}
/* la FVG H4 donne la tendance ; sans FVG H4 valable, je regarde en H1 */
function trendZone(H4, H1, px) {
  const a = fibZone(H4, "H4", px), b = fibZone(H1, "H1", px), u = a.f ? a : b.f ? b : null;
  return { a, b, z: u && u.f, leg: u && u.leg, dir: u ? u.f.dir : 0 };
}
const overlap = (a, b) => a && b && a.top >= b.bot && a.bot <= b.top;

/* ═════════ JUV STRATÉGIE 3.0 ═════════ */
function analyse(data, market) {
  const { D, H4, H1, M15, px } = data, S = { zone: [], exec: [], ctx: [] };
  const step = (arr, ok, t, d) => arr.push({ ok, t, d });
  const dec = mkOf(market).pip ? 5 : px < 10 ? 5 : px < 1000 ? 3 : 2, f = (v) => fmtNum(v, dec);
  const dirTxt = (st) => (st === 1 ? "Haussier" : st === -1 ? "Baissier" : "Neutre"), fvgN = (d) => (d === 1 ? "haussière" : "baissière");

  // 1 · tendance et zone
  const { a, b, z: zone, leg, dir } = trendZone(H4, H1, px);
  [a, b].forEach((u) => {
    if (u === b && a.f) return; // le H4 suffit
    const g = u.f;
    step(S.zone, !!g, `FVG ${u.tf}`, g ? `${g.dir === 1 ? "Haussière" : "Baissière"} ${f(g.bot)}–${f(g.top)} : je cherche des ${g.dir === 1 ? "achats" : "ventes"}.`
      : u.bad ? `FVG ${fvgN(u.bad.dir)} ${f(u.bad.bot)}–${f(u.bad.top)}, mais elle est en ${u.bad.side.toLowerCase()} : pas valide.` : "Aucune FVG encore intacte dans le mouvement en cours.");
  });
  let where = null;
  if (zone) {
    const at = atrArr(H1), away = dir === -1 ? zone.bot - px : px - zone.top;
    step(S.zone, true, "Fibonacci", `En ${zone.side.toLowerCase()} · 50 % à ${f(leg.eq)} (mouvement ${f(leg.lo)}–${f(leg.hi)})`);
    where = away <= 0 ? "Sur la zone" : away <= at[at.length - 1] ? "Proche" : "En cours";
    step(S.zone, where === "Sur la zone", "Prix vers la zone", `${where} · prix ${f(px)}`);
  }

  // 2 · confirmation M30 / M15
  let x = { n: 0, at: [], state: M15_STATES[0], tf: "M30" }, late = false;
  if (zone) {
    x = readExec(M15, dir, zone);
    const hr = (t) => new Date(t).toLocaleString("fr-CA", { timeZone: "America/Toronto", weekday: "short", hour: "2-digit", minute: "2-digit" });
    EXEC_STEPS.forEach(([t, d], i) => {
      const q = x.at[i];
      step(S.exec, !!q, `${i + 1}. ${t}`, q ? `${hr(q.t)}${q.lvl != null ? ` · niveau ${f(q.lvl)}` : ""}${q.z ? ` · ${q.conf === "Breaker" ? "breaker" : "FVG"} ${f(q.z.bot)}–${f(q.z.top)}` : ""}` : i === x.n ? x.note || "J'attends. " + d : d);
    });
    if (x.restart) step(S.exec, false, "Une cassure précédente a échoué", "Son stop a été touché : l'application lit une nouvelle séquence.");
    if (x.n === 4) {
      // l'entrée se fait à la clôture de cassure : deux bougies plus tard, c'est trop tard
      late = Date.now() - x.at[3].t > 3 * TF_MS[x.tf];
      step(S.exec, true, "Repères de ton plan", `Stop derrière le dernier swing ${f(x.ext)} · BE à 1R · objectif 1,5R. À vérifier toi-même sur ton graphique.`);
    }
  }

  // 3 · contexte
  const t = torontoNow(), day = (TRADE_DAYS[market] || []).includes(t.wd), ses = sessionAt(t.mins);
  const dq = typeof dayQuality === "function" ? dayQuality(isoToday(), market) : { k: "ok", reasons: [] };
  step(S.ctx, dq.k === "ok", "Qualité du jour", dq.k === "ok" ? "Bon jour : rien de particulier." : `${dq.label} : ${dq.reasons.map((r) => r.t).join(" ")}`);
  step(S.ctx, day && !!ses, "Session", !day ? "Pas un jour de trading de ton plan pour ce marché." : ses ? `${ses.id} en cours.` : `Hors session. Tes sessions : ${SES_TXT}.`);
  const q4 = h4Liquidity(H4), obj = dir === 1 ? q4.bsl : dir === -1 ? q4.ssl : null;
  if (dir) step(S.ctx, obj != null, "Prochaine liquidité H4", obj != null ? `${f(obj)} · distance ${f(Math.abs(obj - px))}` : "Aucune liquidité intacte repérée dans ce sens.");
  const bias = D ? structure(D, 3).st : 0;
  if (D) step(S.ctx, true, "Daily (facultatif)", `${dirTxt(bias)}${dir && bias ? (bias === dir ? " : même sens que ta FVG." : " : sens contraire à ta FVG. Ta règle reste la FVG H4 / H1.") : "."}`);

  const why = []; let k = "form";
  if (dq.k === "bad") { k = "none"; why.push(`Jour à éviter : ${dq.reasons.filter((r) => r.k === "bad").map((r) => r.t).join(" ")}`); }
  else if (!zone) { k = "none"; why.push("Pas de FVG H4 ni H1 valable dans la bonne zone Fibonacci : je passe."); }
  else {
    if (!x.n) why.push("Le prix n'est pas encore arrivé dans la FVG.");
    else if (x.n < 4) why.push(`Étape ${x.n}/4. Prochaine : « ${EXEC_STEPS[x.n][0]} ».`);
    else if (late) why.push("La cassure est déjà passée : je ne cours pas après le prix.");
    if (!day) why.push(mkOf(market).ref ? "Le DXY est ta boussole, tu ne le trades pas." : "Pas un jour de trading de ton plan pour ce marché.");
    else if (!ses) why.push("Hors de tes sessions.");
    if (dq.k === "warn") why.push("Prudence ce jour-là (voir « Qualité du jour »).");
    if (!why.length) k = "aplus";
  }
  return { ltf: x.tf, bias, dir, zone, leg, zTf: zone ? zone.tf : null, side: zone ? zone.side : null, where, S, k, why, px, dec, m15State: x.state, conf: x.n >= 3 ? x.conf : null, at: new Date(), live: data.live, proxy: !!data.proxy, lastBar: M15[M15.length - 1].t };
}

/* ═════════ affichage ═════════ */
/* comparaison ta préparation ↔ lecture de l'application (rec = résumé enregistré d'une analyse) */
function compareData(p, rec) {
  const pz = { top: num(p.zTop), bot: num(p.zBot) };
  const zoneSame = rec.zTop != null && pz.top != null && pz.bot != null ? overlap({ top: Math.max(pz.top, pz.bot), bot: Math.min(pz.top, pz.bot) }, { top: rec.zTop, bot: rec.zBot }) : null;
  const tr = prepTrend(p), tn = (d) => (d === 1 ? "Haussière" : d === -1 ? "Baissière" : "Aucune"), fib = prepFib(p);
  return [
    ["Tendance (FVG)", tr != null ? tn(tr) : "—", tn(rec.dir), tr != null ? tr === rec.dir : null],
    ["Zone (unité)", p.zoneTf || "—", rec.zTf || "aucune", p.zoneTf ? p.zoneTf === rec.zTf : null],
    ["Zone (prix)", pz.top != null ? `${p.zBot}–${p.zTop}` : "—", rec.zTop != null ? `${fmtNum(rec.zBot, rec.dec)}–${fmtNum(rec.zTop, rec.dec)}` : "—", zoneSame],
    ["Fibonacci", fib.side || "—", rec.side || "—", fib.side && rec.side ? fib.side === rec.side : null],
    ["Confirmation", p.m15 || "—", rec.m15State, p.m15 ? p.m15 === rec.m15State : null],
  ];
}
const recOf = (r) => ({ v: 3, dir: r.dir, side: r.side, zTf: r.zTf, zTop: r.zone ? r.zone.top : null, zBot: r.zone ? r.zone.bot : null, m15State: r.m15State, verdict: r.k, dec: r.dec, proxy: r.proxy, at: Date.now() });
function compareRows(r) {
  const p = getPrep(isoToday(), A.market);
  if (!Object.keys(p).length) return `<p>Pas de préparation remplie aujourd'hui pour ${esc(A.market)}. <a href="#preparation" class="lnk">Remplis-la</a> pour voir les écarts.</p>`;
  const rows = compareData(p, recOf(r));
  return `${p._prefill ? `<p class="note">Ta préparation a été pré-remplie avec l'Analyse : la comparaison ne compte pas pour la validation.</p>` : ""}<table class="tbl cmp"><thead><tr><th></th><th>Toi</th><th>L'application</th><th></th></tr></thead><tbody>${rows.map(([n, a, b, ok]) => `<tr class="${ok === false ? "diff" : ""}"><td><b>${n}</b></td><td>${esc(a)}</td><td>${esc(b)}</td><td>${ok == null ? "—" : ok ? '<span class="pos">pareil</span>' : '<span class="neg">écart</span>'}</td></tr>`).join("")}</tbody></table>`;
}

/* ═════════ lancer une analyse (bouton, pré-remplissage, surveillance) et garder la lecture du jour ═════════ */
async function runAnalysis(market) {
  const r = analyse(await loadBars(market), market);
  const all = DB.get("valid", {}), d = isoToday();
  all[d] = all[d] || {}; all[d][market] = recOf(r);
  const keep = Object.keys(all).sort().slice(-60); // 60 derniers jours
  DB.set("valid", Object.fromEntries(keep.map((k) => [k, all[k]])));
  return r;
}

/* suivi de validation : ta préparation (remplie à la main) contre la lecture de l'application, jour par jour */
function validationHtml() {
  const all = DB.get("valid", {}), rows = [];
  Object.keys(all).sort().reverse().forEach((d) => Object.entries(all[d]).forEach(([m, rec]) => {
    const p = getPrep(d, m);
    if (rec.v !== 3 || !Object.keys(p).length || p._prefill) return; // les lectures de l'ancienne stratégie ne comptent pas
    const cmp = compareData(p, rec).filter(([, , , ok]) => ok != null);
    rows.push({ d, m, cmp, ok: cmp.filter((c) => c[3]).length, n: cmp.length });
  }));
  const days = new Set(rows.map((r) => r.d)).size;
  const tot = rows.reduce((s, r) => s + r.n, 0), okN = rows.reduce((s, r) => s + r.ok, 0);
  const pct = tot ? Math.round((okN / tot) * 100) : 0;
  const per = (name) => { const c = rows.flatMap((r) => r.cmp.filter((x) => x[0] === name)); return c.length ? Math.round((c.filter((x) => x[3]).length / c.length) * 100) + " %" : "—"; };
  return `<section class="card" style="margin-bottom:16px">
    <h2>Validation : toi contre l'application</h2>
    <p class="note" style="margin-top:-6px">Chaque jour où tu remplis ta préparation à la main et où l'Analyse tourne, la plateforme compare les deux. Objectif du brief : 5 à 10 journées avant de te fier au verdict.</p>
    <div class="grid g4" style="margin:12px 0">
      <div class="stat"><span class="lbl">Journées comparées</span><span class="big ${days >= 5 ? "" : "red"}">${days}</span><span class="sub">${days >= 10 ? "validation complète" : days >= 5 ? "minimum atteint" : `encore ${5 - days} au minimum`}</span></div>
      <div class="stat"><span class="lbl">Accord global</span><span class="big">${tot ? pct + " %" : "—"}</span><span class="sub">${okN} sur ${tot} éléments</span></div>
      <div class="stat"><span class="lbl">Tendance (FVG)</span><span class="big">${per("Tendance (FVG)")}</span></div>
      <div class="stat"><span class="lbl">Zone (prix)</span><span class="big">${per("Zone (prix)")}</span></div>
    </div>
    ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Jour</th><th>Marché</th><th>Tendance</th><th>Fibonacci</th><th>Zone</th><th>Confirmation</th><th>Accord</th></tr></thead><tbody>
      ${rows.slice(0, 20).map((r) => { const g = (n) => { const c = r.cmp.find((x) => x[0] === n); return c ? (c[3] ? '<span class="pos">✓</span>' : `<span class="neg" title="toi : ${esc(c[1])} · app : ${esc(c[2])}">≠</span>`) : "—"; }; return `<tr><td>${esc(dateFr(r.d))}</td><td>${esc(r.m)}</td><td>${g("Tendance (FVG)")}</td><td>${g("Fibonacci")}</td><td>${g("Zone (prix)")}</td><td>${g("Confirmation")}</td><td>${Math.round((r.ok / r.n) * 100)} %</td></tr>`; }).join("")}
    </tbody></table></div>${pct && tot >= 15 && pct < 70 ? `<div class="rule" style="margin-top:12px">${svg("warn", "ic")}<div>Accord sous 70 % : la logique de l'application doit être corrigée avant de t'y fier (jamais ta stratégie). Montre-moi les jours en écart.</div></div>` : ""}` : `<p>Pas encore de journée comparée. Remplis ta préparation à la main le matin, puis lance l'Analyse du même marché.</p>`}
  </section>`;
}

/* ═════════ alerte de zone : le prix arrive sur la zone d'attaque (marchés à lecture automatique, page ouverte) ═════════ */
async function zoneWatch() {
  if (!DB.get("zoneAlertOn", false)) return;
  const t = torontoNow();
  if (!SESSIONS.some((s) => t.mins >= s.a - 60 && t.mins < s.b)) return; // de 1 h avant chaque session jusqu'à sa fin
  const done = DB.get("zoneAlerted", {});
  for (const m of MK.filter((x) => x.auto).map((x) => x.id)) {
    if (!(TRADE_DAYS[m] || []).includes(t.wd)) continue;
    if (typeof dayQuality === "function" && dayQuality(isoToday(), m).k === "bad") continue; // jour à éviter : pas d'alerte
    if (getWeek(mondayOf(isoToday()), m).prio === "Écarté") continue;
    try {
      const r = await runAnalysis(m);
      const key = isoToday() + "|" + m;
      if (r.where === "Sur la zone" && r.zone && !done[key]) {
        done[key] = Date.now();
        const msg = `${m} : le prix est sur ta zone d'attaque (FVG ${r.zTf} ${fmtNum(r.zone.bot, r.dec)}–${fmtNum(r.zone.top, r.dec)}). Passe en M30 puis M15 et attends ta confirmation.`;
        try { if ("Notification" in window && Notification.permission === "granted") new Notification("Juv Trading · zone atteinte", { body: msg }); } catch (e) { /* notifications indisponibles */ }
        toast(msg, 8000);
      }
    } catch (e) { /* données indisponibles : on réessaie au prochain passage */ }
  }
  const keys = Object.keys(done).sort().slice(-40);
  DB.set("zoneAlerted", Object.fromEntries(keys.map((k) => [k, done[k]])));
}
document.addEventListener("juv:ready", () => { setTimeout(zoneWatch, 8000); setInterval(zoneWatch, 10 * 60000); });

function pageAnalyse() {
  const live = isLive(A.market), isGold = A.market === "XAUUSD", noCsv = live && !isGold;
  const cs = noCsv ? null : csvStatus(A.market);
  const ready = live || cs.every((x) => x.count >= 30);
  const r = A.res && A.res.market === A.market ? A.res.r : null;
  const vMap = { aplus: ["go", "Ta confirmation est là", "Lecture mécanique. Ce n'est pas une autorisation de trader : ta checklist reste obligatoire."], form: ["wait", "Scénario en formation", "Un élément manque, je me méfie."], none: ["stop", "Pas de trade", "Selon tes règles :"] };
  const stepsHtml = (arr) => arr.map((s) => `<div class="astep ${s.ok ? "ok" : "no"}"><span class="adot">${s.ok ? "✓" : "✕"}</span><div><b>${s.t}</b><div class="note">${esc(s.d)}</div></div></div>`).join("");
  return `
  ${pageHead("Analyse", "Lecture du marché", "L'application lit les bougies avec ta stratégie 3.0, étape par étape. Compare-la avec ta propre préparation.")}
  <div class="toolbar" style="margin-bottom:16px">
    <div class="seg wrap">${MK.map((x) => x.id).map((m) => `<button data-am="${esc(m)}" class="${A.market === m ? "on" : ""}">${esc(m)}</button>`).join("")}</div>
    <div class="actions">
      <button class="btn red" id="btnAnalyse" ${ready && !A.busy ? "" : "disabled"}>${svg("analyse")}<span>${A.busy ? "Analyse en cours…" : "Analyser"}</span></button>
    </div>
  </div>
  <p class="note" style="margin:-6px 0 14px">${live ? `${esc(liveNote(A.market))} Seules les bougies clôturées sont lues.${isGold ? " Pour les niveaux exacts, importe tes bougies ci-dessous." : ""}` : ready ? `Bougies importées par toi (${esc(A.market)}). Pense à les mettre à jour avant chaque analyse.` : `<b style="color:var(--warn)">Pas de source automatique gratuite pour ${esc(A.market)}.</b> Analyse-le sur le graphique ci-dessous, ou importe tes bougies pour que l'application les lise.`}</p>
  ${!r ? `<div style="margin-bottom:16px">${tvChart(A.market, "240")}</div>` : ""}
  ${A.err ? `<div class="verdict stop" style="margin-bottom:16px"><div class="vi">${svg("stop")}</div><div><div class="vt">Analyse impossible</div><div class="vs">${esc(A.err)}</div></div></div>` : ""}
  ${r ? `
    <div class="verdict ${vMap[r.k][0]}" style="margin-bottom:16px"><div class="vi">${svg(r.k === "aplus" ? "tick" : r.k === "none" ? "stop" : "wait")}</div>
      <div><div class="vt">${vMap[r.k][1]} · ${esc(A.market)}</div><div class="vs">${vMap[r.k][2]} ${r.why.map(esc).join(" ")}</div>
      <div class="note" style="margin-top:4px">${r.proxy ? "Source PAXG/USDT (proxy de l'or) · " : ""}Prix ${fmtNum(r.px, r.dec)} · dernière bougie M15 clôturée ${new Date(r.lastBar).toLocaleString("fr-CA", { timeZone: "America/Toronto", weekday: "short", hour: "2-digit", minute: "2-digit" })} (Toronto)</div></div></div>
    <div class="grid g3" style="margin-bottom:16px">
      <section class="card"><div class="card-title"><h2>Tendance et zone</h2></div>${stepsHtml(r.S.zone)}</section>
      <section class="card"><div class="card-title"><h2>Confirmation ${r.ltf}</h2></div>${r.S.exec.length ? stepsHtml(r.S.exec) : '<p class="note">Pas de FVG valable en H4 ni en H1 : je ne descends pas.</p>'}</section>
      <section class="card"><div class="card-title"><h2>Contexte</h2></div>${stepsHtml(r.S.ctx)}</section>
    </div>
    <section class="card" style="margin-bottom:16px"><h2>Ta préparation à côté du verdict</h2>${compareRows(r)}</section>` : ""}
  <section class="card" style="margin-bottom:16px">
    <div class="sec-head"><h2 style="margin:0">Alerte de zone</h2><button class="btn ${DB.get("zoneAlertOn", false) ? "red" : "ghost"}" id="zoneAlert">${DB.get("zoneAlertOn", false) ? "Activée" : "Activer"}</button></div>
    <p class="note" style="margin:8px 0 0">Les jours de ton plan, d'une heure avant chaque session jusqu'à sa fin, l'application relit tes marchés à lecture automatique toutes les 10 minutes. Quand le prix arrive sur une zone, tu reçois « passe en M30 puis M15 ». Ce n'est pas un signal : ta confirmation et ta checklist restent à faire. La page doit rester ouverte.</p>
  </section>
  ${validationHtml()}
  ${noCsv ? "" : `
  <section class="card" style="margin-bottom:16px">
    <h2>Importer les bougies · ${esc(A.market)}</h2>
    <div class="csv-stat">${cs.map((x) => `<div class="chip ${x.count >= 30 ? "ok" : "red"}">${x.n} : ${x.count ? x.count + " bougies · dernière " + new Date(x.last).toLocaleDateString("fr-CA") : "aucune"}</div>`).join("")}</div>
    <div class="fields" style="margin-top:12px">
      <div class="field"><span>Unité de temps de ces bougies</span><div class="seg">${TFS.map(([k, n]) => `<button type="button" data-tf="${k}" class="${A.tf === k ? "on" : ""}">${n}</button>`).join("")}</div></div>
      <label class="field"><span>Colle ici le CSV (colonnes : time, open, high, low, close), ou choisis un fichier</span><textarea id="csvTxt" rows="5" placeholder="time,open,high,low,close&#10;2026-11-24T14:00:00Z,44012.5,44120.0,43980.2,44101.7"></textarea></label>
      <div class="actions"><button class="btn" id="csvSave">Enregistrer ces bougies ${A.tf}</button><label class="btn ghost">Choisir un fichier CSV<input type="file" accept=".csv,text/csv,text/plain" id="csvFile" hidden></label></div>
      <p class="note">Depuis TradingView : menu du graphique → <b>Exporter les données du graphique</b>, une fois par unité (H4, H1, M15 ; le M30 est calculé). Seules des bougies clôturées doivent être dans le fichier.</p>
    </div>
  </section>`}
  <section class="card">
    <h2>Limites de ce module</h2>
    <ul class="clean">
      <li>L'application lit des bougies : elle ne voit pas le contexte et ne remplace pas ton jugement.</li>
      <li>Elle ne donne <b>jamais</b> de probabilité de gain. Les étapes lues ici sont une lecture mécanique, pas une autorisation de trader : <a href="#checklist" class="lnk">ta checklist</a> reste obligatoire avant chaque trade.</li>
      <li><b>Validation avant usage :</b> compare ses verdicts avec ta propre analyse sur 5 à 10 journées récentes. Si l'écart est trop grand, on corrige la logique de l'application, jamais ta stratégie.</li>
    </ul>
  </section>`;
}

BINDS.analyse = (view) => {
  view.querySelectorAll("[data-am]").forEach((b) => b.addEventListener("click", () => { A.market = b.dataset.am; A.err = null; render(); }));
  view.querySelectorAll("[data-tf]").forEach((b) => b.addEventListener("click", () => { A.tf = b.dataset.tf; render(); }));
  const za = view.querySelector("#zoneAlert");
  za && za.addEventListener("click", async () => {
    const on = !DB.get("zoneAlertOn", false);
    if (on && "Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch (e) { /* refusé */ } }
    DB.set("zoneAlertOn", on);
    toast(on ? "Alerte de zone activée (autour de tes sessions, page ouverte)." : "Alerte de zone désactivée.");
    if (on) zoneWatch();
    render();
  });
  const go = view.querySelector("#btnAnalyse");
  go && go.addEventListener("click", async () => {
    A.busy = true; A.err = null; render();
    try { A.res = { market: A.market, r: await runAnalysis(A.market) }; }
    catch (e) { A.err = e.message || String(e); }
    A.busy = false; render();
  });
  const saveCsv = (txt) => {
    const bars = parseCSV(txt);
    if (bars.length < 30) { toast(`Seulement ${bars.length} bougie(s) lue(s) : il en faut au moins 30. Vérifie les colonnes time, open, high, low, close.`); return; }
    const all = DB.get("csv", {}); all[A.market] = all[A.market] || {}; all[A.market][A.tf] = bars.slice(-600);
    if (DB.set("csv", all)) { toast(`${bars.length} bougies ${A.tf} enregistrées pour ${A.market}.`); render(); }
  };
  const sv = view.querySelector("#csvSave"); sv && sv.addEventListener("click", () => saveCsv(view.querySelector("#csvTxt").value));
  const cf = view.querySelector("#csvFile"); cf && cf.addEventListener("change", async () => { if (cf.files[0]) saveCsv(await cf.files[0].text()); });
};
PAGES.analyse = pageAnalyse;
