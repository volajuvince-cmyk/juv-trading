/* Mon trade en cours : je note mon entrée et mon stop, l'application suit le prix en R et me rappelle mon plan.
   BE à 1R, puis mon objectif et ma limite. Elle ne touche jamais à mes ordres : c'est moi qui agis chez mon courtier.
   « live » ne change que quand j'agis ; les paliers se relisent dans les bougies depuis l'entrée, même après une veille. */
"use strict";

const TC = { open: false, panel: "", bars: [], iv: 0, key: "", px: null, at: 0, last: 0, err: false, busy: false, ev: null, lock: null, pre: {} };
const TC_SEEN = "juvlive.seen"; // alertes déjà données sur CET appareil : chaque appareil prévient de son côté
const tcGet = () => { const l = DB.get("live", null); return l && l.id ? l : null; };
const tcSet = (o) => { DB.set("live", { ...tcGet(), ...o, _t: Date.now() }); tcTick(); tcDraw(); };
const tcClear = () => { DB.set("live", { id: null, _t: Date.now() }); Object.assign(TC, { bars: [], iv: 0, key: "", px: null, at: 0, last: 0, err: false, ev: null, panel: "" }); tcBar(); };
const tcNum = (s) => { let x = String(s == null ? "" : s).replace(/[\s\u00a0\u202f$]/g, ""); if (x.includes(",") && x.includes(".")) x = x.replace(/,/g, ""); x = x.replace(",", "."); return /^-?\d+(\.\d+)?$/.test(x) ? +x : NaN; };
const tcDec = (p) => (p < 10 ? 5 : p < 100 ? 4 : 2);
const tcDir = (l) => (l.sens === "Achat" ? 1 : -1);
const tcAt = (l, r) => l.en + tcDir(l) * r * Math.abs(l.en - l.sl); // prix d'un palier en R
const tcR = (l, p) => ((p - l.en) * tcDir(l)) / Math.abs(l.en - l.sl);
const tcStop = (l) => l.stops[l.stops.length - 1].p;
const tcBe = (l) => tcR(l, tcStop(l)) >= -0.001;
const tcRtxt = (r) => (Math.abs(r) < 0.05 ? "0R" : (r > 0 ? "+" : "−") + Math.abs(r).toFixed(1).replace(".0", "").replace(".", ",") + "R");
const tcHm = (t) => new Date(t).toLocaleTimeString("fr-CA", { timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(/\s*h\s*/, ":");
const tcAuto = (l) => !!mkOf(l.marche).auto;
/* l'or, les indices et le forex ferment le week-end ; les contrats qui les suivent, non */
const tcOpenAt = (m, t) => { if (m === "BTC" || mkOf(m).synth) return true; const d = new Date(t), w = d.getUTCDay(), h = d.getUTCHours(); return !(w === 6 || (w === 5 && h >= 22) || (w === 0 && h < 22)); };

/* ═════════ bougies fines depuis « since » ═════════ */
async function tcFetch(m, iv, since) {
  const [src, ...rest] = mkOf(m).auto.split(":"), sym = rest.join(":");
  if (src === "deriv") return deriv(iv * 60, 5000, sym, Math.floor(since / (iv * 60000)) * iv * 60000);
  if (src === "binance") return binance(iv + "m", Math.min(1000, Math.ceil((Date.now() - since) / (iv * 60000)) + 1), sym);
  if (src === "hl") {
    const r = await fetch("https://api.hyperliquid.xyz/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "candleSnapshot", req: { coin: sym, interval: iv + "m", startTime: since, endTime: Date.now() } }) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return (await r.json()).map((b) => ({ t: b.t, o: +b.o, h: +b.h, l: +b.l, c: +b.c }));
  }
  // Kraken laisse des mèches folles sur le forex : seuls l'ouverture et la clôture de chaque minute sont lues
  const one = async (pair) => {
    const r = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${iv}&since=${Math.floor(since / 1000) - 1}`), j = r.ok ? await r.json() : null;
    if (!j || (j.error && j.error.length)) throw new Error("Kraken ne répond pas");
    return j.result[Object.keys(j.result).find((x) => x !== "last")].map((b) => ({ t: b[0] * 1000, o: +b[1], c: +b[4] }));
  };
  const body = (b) => ({ ...b, h: Math.max(b.o, b.c), l: Math.min(b.o, b.c) });
  if (src === "kraken") return (await one(sym)).map(body);
  const [a, b] = await Promise.all(Object.keys(CALC[sym].w).map(one)), B = new Map(b.map((x) => [x.t, x])); // AUDCAD = AUDUSD × USDCAD
  return a.filter((x) => B.has(x.t)).map((x) => body({ t: x.t, o: x.o * B.get(x.t).o, c: x.c * B.get(x.t).c }));
}
/* écart avec mon courtier : la minute de mon entrée doit contenir mon prix d'entrée */
function tcOffset(l, B, iv) {
  if (l.off != null) return { v: l.off, man: true };
  const n = B.filter((b) => b.t + iv * 60000 > l.t0 - 60000 && b.t <= l.t0 + 60000);
  if (!n.length) return { v: 0 };
  const hi = Math.max(...n.map((b) => b.h)), lo = Math.min(...n.map((b) => b.l)), v = l.en > hi ? l.en - hi : l.en < lo ? l.en - lo : 0;
  return Math.abs(v) > 0.003 * l.en ? { v: 0, far: true } : { v };
}
/* lit les bougies dans l'ordre : quels paliers ont été touchés, et quand. Stop et palier dans la même bougie = stop. */
function tcEval(l, B, iv, seen = {}) {
  const off = tcOffset(l, B, iv), m = { ...seen }, from = l.from || l.t0, d = tcDir(l);
  const last = B[B.length - 1];
  if (off.far) return { m, px: last.c, r: null, hi: null, off, t: last.t }; // prix douteux : aucune alerte
  let hi = -Infinity;
  const mark = (r, t) => { hi = Math.max(hi, r); [...(beOn() ? [["r1", PLAN.tp1]] : []), ["r15", PLAN.tp], ...(maxOn() ? [["r2", PLAN.max]] : [])].forEach(([k, v]) => { if (!m[k] && r >= v - 1e-9) m[k] = t; }); };
  for (const b of B) {
    if (m.sl) break;
    if (b.t < from) continue;
    const st = l.stops.filter((s) => s.t <= b.t).pop() || l.stops[0], worst = (d === 1 ? b.l : b.h) + off.v, best = (d === 1 ? b.h : b.l) + off.v;
    if (!l.mute && (worst - st.p) * d <= 0) { m.sl = b.t; m.slr = tcR(l, st.p); break; }
    mark(tcR(l, best), b.t);
  }
  const z = last, px = z ? z.c + off.v : null, r = px == null ? null : tcR(l, px);
  if (r != null && !m.sl && z.t + iv * 60000 > from) { if (!l.mute && (px - tcStop(l)) * d <= 0) { m.sl = Date.now(); m.slr = tcR(l, tcStop(l)); } else mark(r, Date.now()); }
  return { m, px, r, hi, off, t: z ? z.t : 0 };
}

/* ═════════ suivi ═════════ */
const tcSeen = (id) => { try { const s = JSON.parse(localStorage.getItem(TC_SEEN)); return s && s.id === id ? s.m : {}; } catch (e) { return {}; } };
async function tcTick() {
  const l = tcGet();
  if (!l || l.out || TC.busy) { tcPaint(); return; }
  const key = l.id + "|" + (l.from || 0); if (TC.key !== key) Object.assign(TC, { key, bars: [], iv: 0, ev: null, err: false, last: 0 });
  if (tcAuto(l)) {
    TC.busy = true;
    try {
      const age = (Date.now() - l.t0) / 60000, iv = age <= 700 ? 1 : age <= 3500 ? 5 : 15, w = iv * 60000;
      if (iv !== TC.iv || (TC.bars.length && Date.now() - TC.bars[TC.bars.length - 1].t > 600 * w)) { TC.bars = []; TC.iv = iv; }
      const since = TC.bars.length ? TC.bars[TC.bars.length - 1].t : Math.floor(l.t0 / w) * w - w;
      const N = (await tcFetch(l.marche, iv, since)).filter((b) => tcOpenAt(l.marche, b.t));
      if (TC.key === key) { if (N.length) TC.bars = [...TC.bars.filter((b) => b.t < N[0].t), ...N]; TC.err = false; TC.at = Date.now(); }
    } catch (e) { TC.err = true; }
    TC.busy = false;
    const now = tcGet(); if (!now || now.id !== l.id || TC.key !== key || now.out) { tcPaint(); return; }
    TC.ev = tcEval(now, TC.bars, TC.iv, tcSeen(l.id)); tcAlert(now);
  } else if (TC.last) { TC.ev = tcEval(l, [{ t: Date.now(), o: TC.last, h: TC.last, l: TC.last, c: TC.last }], 1, tcSeen(l.id)); tcAlert(l); }
  tcPaint();
}
const TC_MSG = {
  r1: (l) => [`${l.marche} : 1R atteint`, tcBe(l) ? "Ton stop est déjà à l'entrée. Attends ton objectif." : `Passe ton stop à BE : ${fmtNum(l.en, tcDec(l.en))}.`],
  r15: (l) => [`${l.marche} : objectif ${rT(PLAN.tp)} atteint`, `Prix de ton objectif : ${fmtNum(tcAt(l, PLAN.tp), tcDec(l.en))}. Prends ton gain${maxOn() ? `, ou vise ${rT(PLAN.max)} au maximum` : ""}.`],
  r2: (l) => [`${l.marche} : ${rT(PLAN.max)}, ton maximum`, "Ton plan s'arrête ici : prends ton gain."],
  sl: (l, m) => [`${l.marche} : ${Math.abs(m.slr) < 0.01 ? "retour à ton entrée (BE)" : "ton stop est touché"}`, "Vérifie chez ton courtier, puis note ton trade."],
};
function tcAlert(l) {
  const old = tcSeen(l.id), m = TC.ev.m, neu = ["r1", "r15", "r2", "sl"].filter((k) => m[k] && !old[k]);
  if (!neu.length) return;
  try { localStorage.setItem(TC_SEEN, JSON.stringify({ id: l.id, m })); } catch (e) { /* stockage plein */ }
  const [t, s] = TC_MSG[neu[neu.length - 1]](l, m); // plusieurs paliers d'un coup : seul le dernier compte
  showNotif("Juv Trading · " + t, s, "live", "./#checklist"); toast(`${t}. ${s}`, 9000); tcBeep();
}
let tcAc = null;
function tcBeep() {
  try {
    if (!tcAc) return;
    [0, 0.22].forEach((d, i) => { const o = tcAc.createOscillator(), g = tcAc.createGain(), t = tcAc.currentTime + d; o.frequency.value = i ? 990 : 740; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g).connect(tcAc.destination); o.start(t); o.stop(t + 0.21); });
  } catch (e) { /* son indisponible */ }
}
/* le navigateur n'autorise le son qu'après un geste */
document.addEventListener("pointerdown", (e) => { if (tcGet() || TC.open || saList().length || e.target.closest("[data-sa]")) try { tcAc = tcAc || new (window.AudioContext || window.webkitAudioContext)(); if (tcAc.state === "suspended") tcAc.resume(); } catch (e) { /* sans son */ } });

/* où j'en suis, en une phrase tirée de mon plan */
function tcState(l) {
  const e = TC.ev, m = e ? e.m : {}, be = tcBe(l), p = (v) => fmtNum(v, tcDec(l.en));
  if (l.out) return { k: "wait", t: `Sorti à ${jR(l.out.r)}`, s: "Il te reste à le noter dans ton journal.", go: "sheet" };
  if (m.sl) return { k: "stop", t: Math.abs(m.slr) < 0.01 ? "Retour à ton entrée" : "Ton stop est touché", s: `Vers ${tcHm(m.sl)}. Vérifie chez ton courtier que le trade est bien fermé.`, go: "exit" };
  if (l.mute) return { k: "live", t: "Aligne le prix sur ton courtier", s: "Sans ça, je ne peux pas surveiller ton stop.", go: "align" };
  if (m.r2) return { k: "go", t: `${rT(PLAN.max)} : c'est ton maximum`, s: "Ton plan s'arrête ici. Prends ton gain.", go: "exit" };
  if (m.r15) return { k: "go", t: `Objectif ${rT(PLAN.tp)} atteint`, s: maxOn() ? `Prends ton gain, ou vise ${rT(PLAN.max)} (${p(tcAt(l, PLAN.max))}), jamais plus loin.` : "Ton plan s'arrête ici. Prends ton gain.", go: "exit" };
  if (m.r1 && !be) return { k: "live", t: "Passe ton stop à BE maintenant", s: `1R a été touché vers ${tcHm(m.r1)}. Mets ton stop à ${p(l.en)} chez ton courtier.`, go: "be" };
  if (be) return { k: "go", t: "Ton stop est à l'entrée", s: `Laisse le prix aller à ton objectif : ${p(tcAt(l, PLAN.tp))}.` };
  if (!tcAuto(l) && !TC.last) return { k: "wait", t: "Suis tes niveaux", s: `Ce marché n'a pas de prix en direct ici. Mets une alerte TradingView à ${beOn() ? "1R et à " : ""}${rT(PLAN.tp)}.` };
  if (e && e.off.far) return { k: "live", t: "Vérifie ton prix d'entrée", s: `Je lis ${p(e.px)}, loin de ton entrée. Aligne le prix sur ton courtier, ou efface ce suivi et recommence.`, go: "align" };
  if (!e || e.r == null) return { k: "wait", t: TC.err ? "Prix indisponible" : "Je cherche le prix", s: TC.err ? "La source ne répond pas. Je réessaie toutes les 10 secondes ; surveille ton trade chez ton courtier." : "Quelques secondes." };
  if (e.r < 0) return { k: "wait", t: "Laisse ton stop faire son travail", s: `Ton risque est déjà décidé. Rien à toucher avant 1R (${p(tcAt(l, 1))}).` };
  return { k: "wait", t: "Rien à faire avant 1R", s: `À ${p(tcAt(l, 1))}, tu ${beOn() ? "passeras ton stop à BE" : "prendras ton gain"}.` };
}
const tcMoney = (l, r) => { const lot = l.lot, c = contracts()[l.marche], u = mkOf(l.marche).u; return lot > 0 && c ? fmtUSD(r * Math.abs(l.en - l.sl) * c * lot) + (u ? " " + u : "") : ""; };
const tcStale = (l) => tcAuto(l) && !l.out && TC.ev && TC.ev.t && (TC.err || Date.now() - TC.ev.t > (TC.iv + 9) * 60000);

/* ═════════ bandeau visible sur toutes les pages ═════════ */
function tcBar() {
  let b = document.getElementById("tcBar"); const l = tcGet();
  if (!l) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement("button"); b.id = "tcBar"; b.type = "button"; b.dataset.tc = "open"; document.querySelector("header.top").insertAdjacentElement("afterend", b); }
  b.style.top = document.querySelector("header.top").offsetHeight + "px";
  const s = tcState(l), r = l.out ? l.out.r : TC.ev && TC.ev.r;
  b.className = "tcb n-" + s.k;
  const h = `<span><b>${esc(l.marche)} · ${esc(l.sens)}</b><small>${s.t}</small></span><strong class="${r > 0.05 ? "pos" : r < -0.05 ? "neg" : ""}">${r == null ? "–" : l.out ? jR(r) : tcRtxt(r)}</strong>`;
  if (b.innerHTML !== h) b.innerHTML = h;
}

/* ═════════ écran du trade ═════════ */
function tcTrack(l) {
  const e = TC.ev, r = l.out ? l.out.r : e ? e.r : null, top = Math.max(PLAN.max, 2) + 0.15, x = (v) => ((Math.max(-1.15, Math.min(top, v)) + 1.15) / (top + 1.15)) * 100, st = tcR(l, tcStop(l)), m = e ? e.m : {}, d = tcDec(l.en);
  const tk = [[st, tcBe(l) ? "Stop à BE" : "Stop", "sl"], ...(tcBe(l) ? [] : [[0, "Entrée", ""]]), ...(beOn() ? [[1, "1R", m.r1 ? "ok" : ""]] : []), [PLAN.tp, "Objectif", m.r15 ? "ok" : "tp"], ...(maxOn() ? [[PLAN.max, "Max", m.r2 ? "ok" : ""]] : [])];
  return `<div class="tct" role="img" aria-label="${r == null ? "Prix en attente" : "Tu es à " + tcRtxt(r)}">
    <div class="tct-b">${r == null ? "" : `<u class="${r >= 0 ? "g" : "l"}" style="left:${Math.min(x(0), x(r))}%;width:${Math.abs(x(r) - x(0))}%"></u>`}${tk.map(([v, , c]) => `<i class="${c}" style="left:${x(v)}%"></i>`).join("")}${r == null ? "" : `<b style="left:${x(r)}%"></b>`}</div></div>
    <dl class="tcl">${[["Stop", tcStop(l), tcBe(l) ? "à BE" : tcRtxt(st), "sl"], ["Entrée", l.en, "0R", ""], ...(beOn() ? [["1R, stop à BE", tcAt(l, 1), m.r1 ? "touché" : tcMoney(l, 1) || "+1R", m.r1 ? "ok" : ""]] : []), [`Objectif ${rT(PLAN.tp)}`, tcAt(l, PLAN.tp), m.r15 ? "touché" : tcMoney(l, PLAN.tp) || `+${rT(PLAN.tp)}`, m.r15 ? "ok" : ""], ...(maxOn() ? [[`Maximum ${rT(PLAN.max)}`, tcAt(l, PLAN.max), m.r2 ? "touché" : tcMoney(l, PLAN.max) || `+${rT(PLAN.max)}`, m.r2 ? "ok" : ""]] : [])].map(([a, p, s, c]) => `<div class="${c}"><dt>${a}</dt><dd>${fmtNum(p, d)}</dd><small>${s}</small></div>`).join("")}</dl>`;
}
function tcLiveHtml(l) {
  const s = tcState(l), e = TC.ev, r = l.out ? l.out.r : e ? e.r : null, d = tcDec(l.en), mo = r == null ? "" : tcMoney(l, r);
  const ev = (typeof eventsOn === "function" ? eventsOn(isoToday()) : []).filter((x) => minutesUntil(x) > 0 && minutesUntil(x) <= 30)[0];
  const src = l.out ? "" : !tcAuto(l) ? "Prix entré à la main." : e && e.px != null ? `Prix ${fmtNum(e.px, d)}, lu à ${new Date(TC.at).toLocaleTimeString("en-GB", { timeZone: "America/Toronto" })}${e.off.v ? `, aligné sur ${e.off.man ? "ton courtier" : "ton entrée"} (${e.off.v > 0 ? "+" : "−"}${fmtNum(Math.abs(e.off.v), d)})` : ""}.` : "";
  return `<section class="card an-now n-${s.k} tcn"><div><small>${esc(l.marche)} · ${esc(l.sens)} · compte ${esc(l.compte.toLowerCase())} · entré à ${esc(l.h)}</small><strong>${s.t}</strong><p>${s.s}</p>
      ${s.go === "be" ? `<div class="actions"><button class="btn red" data-tc="be">C'est fait, mon stop est à BE</button></div>` : s.go === "exit" ? `<div class="actions"><button class="btn red" data-tc="exit">Je suis sorti, noter le résultat</button></div>` : s.go === "align" ? `<div class="actions"><button class="btn red" data-tc="align">Aligner le prix</button></div>` : s.go === "sheet" ? `<div class="actions"><button class="btn red" data-tc="sheet">Ouvrir la fiche du journal</button></div>` : ""}</div>
    <div class="tcn-r ${r > 0.05 ? "pos" : r < -0.05 ? "neg" : ""}"><b>${r == null ? "–" : l.out ? jR(r) : tcRtxt(r)}</b><small>${mo}</small></div></section>
  <section class="card">${tcTrack(l)}${src ? `<p class="note">${src}</p>` : ""}
    ${tcStale(l) ? `<p class="je-w">${TC.err ? "La source des prix ne répond plus." : "Le prix ne bouge plus : marché fermé ou source en pause."} Regarde le prix chez ton courtier.</p>` : ""}
    ${ev && !l.out ? `<p class="je-w">Annonce dans ${fmtDur(minutesUntil(ev))} : ${esc(ev.title)}.</p>` : ""}</section>`;
}
function tcPanelHtml(l) {
  const d = tcDec(l.en), r = TC.ev && TC.ev.r, inp = (n, lab, v = "") => `<label class="field"><span>${lab}</span><input type="text" inputmode="decimal" name="${n}" value="${esc(v)}" autocomplete="off"></label>`;
  const m = TC.ev ? TC.ev.m : {}, keep = `<button type="button" class="btn red" data-tc="keep">`;
  if (l.out) return `<div class="actions"><button class="btn ghost" data-tc="reopen">Je me suis trompé, il est encore ouvert</button><button class="btn ghost danger" data-tc="drop">Effacer ce suivi</button></div>`;
  if (TC.panel === "early") return `<section class="card"><h2>Avant de sortir</h2><p>Ton plan a deux sorties : ton stop, ou ton objectif à ${rT(PLAN.tp)}. ${r != null ? `Tu es à <b>${tcRtxt(r)}</b>. ` : ""}Est-ce que ton graphique a changé, ou est-ce la peur de perdre ?</p>
      <div class="actions">${keep}Je garde mon plan</button><button type="button" class="btn ghost" data-tc="exit">Je sors quand même</button></div></section>`;
  if (TC.panel === "exit") return `<section class="card"><h2>Comment es-tu sorti ?</h2><div class="et-q tcq">${[["sl", tcBe(l) ? "À BE" : "Au stop"], ["tp", `À ${rT(PLAN.tp)}`], ...(maxOn() ? [["max", `À ${rT(PLAN.max)}`]] : []), ...(TC.ev && TC.ev.r != null && !m.sl ? [["now", "Au prix actuel"]] : [])].map(([k, t]) => `<button type="button" class="btn" data-tcx="${k}">${t}</button>`).join("")}</div>
      <form data-tcf="out" class="tcf">${inp("p", "Ou mon prix de sortie")}<button class="btn" type="submit">Valider ce prix</button></form>
      <div class="actions">${m.sl ? `<button type="button" class="btn ghost" data-tc="still">Mon trade est encore ouvert</button>` : `<button type="button" class="btn ghost" data-tc="keep">Annuler</button>`}</div></section>`;
  if (TC.panel === "stop") return `<section class="card"><h2>Avant de toucher à ton stop</h2><p>Il est derrière le dernier swing. Ton plan ne le bouge qu'une fois : à BE, quand le prix touche 1R (${fmtNum(tcAt(l, 1), d)}). L'éloigner, c'est perdre plus que ce que tu as décidé au calme.</p>
      <div class="actions">${keep}Je laisse mon stop</button></div>
      <form data-tcf="stop" class="tcf">${inp("p", "Je l'ai déjà déplacé à")}<button class="btn" type="submit">Enregistrer</button></form></section>`;
  if (TC.panel === "align") return `<section class="card"><h2>Aligner le prix</h2><p>${esc(liveNote(l.marche))} Écris le prix affiché en ce moment chez ton courtier, et je corrige l'écart.</p>
      <form data-tcf="align" class="tcf">${inp("p", "Prix chez mon courtier maintenant")}<button class="btn red" type="submit">Aligner</button></form><div class="actions"><button type="button" class="btn ghost" data-tc="keep">Annuler</button></div></section>`;
  return `${tcAuto(l) ? "" : `<section class="card"><form data-tcf="px" class="tcf">${inp("p", "Prix du moment", TC.last || "")}<button class="btn" type="submit">Voir où j'en suis</button></form></section>`}
    <div class="actions"><button class="btn" data-tc="leave">Je sors du trade</button>${!tcBe(l) ? `<button class="btn ghost" data-tc="stop">Je veux bouger mon stop</button>` : ""}${tcAuto(l) ? `<button class="btn ghost" data-tc="align">Aligner sur mon courtier</button>` : ""}<button class="btn ghost danger" data-tc="drop">Effacer ce suivi</button></div>
    <p class="note">${notifPerm() === "granted" ? "Alertes activées sur cet appareil." : "Les notifications ne sont pas autorisées ici : tu verras les alertes seulement dans l'application."} Garde l'application ouverte : téléphone verrouillé ou application fermée, elle ne peut pas te prévenir. Mets toujours ton stop et ton objectif chez ton courtier.</p>`;
}
function tcFormHtml() {
  const v = { compte: accView() === "Tous" ? "" : accView(), marche: MARKETS.includes(CL.marche) ? CL.marche : MARKETS[0], sens: "", en: "", sl: "", lot: RK.lot || lotT(), ...TC.pre };
  if (!v.sens) v.sens = jFromPrep(v.marche, isoToday()).sens || "";
  const rad = (n, opts, cur) => `<div class="seg wrap">${opts.map((o) => `<label class="seg-opt"><input type="radio" name="${n}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>`, t = torontoNow();
  const inp = (n, lab, val, ph = "") => `<label class="field"><span>${lab}</span><input type="text" inputmode="decimal" name="${n}" value="${esc(val)}" placeholder="${ph}" autocomplete="off"></label>`;
  return `<form class="card fields" data-tcf="start" novalidate>
    ${nChecked() < TOTAL || CL.blocked ? `<p class="je-w">Ta checklist est à ${nChecked()} sur ${TOTAL}${CL.blocked ? ", avec une case bloquée" : ""}.</p>` : ""}
    <div class="field"><span>Compte</span>${rad("compte", COMPTES, v.compte)}</div>
    <div class="field"><span>Marché</span>${rad("marche", MARKETS, v.marche)}</div>
    <div class="field"><span>Sens</span>${rad("sens", ["Achat", "Vente"], v.sens)}</div>
    <div class="row2">${inp("en", "Mon prix d'entrée", v.en, "prix")}${inp("sl", "Mon stop", v.sl, "prix")}</div>
    <div class="row2">${inp("lot", "Lot", v.lot)}<label class="field"><span>Heure d'entrée</span><input type="time" name="h" value="${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}"></label></div>
    <p class="note" id="tcPrev" aria-live="polite"></p>
    <div class="actions"><button class="btn red" type="submit">Suivre mon trade</button></div></form>`;
}
function tcDraw() {
  let ov = document.getElementById("tcOv");
  if (!TC.open) { if (ov) ov.remove(); if (!SES.open) document.body.classList.remove("ses-on"); tcLock(false); tcBar(); return; }
  if (!ov) { ov = document.createElement("div"); ov.id = "tcOv"; ov.className = "ses-ov tco"; document.body.appendChild(ov); document.body.classList.add("ses-on"); }
  const l = tcGet(), y = ov.scrollTop;
  ov.innerHTML = `<div class="ses-in" role="dialog" aria-modal="true" aria-label="Mon trade en cours"><div class="ses-head"><div><div class="kicker">${l ? "En cours" : "Je viens d'entrer"}</div><h1>Mon trade en cours</h1></div><button class="icon-btn ses-x" data-tc="close" aria-label="Fermer">✕</button></div>
    ${l ? `<div id="tcLive">${tcLiveHtml(l)}</div><div id="tcPanel">${tcPanelHtml(l)}</div>` : tcFormHtml()}</div>`;
  ov.scrollTop = y;
  const f = ov.querySelector('[data-tcf="start"]');
  if (f) { const pv = () => tcPreview(f); f.addEventListener("input", pv); f.addEventListener("change", pv); pv(); }
  if (l) tcLock(true);
  tcBar();
}
/* rafraîchit les chiffres sans toucher à ce que j'écris */
function tcPaint() {
  tcBar(); const l = tcGet(), b = document.getElementById("tcLive");
  if (!TC.open) return;
  if (!l || !b) { if (!!l !== !!b) tcDraw(); return; }
  const a = document.activeElement, k = b.contains(a) && a.dataset.tc; b.innerHTML = tcLiveHtml(l); // le bouton choisi au clavier le reste
  if (k) { const n = b.querySelector(`[data-tc="${k}"]`); n && n.focus({ preventScroll: true }); }
}
const tcRead = (f) => { const g = (k) => (new FormData(f).get(k) || "").trim(); return { compte: g("compte"), marche: g("marche"), sens: g("sens"), en: tcNum(g("en")), sl: tcNum(g("sl")), lot: tcNum(g("lot")), h: g("h") }; };
const tcBad = (v) => (!v.sens ? "Choisis achat ou vente." : !(v.en > 0) ? "Écris ton prix d'entrée." : !(v.sl > 0) ? "Écris ton stop." : (v.en - v.sl) * tcDir(v) <= 0 ? `Pour ${v.sens === "Achat" ? "un achat, le stop doit être sous" : "une vente, le stop doit être au-dessus de"} l'entrée.` : "");
function tcPreview(f) {
  const v = tcRead(f), p = f.querySelector("#tcPrev"), n = (r) => `<b>${fmtNum(tcAt(v, r), tcDec(v.en))}</b>`;
  p.innerHTML = tcBad(v) ? "" : `${beOn() ? `Stop à BE quand le prix touche ${n(1)}. ` : ""}Objectif ${rT(PLAN.tp)} à ${n(PLAN.tp)}${maxOn() ? `, maximum ${rT(PLAN.max)} à ${n(PLAN.max)}` : ""}.${tcMoney(v, -1) ? ` Tu risques <b>${tcMoney(v, 1)}</b>.` : ""}${!PLAN.risk && v.lot > PLAN.lot && !mkOf(v.marche).synth ? ` Ton plan dit lot ${lotT()} pour le moment.` : ""}`;
}
async function tcLock(on) { // sur téléphone : l'écran ne s'éteint pas tant que cette page est ouverte
  try { if (on && !TC.lock && "wakeLock" in navigator && !document.hidden) { TC.lock = await navigator.wakeLock.request("screen"); TC.lock.addEventListener("release", () => { TC.lock = null; }); if (!TC.open) TC.lock.release(); } else if (!on && TC.lock) TC.lock.release(); } catch (e) { TC.lock = null; }
}

/* le bouton de la Checklist change de texte quand un trade est suivi */
const tcBehind = () => { if (current() === "analyse") anPaint(); else if (current() === "checklist") { const y = window.scrollY; render(); window.scrollTo(0, y); } };
/* ═════════ actions ═════════ */
async function tcStart(f) {
  const v = tcRead(f), bad = !v.compte ? "Choisis le compte : réel ou démo." : !v.marche ? "Choisis le marché." : tcBad(v) || (isNaN(v.lot) || v.lot <= 0 ? "Écris ton lot, par exemple 0,01." : !/^\d\d:\d\d$/.test(v.h) ? "Écris ton heure d'entrée." : "");
  if (bad) { toast(bad); return; }
  const btn = f.querySelector("[type=submit]"); if (btn.disabled) return; btn.disabled = true;
  try {
    if (notifPerm() === "default") { try { await Notification.requestPermission(); } catch (e) { /* refusé */ } }
    let date = isoToday(), t0 = +torontoUTC(date, v.h);
    if (t0 > Date.now() + 60000) { date = addDays(date, -1); t0 = +torontoUTC(date, v.h); } // une heure « à venir » : c'était hier
    if (Date.now() - t0 < 60000) t0 = Date.now();
    if (mkOf(v.marche).auto) { // une faute de frappe dans le prix fausserait tout le suivi
      const b = await Promise.race([tcFetch(v.marche, 1, Date.now() - 300000).catch(() => []), new Promise((ok) => setTimeout(() => ok([]), 5000))]), px = b.length && b[b.length - 1].c;
      if (px && Math.abs(v.en - px) > 0.02 * px && !confirm(`Le prix actuel est autour de ${fmtNum(px, tcDec(px))}, et tu as écrit ${fmtNum(v.en, tcDec(v.en))}. Ton prix d'entrée est-il bon ?`)) return;
    }
    const forced = forcedFor(v.compte);
    if (forced && !confirm(`${forced.join(", ")} : ce trade est hors de ton plan.\n\nS'il est déjà ouvert, suis-le honnêtement : il sera noté hors plan. Continuer ?`)) return;
    if (tcGet()) { toast("Un trade est déjà suivi."); tcDraw(); return; }
    if (prOpen(v.marche).length && !confirm(`Tu as déjà dit que tu as pris une position sur ${v.marche} : elle ira toute seule dans ton journal. Suivre un deuxième trade à part ?`)) return;
    const p = jFromPrep(v.marche, date), id = uid();
    Object.assign(TC, { panel: "", pre: {}, last: 0, ev: null, key: "" });
    DB.set("live", { id, ...v, tp: PLAN.tp, max: PLAN.max, date, t0, stops: [{ t: t0, p: v.sl }], forced, manque: [], zoneTf: p.zoneTf || "", conf: CONFS.includes(CL.modele) ? CL.modele : p.conf || "", _t: Date.now() });
    tcDraw(); document.getElementById("tcOv").scrollTop = 0; tcBehind(); if (SES.open) renderSession(); tcTick();
  } finally { btn.disabled = false; }
}
function tcOut(px, k) {
  const l = tcGet(), m = TC.ev ? TC.ev.m : {}, r = Math.round(tcR(l, px) * 100) / 100, when = (k === "sl" && m.sl) || (k === "tp" && m.r15) || (k === "max" && m.r2) || Date.now(), q = [...l.manque];
  if (!Number.isFinite(r) || Math.abs(r) > 20) { toast("Ce prix de sortie est trop loin de ton entrée. Vérifie-le."); return; }
  const atStop = Math.abs(px - tcStop(l)) <= 0.05 * Math.abs(l.en - l.sl);
  if (m.r1 && !tcBe(l) && r < 0) q.push("Pas passé à BE à 1R");
  if (!atStop && r > -0.95 && r < rrOf(l).tp - 0.1) q.push("Sortie avant l'objectif");
  TC.panel = ""; tcSet({ out: { px, r, h: tcHm(when) }, manque: q }); tcSheet();
}
/* la fiche du Journal, déjà remplie avec ce que l'application sait */
function tcSheet() {
  const l = tcGet(), miss = Array.from(new Set([...(l.forced || []), ...l.manque])), risk = Math.abs(l.en - l.sl) * (contracts()[l.marche] || 0) * l.lot;
  if (J.view === "edit" && J.live !== l.id && (J.draft || Object.keys(J.pending).length) && !confirm("Une autre fiche du journal n'est pas enregistrée. La remplacer par ce trade ?")) return;
  if (!(J.view === "edit" && J.live === l.id && J.draft)) {
    Object.assign(J, { view: "edit", editId: null, pending: {}, forced: l.forced || null, back: "list", live: l.id });
    J.draft = { k: "new", v: { strat: "3.0", compte: l.compte, marche: l.marche, sens: l.sens, date: l.date, hEntree: l.h, hSortie: l.out.h, zoneTf: l.zoneTf, conf: l.conf, ltf: "", fib: true, setup: "Standard", r: l.out.r, usd: risk && !mkOf(l.marche).u ? Math.round(l.out.r * risk * 100) / 100 : null, respect: !miss.length, manque: miss, note: "", emoAvant: "", emoApres: "", favori: false, modele: "" } };
  }
  TC.open = false; if (SES.open) { SES.open = false; renderSession(); } tcDraw();
  if (location.hash !== "#journal") location.hash = "#journal"; else render();
  window.scrollTo(0, 0);
}
function tcOpen(pre) { TC.open = true; TC.panel = ""; TC.pre = pre || {}; tcDraw(); document.getElementById("tcOv").scrollTop = 0; tcTick(); const x = document.querySelector("#tcOv .ses-x"); x && x.focus({ preventScroll: true }); }
const tcPanel = (p) => { TC.panel = p; tcDraw(); const c = document.getElementById("tcPanel"); c && p && c.scrollIntoView({ block: "nearest" }); };
const TC_DO = {
  open: () => tcOpen(), risk: () => tcOpen(tcGet() ? {} : { marche: RK.m, sens: RK.sens, en: RK.en, sl: RK.sl, lot: rkLotNow() }),
  close: () => { TC.open = false; tcDraw(); }, keep: () => tcPanel(""), stop: () => tcPanel("stop"), align: () => tcPanel("align"), exit: () => tcPanel("exit"), sheet: tcSheet,
  leave: () => { const e = TC.ev; tcPanel(e && (e.m.sl || e.m.r15) ? "exit" : "early"); },
  be: () => { const l = tcGet(); TC.panel = ""; tcSet({ stops: [...l.stops, { t: Date.now(), p: l.en }] }); toast("Noté : stop à l'entrée."); },
  // fausse alerte de stop (écart avec le courtier) : on repart de maintenant, en gardant les paliers déjà touchés
  still: () => { const l = tcGet(), m = { ...tcSeen(l.id) }; delete m.sl; delete m.slr; try { localStorage.setItem(TC_SEEN, JSON.stringify({ id: l.id, m })); } catch (e) { /* stockage plein */ } TC.panel = "align"; TC.ev = null; tcSet({ from: Date.now(), mute: true }); },
  reopen: () => { const l = tcGet(); if (J.live === l.id) { J.live = null; if (J.view === "edit") { J.view = "list"; J.draft = null; J.pending = {}; if (current() === "journal") render(); } } tcSet({ out: null, manque: l.manque.filter((x) => x === "Stop déplacé") }); },
  drop: () => { if (!confirm("Effacer ce suivi ? Rien ne sera noté dans ton journal, et ton trade chez ton courtier ne change pas.")) return; tcClear(); TC.open = false; tcDraw(); tcBehind(); if (SES.open) renderSession(); },
};
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-tc], [data-tcx]"); if (!b) return;
  if (b.dataset.tcx) { const l = tcGet(), k = b.dataset.tcx; tcOut(k === "sl" ? tcStop(l) : k === "tp" ? tcAt(l, rrOf(l).tp) : k === "max" ? tcAt(l, rrOf(l).max) : TC.ev.px, k); return; }
  if (TC_DO[b.dataset.tc]) TC_DO[b.dataset.tc]();
});
document.addEventListener("submit", (e) => {
  const f = e.target.closest("[data-tcf]"); if (!f) return;
  e.preventDefault(); const k = f.dataset.tcf;
  if (k === "start") { tcStart(f); return; }
  const l = tcGet(), p = tcNum(f.p.value); if (!l) return;
  if (!(p > 0)) { toast("Écris un prix."); return; }
  if (k === "out") tcOut(p, "");
  else if (Math.abs(p - l.en) > 0.1 * l.en) toast("Ce prix est trop loin de ton entrée. Vérifie-le.");
  else if (k === "px") { TC.last = p; tcTick(); }
  else if (k === "align") { if (!TC.ev || TC.ev.px == null) { toast("Je n'ai pas encore le prix. Réessaie dans quelques secondes."); return; } TC.panel = ""; tcSet({ off: p - (TC.ev.px - TC.ev.off.v), ...(l.mute ? { mute: false, from: Date.now() } : {}) }); toast("Prix aligné sur ton courtier."); }
  else if (k === "stop") {
    const px = TC.ev && TC.ev.px;
    if (px != null && (px - p) * tcDir(l) <= 0) { toast(`Pour ${l.sens === "Achat" ? "un achat, le stop doit être sous" : "une vente, le stop doit être au-dessus du"} prix actuel.`); return; }
    TC.panel = ""; const okBe = Math.abs(p - l.en) < 1e-9 && TC.ev && TC.ev.m.r1; // à BE après 1R : c'est le plan
    tcSet({ stops: [...l.stops, { t: Date.now(), p }], manque: okBe || l.manque.includes("Stop déplacé") ? l.manque : [...l.manque, "Stop déplacé"] });
  }
});
window.addEventListener("keydown", (e) => { if (e.key === "Escape" && TC.open) { e.stopImmediatePropagation(); TC_DO.close(); } }, true);
/* le bouton d'entrée, sur la Checklist et en mode session */
const tcBtn = () => `<button type="button" class="btn ${tcGet() ? "" : "ghost"}" data-tc="open">${tcGet() ? "Voir mon trade en cours" : "Je suis entré, suivre mon trade"}</button>`;
document.addEventListener("juv:ready", () => {
  tcBar(); tcTick(); setInterval(tcTick, 10000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { tcTick(); if (TC.open && tcGet()) tcLock(true); } });
  window.addEventListener("resize", tcBar);
});
