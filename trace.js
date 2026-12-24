/* Tracé de l'application sur un graphique TradingView Lightweight Charts (bibliothèque officielle de TradingView, Apache 2.0).
   Dessine : la zone (FVG), la dernière cassure, les liquidités, l'outil Long ou Short (SL, TP1 à 1R puis BE, objectif 1,5R),
   puis le chemin du scénario A et celui du scénario B. */
"use strict";

const TR = { data: {}, key: null, el: null, chart: null };
const TR_COL = { up: "#22c55e", dn: "#ff3b4a", a: "#ffffff", b: "#f59e0b", liq: "#a1a1aa" };
/* mesuré le 24/12/2026 : 2 ans de M15 (BTC, or PAXG, ETH), mar-mer-jeu dans mes sessions, 2 trades max par jour et par marché,
   entrée à l'ouverture après la cassure, BE à 1R, objectif 1,5R : 285 trades, +0,10R ± 0,13 en moyenne, avant frais */
const TR_TEST = "Sur 2 ans (BTC, or, ETH), tes règles lues mécaniquement : 43 % au stop, 21 % à BE, 35 % à 1,5R, soit +0,10R par trade avant frais et spread. L'écart possible (± 0,13R) est plus grand que ce gain : ce n'est pas encore une preuve.";

/* lit Daily, H4, H1, M15 ; gardé 3 minutes pour ne pas redemander les bougies à chaque clic */
async function readMarket(m) {
  const old = TR.data[m];
  if (old && Date.now() - old.at < 180000 && m15Slot(old.at) === m15Slot(Date.now())) return old;
  const B = {}; for (const k of ["D", "H4", "H1"]) B[k] = await liveBars(m, k);
  const px = B.H1[B.H1.length - 1].c, R = {};
  for (const k of ["D", "H4", "H1"]) {
    const C = closed(B[k], k);
    if (C.length < 30) throw new Error(`pas assez de bougies ${k} pour ${m}`);
    R[k] = readTf(C, k, px);
  }
  const F = forecast(R, px);
  let P = mkOf(m).ref ? null : planOf(F, R, px); // le DXY ne se trade pas : pas de position
  if (P) {
    // la confirmation décide : on la lit en M30 et M15 depuis le contact avec la zone
    const q = readExec(closed(await liveBars(m, "M15"), "M15"), F.d, F.z.f);
    P.n = q.n; P.tf = q.tf; P.touch = q.start >= 0; P.restart = !!q.restart;
    if (q.n === 4) {
      const en = q.open ? q.open.p : px, r = (q.ext - en) * -F.d;
      if (r > 0) {
        P = { ...P, en, sl: q.ext, r, conf: q.conf, tp1: en + F.d * PLAN.tp1 * r, tp2: en + F.d * PLAN.tp * r, real: true, near: null, t: q.open ? q.open.t : Date.now() };
        P.st = q.open ? followPos(P, q.E.filter((b) => b.t >= q.open.t)) : "open";
        const o = new Date(new Date(P.t).toLocaleString("en-US", { timeZone: "America/Toronto" }));
        P.ses = sessionAt(o.getHours() * 60 + o.getMinutes()); P.plan = mkOf(m).days.includes(o.getDay()) && !!P.ses && dayQuality(isoToday(), m).k !== "bad"; // son plan : ses jours, ses sessions, pas un jour à éviter
      }
    }
  }
  return (TR.data[m] = { m, B, R, px, F, P, at: Date.now() });
}
const trFmt = (m, v) => fmtNum(v, mkOf(m).pip ? 5 : m === "DXY" ? 3 : 2);

/* les deux scénarios en phrases courtes */
function trText(x) {
  const { F, m } = x, f = (v) => trFmt(m, v);
  if (!F.d) {
    const u = F.up[0], l = F.dn[0];
    return { t: "Pas de prévision claire", a: `${F.why} : je ne force pas de scénario.`, b: u && l ? `Le prix est entre la ${l.n} ${f(l.p)} et la ${u.n} ${f(u.p)}. J'attends qu'il en prenne une.` : "J'attends une structure plus nette." };
  }
  const buy = F.d === 1, z = F.z, zn = z ? `la FVG ${buy ? "haussière" : "baissière"} ${z.n} ${f(z.f.bot)}–${f(z.f.top)}` : "", inZ = z && x.px <= z.f.top && x.px >= z.f.bot;
  const go = F.t1 ? `${buy ? "monter" : "descendre"} vers la ${F.t1.n} ${f(F.t1.p)}${F.t2 ? `, puis la ${F.t2.n} ${f(F.t2.p)}` : ""}` : `continuer à ${buy ? "monter" : "descendre"}`;
  return {
    t: buy ? "Scénario principal : haussier" : "Scénario principal : baissier",
    a: `${z ? (inZ ? `Le prix est dans ${zn}. Si ma confirmation se fait en M30 ou M15` : `Si le prix revient dans ${zn} et que ma confirmation se fait en M30 ou M15`) : `Si le prix garde sa structure ${buy ? "haussière" : "baissière"}`}, il peut ${go}.`,
    b: F.inv != null ? `Si une bougie clôture ${buy ? "sous" : "au-dessus de"} ${f(F.inv)}, le scénario A est annulé${F.opp ? ` et le prix peut aller vers la ${F.opp.n} ${f(F.opp.p)}` : ""}.` : "Si la structure casse dans l'autre sens, le scénario A est annulé.",
  };
}

/* ce qu'il a écrit et ce que l'application lit : on montre les écarts, on ne tranche pas */
function trDiff(x, w) {
  return [["H4", "H4"], ["H1", "H1"]].filter(([k]) => w[k] && w[k].zone && zDir(w[k]) !== x.R[k].d).map(([k, n]) => { const g = (d) => (d === 1 ? "FVG haussière" : d === -1 ? "FVG baissière" : "aucune FVG valable"); return `${n} : toi ${g(zDir(w[k]))}, l'application ${g(x.R[k].d)}`; });
}

function traceHtml(m, w) {
  const x = TR.data[m], src = liveNote(m);
  const body = x ? (() => {
    const t = trText(x), df = trDiff(x, w);
    return `<section class="card tr-txt"><h3>${esc(t.t)}</h3>
      <p><b class="tr-a">A</b>${esc(t.a)}</p>
      ${x.P ? posHtml(x) : ""}
      <p><b class="tr-b">B</b>${esc(t.b)}</p>
      ${df.length ? `<div class="rule" style="margin-top:12px">${svg("warn", "ic")}<div><b>Pas d'accord avec toi.</b> ${esc(df.join(" · "))}. Revérifie sur ton graphique : c'est toi qui décides.<div class="actions" style="margin-top:8px"><button class="btn ghost" id="trUse">Remplacer mes cases par cette lecture</button></div></div></div>` : ""}
      <p class="note">C'est une carte, pas une certitude. ${TR_TEST ? TR_TEST + " " : ""}${esc(src)}</p></section>`;
  })() : "";
  return `<div class="tr-box"><div id="trChart" class="tr-chart"></div>${x ? "" : `<div class="tr-wait" id="trWait">${TR.err && TR.err.m === m ? `Lecture impossible : ${esc(TR.err.t)}. <button class="btn ghost" id="trRetry">Réessayer</button>` : "Lecture des bougies…"}</div>`}</div>${body}`;
}

const TR_ST = {
  open: "Ni le stop ni TP1 n'ont été touchés. Si le prix s'est éloigné de l'entrée, je ne cours pas après. Vérifie sur ton graphique et passe par ta checklist.",
  tp1: "TP1 a été touché : stop à l'entrée (BE), j'attends l'objectif.", tp2: "L'objectif 1,5R a été touché : position terminée.",
  be: "TP1 puis le retour à l'entrée : sortie à BE.", sl: "Le stop a été touché : position terminée.",
};
/* le plan de la position, prêt à relire */
function posHtml(x) {
  const { P, m } = x, f = (v) => trFmt(m, v), c = [[P.real ? "Entrée" : "Entrée prévue", f(P.en), P.real ? `${P.conf} cassé en clôture` : "si ma confirmation se fait", ""], ["Stop loss", f(P.sl), P.real ? "derrière le dernier swing" : "derrière la zone", "sl"], ["TP1 · 1R", f(P.tp1), "je passe à BE", "tp"], ["Objectif · 1,5R", f(P.tp2), "2R au maximum", "tp"]];
  return `<div class="tr-plan"><div class="tr-ph"><span class="chip ${P.d === 1 ? "ok" : "red"}">${P.d === 1 ? "LONG" : "SHORT"}</span><button class="btn ghost" id="trRisk">Calculer mon risque</button></div>
    <div class="tr-pg">${c.map(([a, b, s, k]) => `<div class="${k}"><span>${a}</span><b>${b}</b><small>${s}</small></div>`).join("")}</div>
    <div class="tr-st">${EXEC_STEPS.map(([t], i) => `<i class="${i < P.n ? "on" : ""}" title="${i + 1}. ${esc(t)}"></i>`).join("")}</div>
    <p class="note" style="margin:6px 0 0"><b>Ma confirmation (${P.tf}) : ${P.n}/4.</b>${P.restart ? " Une cassure précédente a échoué." : ""} ${P.real ? `Cassure confirmée, entrée ${new Date(P.t).toLocaleString("fr-CA", { timeZone: "America/Toronto", weekday: "long", hour: "2-digit", minute: "2-digit" })}. ${TR_ST[P.st]}${P.plan ? "" : " <b>Hors de ton plan</b> (tes jours, tes sessions, pas un jour à éviter) : cette entrée ne compte pas."}` : P.n === 4 ? "La séquence est faite, mais le prix a dépassé le stop : scénario annulé." : !P.touch ? "Le prix n'est pas encore dans la zone : j'attends." : `Prochaine étape : ${esc(EXEC_STEPS[P.n][0])}. Pas d'entrée avant la clôture de cassure.`}</p>
    ${P.near ? `<p class="note" style="margin:8px 0 0;color:var(--warn)">Attention : la ${esc(P.near.n)} ${f(P.near.p)} est avant ton objectif. Le prix peut s'y retourner.</p>` : ""}</div>`;
}

/* dessin sur le graphique : un seul calque, recalculé à chaque déplacement */
function traceLayer(x, tf, n0, off) {
  let ch = null, se = null;
  const { R, F, px, m, P: pl } = x, B = x.B[tf].slice(off), f = (v) => trFmt(m, v), last = B.length - 1, r = R[tf];
  const idx = (t) => { let i = B.findIndex((b) => b.t >= t); if (i < 0) i = last; return i > 0 && B[i].t > t ? i - 1 : i; };
  const boxes = [], lines = [], paths = [], prices = [px];
  const addBox = (z, k, main) => { boxes.push({ i: idx(R[k].B[z.iEnd - 1].t), top: z.top, bot: z.bot, c: z.dir === 1 ? TR_COL.up : TR_COL.dn, n: `FVG ${k === "D" ? "Daily" : k}`, main }); prices.push(z.top, z.bot); };
  if (F.z) addBox(F.z.f, F.z.k, true);
  if (r.f && !(F.z && F.z.k === tf)) addBox(r.f, tf, false);
  const lvl = (o, side) => { if (!o) return; const k = R[o.k].B; let t = k[0].t; for (let i = k.length - 1; i >= 0; i--) if ((side === 1 ? k[i].h : k[i].l) === o.p) { t = k[i].t; break; } lines.push({ i: idx(t), p: o.p, n: `${o.n} ${f(o.p)}`, side }); prices.push(o.p); };
  lvl(F.up[0], 1); lvl(F.dn[0], -1); // la plus proche de chaque côté
  if (F.t2 && !pl) lvl(F.t2, F.d);
  const fz = F.z || { k: tf }, fl = R[fz.k].leg; // le 50 % du Fibonacci qui valide la zone
  if (fl) { lines.push({ i: idx(R[fz.k].B[R[fz.k].s.protI].t), p: fl.eq, n: `Fibonacci 50 % ${f(fl.eq)}`, side: 1 }); prices.push(fl.eq); }
  let pos = null;
  const ev = r.s.last ? { ...r.s.last, a: idx(r.B[r.s.last.i0].t), b: idx(r.B[r.s.last.i].t) } : null;
  if (F.d) {
    const z = F.z, inZ = z && px <= z.f.top && px >= z.f.bot, e = z ? (inZ ? px : (z.f.top + z.f.bot) / 2) : px, p0 = [last, px], pz = [last + (inZ || !z ? 1 : 7), e], gap = Math.abs(e - (F.t1 ? F.t1.p : px));
    if (pl) {
      // outil Long / Short posé sur l'entrée prévue ; le chemin A passe par TP1 (stop à BE) puis l'objectif
      const i = pl.real ? idx(pl.t) : last + (Math.abs(pl.en - px) < 0.1 * pl.r ? 1 : 7), s = (k) => pl.en + F.d * k * pl.r;
      pos = { i, j: Math.max(i, last) + 24 }; prices.push(pl.sl, pl.tp2);
      if (pl.real) {
        // position déjà déclenchée : le chemin part du prix actuel, vers ce qu'il reste à atteindre
        pz[0] = last; pz[1] = px;
        if (pl.st === "open") paths.push({ P: [p0, [last + 8, pl.tp1], [last + 12, s(0.45)], [last + 21, pl.tp2]], c: TR_COL.a, n: "A" });
        else if (pl.st === "tp1") paths.push({ P: [p0, [last + 14, pl.tp2]], c: TR_COL.a, n: "A" });
      } else { pz[0] = i; pz[1] = pl.en; }
      if (!pl.real) paths.push({ P: [p0, pz, [i + 7, pl.tp1], [i + 11, s(0.45)], [i + 21, pl.tp2]], c: TR_COL.a, n: "A" });
    } else if (F.t1) {
      const P = [p0, pz, [pz[0] + 8, e + F.d * gap * 0.55], [pz[0] + 11, e + F.d * gap * 0.35], [pz[0] + 18, F.t1.p]];
      if (F.t2) P.push([pz[0] + 21, F.t1.p - F.d * Math.abs(F.t2.p - F.t1.p) * 0.3], [pz[0] + 28, F.t2.p]);
      paths.push({ P, c: TR_COL.a, n: "A" });
    }
    if (F.inv != null && F.opp) {
      // liquidité opposée très loin : la flèche B montre seulement la direction, pour garder les bougies lisibles
      const all = Math.abs(F.opp.p - F.inv), room = 0.8 * Math.max(Math.abs((F.t1 ? F.t1.p : px) - F.inv), 6 * R.H4.atr), far = all > room, g = far ? room : all, s = -F.d, end = F.inv + s * g;
      paths.push({ P: [pz, [pz[0] + 7, F.inv + s * g * 0.4], [pz[0] + 11, F.inv + s * g * 0.1], [pz[0] + 20, end]], c: TR_COL.b, n: "B" });
      prices.push(end, F.inv);
      if (!far && !lines.some((l) => l.p === F.opp.p)) lvl(F.opp, -F.d);
    }
  }
  const draw = (ctx, size) => {
    const X = (i) => ch.timeScale().logicalToCoordinate(i), Y = (p) => se.priceToCoordinate(p), right = size.width;
    ctx.font = "600 11px Inter, system-ui, sans-serif"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
    const used = [], tag = (s, x0, y, c, al = "left") => { const w = ctx.measureText(s).width + 10; let a = al === "right" ? x0 - w : x0; a = Math.max(2, Math.min(right - w - 2, a)); let yy = y; for (let k = 0; k < 8 && used.some((u) => Math.abs(u.y - yy) < 17 && a < u.a + u.w && a + w > u.a); k++) yy += 17; used.push({ a, w, y: yy }); ctx.fillStyle = "rgba(10,10,12,.86)"; ctx.fillRect(a, yy - 8, w, 16); ctx.fillStyle = c; ctx.fillText(s, a + 5, yy + 0.5); };
    boxes.forEach((b) => { const x0 = X(b.i), y0 = Y(b.top), y1 = Y(b.bot); if (x0 == null || y0 == null) return; ctx.globalAlpha = b.main ? 0.24 : 0.12; ctx.fillStyle = b.c; ctx.fillRect(x0, y0, right - x0, Math.max(2, y1 - y0)); ctx.globalAlpha = 1; ctx.strokeStyle = b.c; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, right - x0 + 4, Math.max(2, y1 - y0)); });
    if (pos) {
      const a = X(pos.i), w = X(pos.j) - a, ye = Y(pl.en), bx = (p, c) => { const y = Y(p); ctx.fillStyle = c; ctx.fillRect(a, Math.min(y, ye), w, Math.abs(y - ye)); };
      bx(pl.tp2, "rgba(38,166,154,.28)"); bx(pl.sl, "rgba(239,83,80,.32)");
      [[pl.tp2, TR_COL.up, []], [pl.tp1, TR_COL.up, [4, 3]], [pl.en, "#fff", []], [pl.sl, TR_COL.dn, []]].forEach(([p, c, ds]) => { ctx.setLineDash(ds); ctx.strokeStyle = c; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(a, Y(p)); ctx.lineTo(a + w, Y(p)); ctx.stroke(); });
    }
    ctx.setLineDash([5, 4]);
    lines.forEach((l) => { const x0 = X(l.i), y = Y(l.p); if (y == null) return; ctx.strokeStyle = TR_COL.liq; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(right, y); ctx.stroke(); });
    if (ev) { const y = Y(ev.lvl), c = ev.dir === 1 ? TR_COL.up : TR_COL.dn; if (y != null) { ctx.setLineDash([]); ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(X(ev.a), y); ctx.lineTo(X(ev.b), y); ctx.stroke(); tag(ev.type, (X(ev.a) + X(ev.b)) / 2 - 16, y + (ev.dir === 1 ? -10 : 10), c); } }
    paths.forEach((p) => {
      const Q = p.P.map(([i, v]) => [X(i), Y(v)]); if (Q.some((q) => q[0] == null || q[1] == null)) return;
      ctx.setLineDash(p.n === "A" ? [] : [7, 5]); ctx.strokeStyle = p.c; ctx.lineWidth = 2.2; ctx.beginPath(); Q.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); ctx.setLineDash([]);
      const [a, b] = Q.slice(-2), g = Math.atan2(b[1] - a[1], b[0] - a[0]); ctx.fillStyle = p.c; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - 11 * Math.cos(g - 0.45), b[1] - 11 * Math.sin(g - 0.45)); ctx.lineTo(b[0] - 11 * Math.cos(g + 0.45), b[1] - 11 * Math.sin(g + 0.45)); ctx.fill();
      const c = [b[0] + 12, b[1]]; ctx.beginPath(); ctx.arc(c[0], c[1], 9, 0, 7); ctx.fill(); ctx.fillStyle = "#0a0a0c"; ctx.textAlign = "center"; ctx.fillText(p.n, c[0], c[1] + 0.5); ctx.textAlign = "left";
    });
    ctx.setLineDash([]);
    if (pos) { const a = X(pos.i) - 4, big = Math.abs(Y(pl.sl) - Y(pl.tp2)) > 66; [[pl.en, (pl.d === 1 ? "LONG" : "SHORT") + (pl.real ? "" : " prévu"), "#fff"], [pl.tp2, "Objectif 1,5R", TR_COL.up], [pl.tp1, "TP1 · BE", TR_COL.up], [pl.sl, "SL", TR_COL.dn]].slice(0, big ? 4 : 1).forEach(([p, s, c]) => tag(s, a, Y(p), c, "right")); }
    lines.forEach((l) => { const y = Y(l.p); if (y != null) tag(l.n, Math.max(y > size.height - 60 ? 48 : 4, X(l.i)), y + (l.side === 1 ? -10 : 10), "#e4e4e7"); });
    boxes.forEach((b) => { const y0 = Y(b.top), y1 = Y(b.bot); if (y0 != null) tag(b.n, Math.max(4, X(b.i) + 2), (y0 + y1) / 2, b.c); });
  };
  const view = { zOrder: () => "top", renderer: () => ({ draw: (t) => t.useMediaCoordinateSpace(({ context, mediaSize }) => { context.save(); draw(context, mediaSize); context.restore(); }) }) };
  return { attached: (p) => { ch = p.chart; se = p.series; }, detached: () => {}, updateAllViews: () => {}, paneViews: () => [view],
    autoscaleInfo: () => ({ priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } }) };
}

const TR_SHOW = { D: 90, H4: 100, H1: 110 }, TR_AHEAD = 41;
/* heure de Toronto affichée sur l'axe en H4 et H1 */
const trTime = (t, tf) => { if (tf === "D") return t / 1000; const d = new Date(t), l = new Date(d.toLocaleString("en-US", { timeZone: "America/Toronto" }) + " UTC"); return Math.round(l.getTime() / 1000); };
function traceMount(m, tf) {
  const box = document.querySelector("#trChart"), x = TR.data[m];
  if (!box || !x) return;
  const key = [m, tf, x.at].join("|");
  if (TR.key === key && TR.el) { if (TR.el !== box) box.replaceWith(TR.el); return; }
  if (TR.chart) { TR.chart.remove(); TR.chart = null; }
  const L = LightweightCharts, off = Math.max(0, x.B[tf].length - 260), B = x.B[tf].slice(off), dec = mkOf(m).pip ? 5 : m === "DXY" ? 3 : 2, step = TF_MS[tf];
  const ch = L.createChart(box, { autoSize: true, layout: { background: { color: "transparent" }, textColor: "#a1a1aa", fontFamily: "Inter, system-ui, sans-serif" }, grid: { vertLines: { color: "rgba(255,255,255,.04)" }, horzLines: { color: "rgba(255,255,255,.04)" } }, rightPriceScale: { borderColor: "#33333a", scaleMargins: { top: 0.08, bottom: 0.08 } }, timeScale: { borderColor: "#33333a", timeVisible: tf !== "D" }, localization: { locale: "fr-CA" }, handleScroll: { vertTouchDrag: false } });
  const se = ch.addSeries(L.CandlestickSeries, { upColor: "#26a69a", downColor: "#ef5350", wickUpColor: "#26a69a", wickDownColor: "#ef5350", borderVisible: false, priceFormat: { type: "price", precision: dec, minMove: 1 / 10 ** dec } });
  const rows = B.map((b) => ({ time: trTime(b.t, tf), open: b.o, high: b.h, low: b.l, close: b.c })).filter((b, i, a) => !i || b.time > a[i - 1].time), end = rows[rows.length - 1].time;
  for (let i = 1; i <= TR_AHEAD; i++) rows.push({ time: end + (i * step) / 1000 });
  se.setData(rows); se.attachPrimitive(traceLayer(x, tf, B.length, off));
  const n = B.length, show = box.clientWidth < 480 ? Math.round(TR_SHOW[tf] * 0.45) : TR_SHOW[tf];
  ch.timeScale().setVisibleLogicalRange({ from: n - show, to: n + TR_AHEAD - 1 });
  TR.key = key; TR.el = box; TR.chart = ch;
}
