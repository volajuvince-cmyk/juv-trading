/* (fichier renommé : les bloqueurs de publicité bloquent tout fichier appelé « analyse.js »)
   Module G — Analyse de marché (phase 5) : lecture mécanique de la séquence de Juvince, à comparer avec sa préparation.
   BTC, or, forex et indices synthétiques : Deriv (le forex et l'or y suivent OANDA à une fraction de pip). DXY : calculé avec ces mêmes paires.
   En secours, et pour les heures du week-end qui manquent chez Deriv : Kraken (forex) et Hyperliquid (or).
   NASDAQ : contrat qui suit l'indice (Hyperliquid). US30 : import des bougies (CSV).
   Stratégie 3.0 : biais journalier (Daily), puis FVG H4 (sinon H1) dans le même sens et dans la bonne zone Fibonacci, puis confirmation M30 / M15 (exec.js). Aucun signal. */
"use strict";

const A = { market: "XAUUSD", tf: "M15" }; // tf : unité des bougies importées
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
  const mid = (l) => l.sort((x, y) => x - y)[l.length >> 1], rg = mid(B.filter(open).map((b) => b.h - b.l)); // sans le week-end : ses bougies plates feraient passer un vrai mouvement pour une erreur
  const sane = (b, i, l) => { const m = mid(l.slice(Math.max(0, i - 5), i + 6).map((x) => x.c)); return Math.abs(b.c - m) < 8 * rg && Math.abs(b.o - m) < 8 * rg; };
  const O = B.filter(open).filter(sane), r = O.map((b) => b.h - b.l);
  return O.map((b, i) => {
    const near = r.slice(Math.max(0, i - 15), i + 16).sort((x, y) => x - y), lim = wick * near[Math.floor(near.length / 2)], hi = Math.max(b.o, b.c), lo = Math.min(b.o, b.c);
    return { ...b, h: Math.min(b.h, hi + lim), l: Math.max(b.l, lo - lim) };
  });
}
/* contrats qui suivent le Nasdaq 100 et l'or ; ils cotent aussi quand le vrai marché est fermé. On garde ses heures :
   pause de 17 h à 18 h (New York), week-end, Noël et jour de l'An */
const NY_F = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "numeric", day: "numeric", hour: "2-digit", hourCycle: "h23" });
const nyAt = (t) => { const o = {}; NY_F.formatToParts(t).forEach((p) => { o[p.type] = p.value; }); return { wd: o.weekday, md: `${o.month}-${o.day}`, h: +o.hour }; };
const cfdShut = (t) => { const n = nyAt(t); return n.h === 17 || (n.wd === "Sun" && n.h < 18) || (n.md === "12-24" && n.h >= 14) || (n.md === "12-25" && n.h < 18) || (n.md === "1-1" && n.h < 18); };
async function hyper(iv, n, coin) {
  const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval: iv, startTime: Date.now() - n * 1.5 * { "1d": 86400000, "4h": 14400000, "1h": 3600000, "15m": 900000, "5m": 300000 }[iv], endTime: Date.now() } }) });
  if (!r.ok) throw new Error("source des prix indisponible (HTTP " + r.status + ")");
  return cleanFx((await r.json()).map((b) => ({ t: b.t, o: +b.o, h: +b.h, l: +b.l, c: +b.c })).filter((b) => iv === "1d" || iv === "4h" || !cfdShut(b.t)), /GOLD/.test(coin) ? 12 : 5); // l'or fait de vraies grandes mèches aux annonces
}
/* indices synthétiques : prix publics de Deriv, sans compte ni clé. Une seule connexion, fermée après 40 s sans demande. */
const DV = { p: null, ws: null, n: 0, wait: new Map(), tm: null };
function derivOpen() {
  return DV.p || (DV.p = new Promise((res, rej) => {
    const ws = new WebSocket("wss://api.derivws.com/trading/v1/options/ws/public"), tm = setTimeout(() => ws.close(), 10000);
    const end = () => { clearTimeout(tm); if (DV.ws === ws || !DV.ws) { DV.p = DV.ws = null; DV.wait.forEach((w) => w.rej(new Error("Deriv ne répond pas"))); DV.wait.clear(); } rej(new Error("Deriv ne répond pas")); };
    ws.onopen = () => { clearTimeout(tm); DV.ws = ws; res(ws); };
    ws.onclose = ws.onerror = end;
    ws.onmessage = (e) => { const d = JSON.parse(e.data), w = DV.wait.get(d.req_id); if (!w) return; DV.wait.delete(d.req_id); d.error ? w.rej(new Error("Deriv : " + d.error.message)) : w.res(d); };
  }));
}
async function deriv(sec, n, sym, since, end) {
  const ws = await derivOpen(), id = ++DV.n;
  clearTimeout(DV.tm); DV.tm = setTimeout(() => { if (DV.ws) DV.ws.close(); }, 40000);
  const d = await new Promise((res, rej) => {
    const tm = setTimeout(() => { DV.wait.delete(id); rej(new Error("Deriv ne répond pas")); ws.close(); }, 12000), fin = (f) => (x) => { clearTimeout(tm); f(x); };
    DV.wait.set(id, { res: fin(res), rej: fin(rej) });
    ws.send(JSON.stringify({ ticks_history: sym, style: "candles", granularity: sec, end: end || "latest", count: n, ...(since ? { start: Math.floor(since / 1000) } : {}), req_id: id }));
  });
  return d.candles.filter((b) => b.epoch % sec === 0).map((b) => ({ t: b.epoch * 1000, o: +b.open, h: +b.high, l: +b.low, c: +b.close })); // la première peut être entamée
}
/* marchés calculés. DXY = formule officielle (6 devises) ; couronne suédoise : taux du jour de la BCE.
   Hauts et bas estimés à mi-chemin des extrêmes possibles : vérifié sur 250 jours, écart médian ≈ 0,1 point de DXY */
const CALC = {
  DXY: { k: 50.14348112, w: { EURUSD: -0.576, USDJPY: 0.136, GBPUSD: -0.119, USDCAD: 0.091, USDCHF: 0.036 }, sek: 0.042 },
  AUDCAD: { k: 1, w: { AUDUSD: 1, USDCAD: 1 } },
};
/* forex et or : Deriv d'abord. Il manque chez lui le vendredi après 16 h et le début du dimanche soir (New York) : ces bougies viennent
   de l'ancienne source, recalées sur le prix de Deriv. Si Deriv ne répond pas, l'ancienne source seule. */
const FXS = {}; // par marché et par unité : vrai si c'est la source de secours
const fxDown = (m) => Object.values(FXS[m] || {}).some(Boolean);
/* sans date de début : avec une date, Deriv compte la demande comme lourde et bloque les rafales. Une demande ratée est refaite deux fois avant de passer au secours */
async function derivTry(...a) { for (let k = 0; ; k++) { try { return await deriv(...a); } catch (e) { if (k === 2) throw e; await new Promise((ok) => setTimeout(ok, 700 * (k + 1))); } } }
const isFx = (sym) => sym.startsWith("frx");
function fxFill(B, X, ms) {
  if (!B.length || !X.length) return B;
  const has = new Map(B.map((b) => [b.t, b])), both = X.filter((x) => has.has(x.t)), add = [];
  if (!both.length) return B;
  const near = (t) => { const d = both.slice().sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t)).slice(0, 9).map((x) => has.get(x.t).c - x.c).sort((a, b) => a - b); return d[d.length >> 1]; };
  for (const x of X) {
    if (x.t < B[0].t || has.has(x.t)) continue;
    const n = nyAt(x.t), ok = n.wd === "Sun" ? n.h >= 17 : n.wd === "Fri" && n.h >= 16 && n.h < 17 && has.has(x.t - ms); // un vendredi férié reste fermé
    if (!ok) continue;
    const k = near(x.t), b = { t: x.t, o: x.o + k, h: x.h + k, l: x.l + k, c: x.c + k, ap: true }; has.set(b.t, b); add.push(b);
  }
  return add.length ? B.concat(add).sort((a, b) => a.t - b.t) : B;
}
/* la séquence, ou ma FVG H1, s'appuie-t-elle sur ces bougies approchées ? Alors TradingView décide. */
const fxGap = (t) => { const n = nyAt(t); return (n.wd === "Sun" && n.h >= 17 && n.h < 19) || (n.wd === "Fri" && n.h === 16); };
function fxApprox(r) {
  if (!r || !r.zone || !mkOf(r.m).alt || !r.live || fxDown(r.m)) return false;
  const T = r.x.at.map((a) => a.t); if (r.zTf === "H1") for (let k = 1; k <= 3; k++) T.push(r.zone.tEnd - k * 3600000);
  return T.some(fxGap);
}
/* jours coupés à 17 h (New York), comme sur TradingView ; t = la date du jour de bourse, end = l'heure exacte de clôture */
function fxDays(H) {
  const out = [];
  H.forEach((b) => {
    const off = (new Date(b.t).getUTCHours() - NY_H.format(b.t) + 24) % 24, t = Math.floor((b.t + (7 - off) * 3600000) / 86400000) * 86400000, w = out[out.length - 1];
    if (w && w.t === t) { w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; } else out.push({ ...b, t, end: t + 86400000 - (7 - off) * 3600000 });
  });
  return out.slice(1); // le premier peut être incomplet
}
function fxBars(m, sym, tf, alt) {
  const key = `f|${sym}|${tf}`, S = FXS[m] || (FXS[m] = {});
  return once(key, async () => {
    const old = () => alt(tf), ms = TF_MS[tf];
    try {
      if (tf === "D") {
        const [H, N, X] = await Promise.all([fxBars(m, sym, "H1", alt), derivTry(86400, 500, sym), old().catch(() => [])]);
        if (S.H1) throw new Error("secours");
        const R = fxDays(H.filter((b) => !b.ap)), a = R[0].t, // sans les bougies approchées : leurs mèches changeraient mon biais
          A = N.filter((b) => b.t < a), z = A.length ? A[0].t : a;
        S.D = false;
        return [...X.filter((b) => b.t < z), ...A, ...R];
      }
      const [B, X] = await Promise.all([derivTry(ms / 1000, { H1: 2000, M15: 1100, M5: 1600 }[tf], sym), old().catch(() => [])]);
      const F = fxFill(B.filter((b) => b.h > b.l), X, ms); // une bougie plate = marché fermé
      if (F.length < 60) throw new Error("trop peu de bougies");
      S[tf] = false;
      return F;
    } catch (e) { S[tf] = true; console.warn(m, tf, e.message); setTimeout(() => { delete ONCE[key]; }, 20000); return old(); } // le secours ne reste pas en mémoire
  });
}
async function calcBars(id, min) {
  const C = CALC[id], ps = Object.keys(C.w), maps = [];
  // le yen est trop peu échangé sur Kraken sous le Daily : on le lit ailleurs
  const ivH = { 240: "4h", 60: "1h", 15: "15m", 5: "5m" }, minOf = { D: 1440, H4: 240, H1: 60, M15: 15, M5: 5 }, tf = Object.keys(minOf).find((k) => minOf[k] === min);
  const raw = (p, mn) => (p === "USDJPY" && ivH[mn] ? once(`h|JPY|${mn}`, () => hyper(ivH[mn], 700, "xyz:JPY")) : once(`k|${p}|${mn}`, () => kraken(mn, p)));
  for (const p of ps) maps.push(new Map((await (id === "DXY" && tf !== "H4" ? fxBars(p === "EURUSD" || p === "GBPUSD" ? p : "DXY " + p, "frx" + p, tf, (f) => raw(p, minOf[f])) : raw(p, min))).map((b) => [b.t, b])));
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
/* quart d'heure en cours, avec 4 s de marge pour que la bougie clôturée soit disponible */
const m15Slot = (t) => Math.floor((t - 4000) / 900000);
/* même demande dans les 2 minutes = même réponse, sauf si une bougie M15 a clôturé entre-temps */
const ONCE = {};
function once(key, get) {
  const o = ONCE[key];
  if (o && Date.now() - o.at < 120000 && m15Slot(o.at) === m15Slot(Date.now())) return o.p;
  const p = get(); ONCE[key] = { at: Date.now(), p };
  p.catch(() => { delete ONCE[key]; });
  return p;
}
/* d'où viennent les bougies, en une phrase */
const liveNote = (m) => (mkOf(m).alt ? (fxDown(m) ? "Attention : Deriv ne répond pas. Prix de secours, avec un écart possible : fie-toi à TradingView." : "Bougies de Deriv, presque identiques à ton graphique OANDA. Du dimanche 17 h à 19 h, elles sont approchées.") : 0) || ({ BTC: "Bougies de Deriv, comme ton graphique TradingView.", DXY: "DXY calculé avec sa formule officielle : jusqu'à 0,5 point d'écart avec TradingView.", NASDAQ: "NASDAQ lu sur un contrat qui suit l'indice : les niveaux peuvent différer de ton courtier." }[m] || (mkOf(m).synth ? "Prix officiels de Deriv, ouverts 24 h sur 24." : "") || "Bougies de Kraken : quelques pips d'écart possibles avec ton courtier.");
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
const TF_MS = { W: 5 * 86400000, D: 86400000, H4: 14400000, H1: 3600000, M30: 1800000, M15: 900000, M5: 300000 };
/* seules les bougies clôturées sont lues */
const barEnd = (b, tf) => b.end || b.t + TF_MS[tf];
const closed = (B, tf, src7 = false) => B.filter((b) => (tf === "W" && src7 ? b.t + 7 * 86400000 : barEnd(b, tf)) <= Date.now());
/* bougies H4 découpées comme sur TradingView, à partir du H1 (a = heure de New York d'ouverture) */
const NY_H = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", hourCycle: "h23" });
function h4From(B, a) {
  const out = [];
  B.forEach((b) => {
    const t = b.t - ((+NY_H.format(b.t) - a + 24) % 4) * 3600000, w = out[out.length - 1];
    if (w && w.t === t) { w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; } else out.push({ ...b, t });
  });
  return out.slice(1); // la première peut être incomplète
}
/* bougie M15 en cours : le prix du moment */
async function liveTick(market) {
  const [src, ...rest] = (mkOf(market).auto || "").split(":"), sym = rest.join(":");
  if (src === "binance") return (await binance("15m", 1, sym)).pop();
  if (src === "deriv") return (await deriv(900, 2, sym)).pop();
  if (src === "hl") {
    const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "candleSnapshot", req: { coin: sym, interval: "15m", startTime: Date.now() - 900000, endTime: Date.now() } }) });
    const b = r.ok && (await r.json()).pop(); return b ? { t: b.t, o: +b.o, h: +b.h, l: +b.l, c: +b.c } : null;
  }
  return (await liveBars(market, "M15")).slice(-1)[0];
}
/* bougies en direct d'un marché à lecture automatique ; la dernière peut être en cours */
function liveBars(market, tf) {
  const [src, ...rest] = (mkOf(market).auto || "").split(":"), sym = rest.join(":"), iv = LIVE_IV[tf];
  let fx = null;
  if (src === "deriv" && isFx(sym)) {
    const [s2, ...r2] = mkOf(market).alt.split(":"), y2 = r2.join(":");
    const alt = (f) => { const v = LIVE_IV[f]; return s2 === "kraken" ? once(`k|${y2}|${v[1]}`, () => kraken(v[1], y2)) : s2 === "calc" ? calcBars(y2, v[1]) : once(`h|${y2}|${f}`, () => hyper(v[0], f === "D" ? 700 : f === "H1" ? 1500 : v[2], y2)); };
    fx = (f) => fxBars(market, sym, f, alt);
    if (tf !== "W" && tf !== "H4") return fx(tf).then((B) => B.slice(-500));
  }
  const h1All = () => (fx ? fx("H1") : src === "hl" ? once(`h|${sym}|H1`, () => hyper("1h", 1500, sym)) : src === "deriv" ? once(`d|${sym}|H1`, () => deriv(3600, 2000, sym)) : liveBars(market, "H1"));
  if (src === "binance") return once(`b|${sym}|${tf}`, () => binance(iv[0], iv[2], sym));
  if (src && tf === "H4" && mkOf(market).h4 != null) return h1All().then((B) => h4From(B, mkOf(market).h4));
  if (src === "deriv" && tf === "H1") return h1All().then((B) => B.slice(-500));
  // jours coupés à 17 h (New York) sur les 12 dernières semaines, comme sur TradingView ; avant, les jours de Deriv
  if (src === "deriv" && tf === "D") return Promise.all([h1All(), once(`d|${sym}|D`, () => deriv(86400, iv[2], sym))]).then(([H, N]) => { const R = fxDays(H); return R.length ? [...N.filter((x) => x.t < R[0].t), ...R] : N; });
  if (src === "deriv" && tf !== "W") return once(`d|${sym}|${tf}`, () => deriv(iv[1] * 60, iv[2], sym));
  if (src === "hl" && tf === "H1") return h1All().then((B) => B.slice(-500));
  if (src && tf === "W") return liveBars(market, "D").then(weeksFrom);
  if (src === "kraken") return once(`k|${sym}|${iv[1]}`, () => kraken(iv[1], sym));
  // DXY : hauts et bas du jour lus sur ses bougies H1 (plus précis que l'estimation sur la journée entière)
  if (src === "calc" && tf === "D") return Promise.all([calcBars(sym, 60), calcBars(sym, iv[1])]).then(([H, N]) => { const R = fxDays(H); return R.length ? [...N.filter((x) => x.t < R[0].t), ...R] : N; });
  if (src === "calc") return calcBars(sym, iv[1]);
  if (src === "hl") return once(`h|${sym}|${tf}`, () => hyper(iv[0], tf === "D" ? 700 : iv[2], sym));
  return Promise.reject(new Error("pas de source automatique pour " + market));
}
const csvComplete = (market) => { const c = (DB.get("csv", {})[market]) || {}; return TFS.every(([k]) => c[k] && c[k].length >= 30); };
const isLive = (market) => !!mkOf(market).auto && !(market === "XAUUSD" && csvComplete("XAUUSD"));
async function loadBars(market) {
  // or : tes bougies importées si elles sont complètes, sinon le contrat qui suit l'or
  if (isLive(market)) {
    const all = [];
    for (const t of ["D", "H4", "H1", "M15"]) all.push(await liveBars(market, t)); // l'une après l'autre : Kraken limite les rafales
    const [D, H4, H1, M15] = all;
    return { D: closed(D, "D"), H4: closed(H4, "H4"), H1: closed(H1, "H1"), M15: closed(M15, "M15"), px: M15[M15.length - 1].c, live: true, proxy: fxDown(market) };
  }
  const c = (DB.get("csv", {})[market]) || {};
  const miss = TFS.filter(([k]) => !(c[k] && c[k].length >= 30)).map(([, n]) => n);
  if (miss.length) throw new Error("Bougies manquantes : " + miss.join(", ") + ". Importe-les ci-dessous (au moins 30 bougies par unité).");
  // toutes les unités doivent finir à peu près au même moment, sinon l'analyse mélangerait deux périodes
  const ends = TFS.map(([k, n]) => [n, c[k][c[k].length - 1].t]);
  const ref = c.M15[c.M15.length - 1].t;
  const off = ends.filter(([n, t]) => Math.abs(ref - t) > 1.5 * 86400000).map(([n]) => n);
  if (off.length) throw new Error(`Les bougies ne couvrent pas la même période : ${off.join(", ")} ne finissent pas au même moment que le M15. Réimporte les 3 unités le même jour.`);
  return { D: dayFrom(c.H4), H4: c.H4, H1: c.H1, M15: c.M15, px: c.M15[c.M15.length - 1].c, live: false };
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
/* tous les tracés Fibonacci d'une unité, comme à l'œil : d'abord le dernier swing (du dernier swing high
   jusqu'au plus bas fait depuis, ou du dernier swing low jusqu'au plus haut), puis le grand mouvement. Un nouveau swing donne un nouveau tracé.
   Un swing = 3 bougies (P = 1) : le sommet d'une petite remontée en pleine chute compte (V100 du 26/12, 375,50 sauté pour 400,51).
   Il compte seulement si la chute partie de lui a cassé le creux d'avant : un petit sommet formé ensuite ne remplace pas mon tracé
   tant que le bas tient. Le swing plus large, sur 5 bougies, est gardé aussi. */
/* le creux (ou sommet) d'avant, depuis le dernier sommet plus haut */
function swingBefore(B, i, up) {
  let v = null;
  for (let j = i - 1; j >= 0 && (up ? B[j].h <= B[i].h : B[j].l >= B[i].l); j--) { const x = up ? B[j].l : B[j].h; v = v == null ? x : up ? Math.min(v, x) : Math.max(v, x); }
  return v;
}
function brokeSwing(B, i, up, hi, lo) { const v = swingBefore(B, i, up); return v == null || (up ? lo < v : hi > v); }
/* mes order blocks : la dernière bougie contraire juste avant une impulsion qui a laissé une FVG et cassé le creux (ou le sommet) d'avant (BOS).
   Zone = toute la bougie, mèches comprises. Comme une FVG, il est cassé quand une bougie de son unité clôture au-delà. it = le départ de l'impulsion. */
function obList(B) {
  const at = atrArr(B), out = [], n = B.length;
  for (let i = 2; i < n; i++) {
    const d = B[i].l - B[i - 2].h >= 0.1 * at[i] && B[i].l > B[i - 2].h ? 1 : B[i - 2].l - B[i].h >= 0.1 * at[i] && B[i].h < B[i - 2].l ? -1 : 0;
    if (!d) continue;
    let j = i - 2; while (j >= Math.max(0, i - 5) && (B[j].c - B[j].o) * d >= 0) j--;
    if (j < Math.max(0, i - 5) || out.some((o) => o.i0 === j && o.dir === d)) continue;
    const up = d === -1, top = B[j].h, bot = B[j].l;
    let it = j; for (let k = j + 1; k < i; k++) if (up ? B[k].h > B[it].h : B[k].l < B[it].l) it = k;
    let brokeAt = -1; for (let k = i + 1; k < n; k++) if (up ? B[k].c > top : B[k].c < bot) { brokeAt = k; break; }
    const v = swingBefore(B, it, up); let b = v == null ? i : -1;
    for (let k = it + 1; b < 0 && k < (brokeAt < 0 ? n : brokeAt); k++) if (up ? B[k].l < v : B[k].h > v) b = k;
    if (b < 0) continue; // pas de BOS : ce n'est pas un order block
    out.push({ ob: true, dir: d, top, bot, i0: j, it, iEnd: Math.max(i, b), mid: (top + bot) / 2, valid: brokeAt < 0, ...(brokeAt < 0 ? {} : { brokeAt }) });
  }
  return out;
}
function fibLegs(B, s) {
  const L = [], m = legInfo(s), at = atrArr(B), n = B.length, free = (i, up) => { for (let j = i + 1; j < n; j++) if (up ? B[j].h > B[i].h : B[j].l < B[i].l) return false; return true; };
  for (const P of [1, 2]) for (const up of [true, false]) for (let i = n - 1 - P; i >= Math.max(P, n - 60); i--) {
    let ok = true;
    for (let j = i - P; j <= i + P && ok; j++) if (j !== i && (up ? B[j].h > B[i].h || (j < i && B[j].h === B[i].h) : B[j].l < B[i].l || (j < i && B[j].l === B[i].l))) ok = false;
    if (!ok || !free(i, up)) continue;
    const w = B.slice(i), dir = up ? -1 : 1, hi = up ? B[i].h : Math.max(...w.map((b) => b.h)), lo = up ? Math.min(...w.map((b) => b.l)) : B[i].l, big = hi - lo >= 1.5 * at[n - 1] && (P === 2 || brokeSwing(B, i, up, hi, lo));
    if (big && !L.some((g) => g.i === i && g.dir === dir)) L.push({ ...legInfo({ st: dir, legHi: hi, legLo: lo }), i, dir, n: "dernier swing" });
    if (big || P === 2) break;
  }
  if (m) L.push({ ...m, i: s.protI, dir: 0, n: "grand mouvement" });
  return L;
}
/* mes FVG d'une unité, avec le filtre Fibonacci : haussière valable sous 50 % (discount), baissière au-dessus (premium).
   Sur le dernier swing, seule la FVG laissée dans le sens de ce swing compte. Une FVG reste valable tant qu'aucune bougie
   de son unité n'a CLÔTURÉ au-delà : un simple passage du prix ne l'efface pas. */
function fibZone(B, tf, px, bias = 0, poi = ["FVG"], again = false) {
  const s = structure(B, 3), legs = fibLegs(B, s), all = [], bads = [], F = [...(poi.includes("FVG") ? fvgList(B) : []), ...(poi.includes("OB") ? obList(B) : [])], V = F.filter((f) => f.valid).sort((x, y) => y.iEnd - x.iEnd || !!x.ob - !!y.ob);
  legs.forEach((leg) => { const first = { FVG: true, OB: true }; V.forEach((f) => {
    const kd = f.ob ? "OB" : "FVG", top = first[kd];
    if (leg.dir ? f.dir !== leg.dir || (f.ob ? f.it : f.i0) < leg.i : f.iEnd < leg.i) return;
    if (f.top <= leg.lo || f.bot >= leg.hi) return;
    const z = { ...f, tf, tEnd: B[f.iEnd].t + TF_MS[tf], leg, legT: B[leg.i].t, side: f.mid >= leg.eq ? "Premium" : "Discount", pd: f.dir === -1 ? f.mid >= leg.eq : f.mid <= leg.eq };
    if (!z.pd && RULE.fib) { bads.push(z); return; }
    const q = all.find((o) => o.iEnd === z.iEnd && !!o.ob === !!z.ob && o.dir === z.dir);
    if (bias && z.dir !== bias) { if (!q) all.push({ ...z, main: false, con: true }); return; } // contre le biais journalier : montrée, jamais suivie d'office
    if (!q) all.push({ ...z, main: top }); else if (top) q.main = true;
    first[kd] = false; // main : la FVG la plus récente de ce tracé, celle que je suis ; les autres restent en réserve
  }); });
  const away = (f) => Math.max(0, f.dir === 1 ? px - f.top : f.bot - px);
  all.sort((x, y) => away(x) - away(y) || y.iEnd - x.iEnd); // la plus proche du prix d'abord
  const f = all.find((z) => z.main) || null;
  // la dernière zone que je suivais et qu'une bougie de son unité vient de casser en clôture (24 h au plus)
  let lost = null;
  if (!again) for (const x of F.filter((o) => !o.valid && o.brokeAt >= B.length - 86400000 / TF_MS[tf] && (!bias || o.dir === bias)).sort((x, y) => y.brokeAt - x.brokeAt || y.iEnd - x.iEnd || !!x.ob - !!y.ob).slice(0, 4)) {
    const C = B.slice(0, x.brokeAt), q = fibZone(C, tf, C[C.length - 1].c, bias, poi, true).all.find((o) => o.main && o.iEnd === x.iEnd && !!o.ob === !!x.ob);
    if (q) { lost = { ...q, at: B[x.brokeAt].t + TF_MS[tf] }; break; }
  }
  return { tf, s, lost, leg: f ? f.leg : legs[legs.length - 1] || null, f, all, bad: bads[0] || null, con: all.find((z) => z.con) || null };
}
/* la théorie de Dow, comme je la lis à l'œil. Tendance baissière : sommets et creux de plus en plus bas.
   prot = le dernier vrai sommet : celui d'où est partie la chute qui a cassé le creux d'avant (swing de 5 bougies).
   ALERTE (al) : une bougie clôture au-dessus de ce sommet, ou au-dessus du sommet du rebond (h) après un creux plus haut. La tendance peut changer.
   CONFIRMÉE : les deux sont cassés, ou, après l'alerte, le prix fait un repli puis un nouveau BOS. Une clôture sous le dernier creux annule l'alerte.
   Une hausse se lit pareil, sur un graphique retourné. al2 = le niveau de l'alerte ; cf = la clôture qui confirme (null : il manque encore un repli) ; lv = la clôture qui continue la tendance. */
function dow(B) {
  const n = B.length, ev = [], UP = B.map((b) => ({ h: -b.l, l: -b.h, c: -b.c }));
  const piv = (X, c, P) => { if (c < P) return false; for (let j = c - P; j <= c + P; j++) if (j !== c && (X[j].h > X[c].h || (j < c && X[j].h === X[c].h))) return false; return true; };
  let st = 0, X = B, al = false, aI = -1, pb = false, hb = false, prot = null, pI = -1, lv = null, eI = -1, H = [];
  const top = () => H.reduce((a, k) => (a < 0 || X[k].h > X[a].h ? k : a), -1); // le plus haut sommet du rebond
  // le dernier sommet d'où est partie la chute jusqu'au dernier creux (il se voit deux bougies après)
  const last = (i) => { for (let c = Math.min(i - 2, eI - 1); c > Math.max(pI, 1); c--) if (piv(X, c, 2) && brokeSwing(X, c, true, X[c].h, X[eI].l)) return c; return -1; };
  const prots = (i) => { const c = last(i); if (c > pI) { pI = c; prot = X[c].h; } };
  const flip = (d, i, from) => { // nouvelle tendance d, à partir du sommet from qui vient de casser
    st = d; X = d === -1 ? B : UP; al = pb = hb = false; aI = -1; H = [];
    pI = from; for (let j = from; j <= i; j++) if (X[j].h > X[pI].h) pI = j;
    prot = X[pI].h; eI = pI; for (let j = pI; j <= i; j++) if (X[j].l < X[eI].l) eI = j;
    lv = X[eI].l; ev.push({ i, dir: d, k: "tendance" });
  };
  let a = -1, z = -1;
  for (let i = 0; i < n; i++) {
    if (!st) {
      if (piv(B, i - 3, 3)) a = i - 3; if (piv(UP, i - 3, 3)) z = i - 3;
      if (a >= 0 && B[i].c > B[a].h) flip(1, i, a); else if (z >= 0 && B[i].c < B[z].l) flip(-1, i, z);
      continue;
    }
    if (i - 3 > eI && piv(X, i - 3, 3)) H.push(i - 3);
    const x = X[i], k = top();
    if (x.l < X[eI].l) { eI = i; H = []; hb = false; }
    if (x.c < lv) { // BOS dans le sens de la tendance : elle continue
      if (al) ev.push({ i, dir: st, k: "reprise" });
      al = pb = false; lv = X[eI].l; prots(i);
      continue;
    }
    if (!al && lv === X[eI].l && i - 2 <= eI + 1) prots(i); // le creux vient d'être cassé en clôture : ce sommet peut apparaître juste après
    if (x.c > prot) pb = true; if (k >= 0 && k > eI && x.c > X[k].h) hb = true;
    if ((pb && hb) || (al && k >= 0 && x.c > X[k].h && H.some((q) => q > aI))) { flip(-st, i, k); continue; }
    if (!al && (pb || hb)) { al = true; aI = i; ev.push({ i, dir: st, k: "alerte" }); }
  }
  if (!st) return { st, al, ev };
  const s = st === -1 ? 1 : -1, k = top(), hv = k >= 0 ? X[k].h : null, neuf = H.some((q) => q > aI);
  const cf = !al ? null : hb ? (neuf ? Math.min(prot, hv) : prot) : hv;
  return { st, al, ev, prot: s * prot, protI: pI, lv: s * lv, eI, h: hv == null ? null : s * hv, al2: s * (hv == null ? prot : Math.min(prot, hv)), al2I: hv != null && hv < prot ? k : pI, aI, cf: cf == null ? null : s * cf };
}
/* le biais journalier : la théorie de Dow sur le Daily, avec ses bougies clôturées. lvl = la clôture qui met la tendance en alerte ;
   en alerte (al) : cf = la clôture qui confirme le changement, lv = celle qui annule l'alerte */
function dayBias(D) {
  if (!D || D.length < 30) return { d: 0, known: false };
  const s = dow(D); if (!s.st) return { d: 0, known: true };
  const c = s.ev.filter((e) => e.k === "tendance").pop();
  return { d: s.st, al: s.al, lvl: s.al2, t: D[s.al2I].t, lv: s.lv, lvT: D[s.eI].t, cf: s.cf, aT: s.al ? barEnd(D[s.aI], "D") : null, since: barEnd(D[c.i], "D"), known: true };
}
/* le haut (PDH) et le bas (PDL) de la veille : la dernière bougie Daily clôturée, comparée à celle d'avant.
   Elle prend un côté en mèche et clôture à l'intérieur : l'autre côté devient la liquidité à viser (d = 1 vers le PDH, -1 vers le PDL).
   pris : 1 haut, -1 bas, 2 les deux, 3 clôture au-delà, 0 rien. hT et lT : le niveau a été touché depuis. */
function dayLiq(D, M15, px, now) {
  if (!D || D.length < 2) return null;
  const b = D[D.length - 1], p = D[D.length - 2], t0 = barEnd(b, "D"); if (now - t0 > 5 * TF_MS.D) return null;
  const up = b.h > p.h, dn = b.l < p.l, pris = b.c > p.h || b.c < p.l ? 3 : up && dn ? 2 : up ? 1 : dn ? -1 : 0, d = pris === 1 ? -1 : pris === -1 ? 1 : 0;
  const S = M15.filter((q) => q.t >= t0), hT = px >= b.h || S.some((q) => q.h >= b.h), lT = px <= b.l || S.some((q) => q.l <= b.l);
  return { d, pris, hi: b.h, lo: b.l, ph: p.h, pl: p.l, t: b.t, t0, p0: barEnd(p, "D"), hT, lT, tgt: d === 1 ? b.h : d === -1 ? b.l : null, hit: d === 1 ? hT : d === -1 ? lT : false };
}
/* le PDH (vente) ou le PDL (achat) pris dans ma zone, pendant la séquence x : la première bougie M15 de la journée à toucher le niveau
   touche aussi ma zone, entre l'arrivée du prix et la cassure. Un niveau situé avant ma zone ne compte pas. Je regarde la journée en cours, puis celle d'avant.
   C'est une information : elle ne change ni la séquence ni l'entrée. */
function dayTaken(M15, q, z, dir, x) {
  if (!q || !z || x.n < 2) return null;
  const a = x.at[0].t, e = x.n === 4 ? x.at[3].t + TF_MS[x.tf] : Infinity;
  for (const [t0, t1, hi, lo] of [[q.t0, Infinity, q.hi, q.lo], [q.p0, q.t0, q.ph, q.pl]]) {
    const p = dir === -1 ? hi : lo, b = M15.find((k) => k.t >= t0 && k.t < t1 && (dir === -1 ? k.h >= p : k.l <= p));
    if (b && b.t >= a && b.t < e && b.h >= z.bot && b.l <= z.top && (dir === -1 ? p >= z.bot : p <= z.top)) return { p, t: b.t };
  }
  return null;
}
/* bougies importées sans Daily : je le reconstruis avec le H4, s'il y a au moins 40 jours */
function dayFrom(H4) {
  const out = [];
  H4.forEach((b) => { const t = Math.floor(b.t / 86400000) * 86400000, w = out[out.length - 1]; if (w && w.t === t) { w.h = Math.max(w.h, b.h); w.l = Math.min(w.l, b.l); w.c = b.c; } else out.push({ ...b, t }); });
  out.pop(); return out.length >= 40 ? out : null; // la journée en cours ne compte pas
}
/* la FVG H4 donne ma zone, dans le sens du Daily ; sans FVG H4 valable, je regarde en H1 */
function trendZone(H4, H1, px, bias = 0) {
  const a = fibZone(H4, "H4", px, bias), b = fibZone(H1, "H1", px, bias), u = a.f ? a : b.f ? b : null;
  return { a, b, z: u && u.f, leg: u && u.leg, dir: u ? u.f.dir : 0 };
}
const zKey = (z) => (z ? [z.tf, z.tEnd, z.dir, ...(z.ob ? ["OB"] : [])].join("|") : "");
/* les liquidités devant : swings H1 et H4 encore intacts au-delà de l'entrée, avec les bougies connues à ce moment, la plus proche d'abord */
function posLiqs(r, d, en, t) {
  const out = [];
  for (const tf of ["H1", "H4"]) {
    const B = r.data[tf].filter((b) => b.t + TF_MS[tf] <= t).slice(-150), n = B.length;
    for (let i = n - 2; i > 0; i--) {
      const v = (b) => (d === 1 ? b.h : -b.l), p = v(B[i]);
      if (p <= v(B[i - 1]) || p <= v(B[i + 1]) || p <= d * en || B.slice(i + 1).some((b) => v(b) > p)) continue;
      out.push({ p: d * p, tf, n: `${d === 1 ? "BSL" : "SSL"} ${tf}` });
    }
  }
  return out.sort((a, b) => Math.abs(a.p - en) - Math.abs(b.p - en) || (a.tf === "H4" ? -1 : 1));
}
/* la séquence dans une zone. Une cassure confirmée depuis plus de deux bougies : trop tard pour entrer. On lit la séquence suivante,
   mais on garde l'ancienne à l'écran (held) tant que la suivante n'a pas pris de liquidité, au plus 4 heures.
   Après la première entrée, si le prix repart vers la liquidité visée (la première H1 ou H4 à 1R ou plus), je cherche aussi une continuation. */
function readSeq(M15, z, now, D) {
  if (D && D[z.tf] && RULE.clot) z = { ...z, bars: D[z.tf] };
  let x = readExec(M15, z.dir, z), past = null, px = null;
  const old = () => x.n === 4 && now - x.at[3].t > 3 * TF_MS[x.tf];
  const keep = () => { px = x; past = { t: x.at[3].t + TF_MS[x.tf], tf: x.tf, conf: x.conf, sl: x.ext, en: x.open ? x.open.p : null, z: x.at[2].z, cont: !!x.cont }; };
  for (let g = 0; g < 60 && old(); g++) { keep(); x = readExec(M15, z.dir, { ...z, after: past.t }); }
  if (RULE.cont && RULE.ltf.includes("M15") && past && D && past.en != null && (past.en - past.sl) * z.dir > 0 && x.n < 2) {
    const R = Math.abs(past.en - past.sl), q = posLiqs({ data: D }, z.dir, past.en, past.t).find((o) => Math.abs(o.p - past.en) / R >= PLAN.tp1), B = q && { t: past.t, sl: past.sl, tgt: q.p }, first = x;
    if (B) for (let g = 0; g < 20; g++) { const c = readCont(M15, z.dir, B, past.t); x = c && c.n > first.n ? c : first; if (!old()) break; keep(); }
  }
  if (past && past.en != null && (past.en - past.sl) * z.dir > 0) {
    const r = Math.abs(past.en - past.sl), B = M15.filter((b) => b.t >= past.t);
    past.res = followPos({ d: z.dir, en: past.en, sl: past.sl, tp1: past.en + z.dir * PLAN.tp1 * r, tp2: past.en + z.dir * PLAN.tp * r }, B);
  }
  const held = !!(past && x.n <= 1 && now - past.t < 4 * 3600000);
  return { x: held ? px : x, past, held, late: held || old() };
}
/* choix de la zone : celle que j'ai choisie ; sinon H4 avant H1, puis celle où ma séquence est la plus avancée, puis la plus proche */
function pickZone(a, b, M15, now, pick, D) {
  const L = [...a.all, ...b.all].map((z) => ({ z, q: readSeq(M15, z, now, D) })), last = M15.slice(-24),
    near = (z) => last.some((b) => b.h >= z.bot && b.l <= z.top), rank = (c) => (c.q.held ? 1 : c.q.x.n === 1 && !near(c.z) ? 0 : c.q.x.n); // touchée il y a plus de 6 h sans suite : elle ne passe plus devant
  const mine = pick && L.find((c) => zKey(c.z) === pick), pool = L.filter((c) => c.z.main && c.z.tf === (a.f ? "H4" : "H1"));
  let best = null; pool.forEach((c) => { if (!best || rank(c) > rank(best)) best = c; }); // à égalité : la plus proche, déjà en tête
  return { best: mine || best, mine: !!mine, L };
}
const zPick = (m) => (DB.get("zonePick", {})[m] || null);
const overlap = (a, b) => a && b && a.top >= b.bot && a.bot <= b.top;

/* ═════════ JUV STRATÉGIE 3.0 ═════════ */
function analyse(data, market, now = Date.now(), pick = zPick(market)) {
  const { D, H4, H1, M15, px } = data, dec = mkOf(market).dec != null ? mkOf(market).dec : mkOf(market).pip ? 5 : px < 10 ? 5 : px < 1000 ? 3 : 2;
  // 1 · biais journalier · 2 · zone dans le même sens · 3 · confirmation M30 / M15, à la clôture de cassure
  if (typeof poiNow === "function") RULE.poi = poiNow();
  const day0 = dayBias(D), bias = RULE.day ? day0.d : 0, only = (q, on) => (on ? q : { ...q, f: null, all: [], bad: null, con: null, lost: null }), a = only(fibZone(H4, "H4", px, bias, RULE.poi), RULE.h4), b = only(fibZone(H1, "H1", px, bias, RULE.poi), RULE.h1), { best, mine, L } = pickZone(a, b, M15, now, pick, data);
  const zone = best && best.z, dir = zone ? zone.dir : 0, leg = zone && zone.leg, legT = zone && zone.legT;
  let where = null;
  if (zone) {
    const at = atrArr(H1), away = dir === -1 ? zone.bot - px : px - zone.top;
    where = away <= 0 ? "Sur la zone" : away <= at[at.length - 1] ? "Proche" : "En cours";
  }
  const { x, past, held, late } = best ? best.q : { x: { n: 0, at: [], state: M15_STATES[0], tf: "M30" }, past: null, held: false, late: false };
  const others = L.filter((c) => c !== best).map((c) => ({ z: c.z, n: 2 + (c.q.held ? 1 : c.q.x.n) }));
  // 4 · contexte
  const t = torontoNow(), day = (TRADE_DAYS[market] || []).includes(t.wd), ses = sessionAt(t.mins);
  const dq = typeof dayQuality === "function" ? dayQuality(isoToday(), market) : { k: "ok", reasons: [] };
  const q4 = h4Liquidity(H4), liq = dir === 1 ? q4.bsl : dir === -1 ? q4.ssl : null, against = !!(zone && bias && dir !== bias);
  // le PDH ou le PDL à viser est de l'autre côté : j'attends qu'il soit pris, ou que la journée finisse
  const pd = RULE.pd ? dayLiq(D, M15, px, now) : null, ok = !!(zone && !against && !mkOf(market).ref), pdHold = !!(ok && pd && pd.d && pd.d !== dir && !pd.hit), al = !!(bias && day0.al), hold = pdHold || (ok && al);
  // ma zone a cassé, ou le prix est passé au-delà : les liquidités qu'il va chercher, puis le retournement possible
  const lost = a.lost || (!a.f && b.lost) || null, over = zone && !against && !x.cont && x.n > 0 && x.n < 4 && (dir === -1 ? px > zone.top : px < zone.bot), z0 = over ? zone : !zone ? lost : null;
  const rv = z0 && (!bias || z0.dir === bias) ? beyond(data, z0.dir, z0, bias && (z0.dir === -1 ? day0.lvl > z0.top : day0.lvl < z0.bot) ? day0.lvl : z0.dir === -1 ? z0.leg.hi : z0.leg.lo) : null;
  const k = dq.k === "bad" || !zone || against ? "none" : x.n === 4 && !late && !hold && day && ses && dq.k !== "warn" ? "aplus" : "form";
  return { ltf: x.tf, day0, al, pdHold, lost, rv, bias, bLvl: day0.lvl, bT: day0.t, bKnown: RULE.day && day0.known, pd, pdz: dayTaken(M15, pd, x.cont || zone, dir, x), hold, against, con: a.con || b.con, dir, zone, leg, legT, zTf: zone ? zone.tf : null, side: zone ? zone.side : null, where, k, x, cont: x.n ? x.cont || null : null, past, held, mine, others, a, b, late, day, ses, dq, liq, px, dec, m15State: x.state, conf: x.n >= 3 ? x.conf : null, at: new Date(now), live: data.live, proxy: !!data.proxy, lastBar: M15[M15.length - 1].t, data: { D, H4, H1, M15 }, m: market, px0: px };
}

/* ═════════ affichage ═════════ */
/* comparaison ta préparation ↔ lecture de l'application (rec = résumé enregistré d'une analyse) */
function compareData(p, rec) {
  const pz = { top: num(p.zTop), bot: num(p.zBot) };
  const zoneSame = rec.zTop != null && pz.top != null && pz.bot != null ? overlap({ top: Math.max(pz.top, pz.bot), bot: Math.min(pz.top, pz.bot) }, { top: rec.zTop, bot: rec.zBot }) : null;
  const tr = prepTrend(p), tn = (d) => (d === 1 ? "Haussière" : d === -1 ? "Baissière" : "Aucune"), fib = prepFib(p);
  return [
    ["Biais journalier", p.biasD || "—", rec.bias == null ? "—" : bTxt(rec.bias), p.biasD && rec.bias != null ? bNum(p.biasD) === rec.bias : null],
    ["Tendance (FVG)", tr != null ? tn(tr) : "—", tn(rec.dir), tr != null ? tr === rec.dir : null],
    ["Zone (unité)", p.zoneTf || "—", rec.zTf || "aucune", p.zoneTf ? p.zoneTf === rec.zTf : null],
    ["Zone (prix)", pz.top != null ? `${p.zBot}–${p.zTop}` : "—", rec.zTop != null ? `${fmtNum(rec.zBot, rec.dec)}–${fmtNum(rec.zTop, rec.dec)}` : "—", zoneSame],
    ["Fibonacci", fib.side || "—", rec.side || "—", fib.side && rec.side ? fib.side === rec.side : null],
    ["Confirmation", p.m15 || "—", rec.m15State, p.m15 ? p.m15 === rec.m15State : null],
  ];
}
const recOf = (r) => ({ v: 3, bias: r.bKnown ? r.bias : null, dir: r.dir, side: r.side, zTf: r.zTf, zTop: r.zone ? r.zone.top : null, zBot: r.zone ? r.zone.bot : null, m15State: r.m15State, verdict: r.k, dec: r.dec, proxy: r.proxy, at: Date.now() });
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
  return `<p class="note">Chaque jour où tu remplis ta préparation à la main et où l'Analyse tourne, la plateforme compare les deux. Objectif du brief : 5 à 10 journées avant de te fier au verdict.</p>
    <div class="grid g4" style="margin:12px 0">
      <div class="stat"><span class="lbl">Journées comparées</span><span class="big ${days >= 5 ? "" : "red"}">${days}</span><span class="sub">${days >= 10 ? "validation complète" : days >= 5 ? "minimum atteint" : `encore ${5 - days} au minimum`}</span></div>
      <div class="stat"><span class="lbl">Accord global</span><span class="big">${tot ? pct + " %" : "—"}</span><span class="sub">${okN} sur ${tot} éléments</span></div>
      <div class="stat"><span class="lbl">Tendance (FVG)</span><span class="big">${per("Tendance (FVG)")}</span></div>
      <div class="stat"><span class="lbl">Zone (prix)</span><span class="big">${per("Zone (prix)")}</span></div>
    </div>
    ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Jour</th><th>Marché</th><th>Tendance</th><th>Fibonacci</th><th>Zone</th><th>Confirmation</th><th>Accord</th></tr></thead><tbody>
      ${rows.slice(0, 20).map((r) => { const g = (n) => { const c = r.cmp.find((x) => x[0] === n); return c ? (c[3] ? '<span class="pos">✓</span>' : `<span class="neg" title="toi : ${esc(c[1])} · app : ${esc(c[2])}">≠</span>`) : "—"; }; return `<tr><td>${esc(dateFr(r.d))}</td><td>${esc(r.m)}</td><td>${g("Tendance (FVG)")}</td><td>${g("Fibonacci")}</td><td>${g("Zone (prix)")}</td><td>${g("Confirmation")}</td><td>${Math.round((r.ok / r.n) * 100)} %</td></tr>`; }).join("")}
    </tbody></table></div>${pct && tot >= 15 && pct < 70 ? `<div class="rule" style="margin-top:12px">${svg("warn", "ic")}<div>Accord sous 70 % : la logique de l'application doit être corrigée avant de t'y fier (jamais ta stratégie). Montre-moi les jours en écart.</div></div>` : ""}` : `<p>Pas encore de journée comparée. Remplis ta préparation à la main le matin, puis ouvre l'Analyse du même marché.</p>`}`;
}

/* ═════════ alerte de zone : le prix arrive sur la zone d'attaque (marchés à lecture automatique, page ouverte) ═════════ */
async function zoneWatch() {
  if (!DB.get("zoneAlertOn", false)) return;
  const t = torontoNow();
  if (!SESSIONS.some((s) => t.mins >= s.a - 60 && t.mins < s.b)) return; // de 1 h avant chaque session jusqu'à sa fin
  const done = DB.get("zoneAlerted", {});
  for (const m of MK.filter((x) => x.auto).map((x) => x.id)) {
    if (saOn(m)) continue; // déjà surveillé étape par étape
    if (!(TRADE_DAYS[m] || []).includes(t.wd)) continue;
    if (typeof dayQuality === "function" && dayQuality(isoToday(), m).k === "bad") continue; // jour à éviter : pas d'alerte
    if (getWeek(mondayOf(isoToday()), m).prio === "Écarté") continue;
    try {
      const r = await runAnalysis(m);
      const key = isoToday() + "|" + m;
      if (r.where === "Sur la zone" && r.zone && !r.against && !done[key]) {
        done[key] = Date.now();
        const msg = `${m} : le prix est sur ta zone d'attaque (${r.zone.ob ? "OB" : "FVG"} ${r.zTf} ${fmtNum(r.zone.bot, r.dec)}–${fmtNum(r.zone.top, r.dec)}). ${RULE.clot && r.x.n <= 1 && (r.x.gate || !r.x.n) ? `Attends d'abord la clôture de la bougie ${r.zTf}.` : `Passe en ${ltfT("puis")} et attends ta confirmation.`}${r.hold ? ` ${pdWait(r)}` : ""}`;
        showNotif("Juv Trading · zone atteinte", msg, "zone-" + m, "./#analyse");
        toast(msg, 8000);
      }
    } catch (e) { /* données indisponibles : on réessaie au prochain passage */ }
  }
  const keys = Object.keys(done).sort().slice(-40);
  DB.set("zoneAlerted", Object.fromEntries(keys.map((k) => [k, done[k]])));
}
document.addEventListener("juv:ready", () => { setTimeout(zoneWatch, 8000); setInterval(zoneWatch, 10 * 60000); });
