/* « J'ai pris la position » : je le dis une fois dans l'Analyse, l'application suit les prix avec mon plan (BE à 1R, sortie à l'objectif)
   et note le trade toute seule dans le Journal à la clôture, même si elle était fermée entre-temps. Démo ou réel se choisit après.
   Une position = une seule fiche, sur tous mes appareils : son numéro vient du marché et de l'heure de confirmation. */
"use strict";

const PR = { bars: {}, ev: {}, err: {}, busy: false, panel: null };
const PR_SEEN = "juvpr.seen"; // alertes 1R déjà données sur cet appareil
const prAll = () => DB.get("prises", {});
const prId = (m, t) => "p" + m.replace(/\W/g, "") + "-" + t.toString(36);
const prOpen = (m) => Object.values(prAll()).filter((p) => p.st === "open" && (!m || p.m === m)).sort((a, b) => a.t0 - b.t0);
const prDay = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
/* les réponses de plus de 60 jours ne servent plus, sauf une position encore ouverte */
const prPut = (p) => { const o = {}, old = Date.now() - 60 * 86400000; Object.values(prAll()).forEach((x) => { if (x.st === "open" || x.t > old) o[x.id] = x; }); o[p.id] = { ...p, _t: Date.now() }; DB.set("prises", o); };
const prR = (p) => Math.abs(p.en - p.sl), prAt = (p, r) => p.en + p.d * r * prR(p);

/* la position lue en ce moment : celle à l'écran, sinon la dernière confirmée dans cette zone */
function prPos(r) {
  if (!r || !r.live || !r.dir || mkOf(r.m).ref || !mkOf(r.m).auto) return null;
  const P = posOf(r), w = r.past;
  if (P) return { d: P.d, en: P.en, sl: P.sl, t: P.t, st: P.st, tf: r.x.tf, conf: r.x.conf, cont: !!r.cont };
  return w && w.en != null && (w.en - w.sl) * r.dir > 0 ? { d: r.dir, en: w.en, sl: w.sl, t: w.t, st: w.res, tf: w.tf, conf: w.conf, cont: !!w.cont } : null;
}
/* ma réponse pour cette position. Une position déjà prise dans le même sens, à moins de 3 h : c'est la même, lue sur une autre unité */
function prAnswer(m, P) {
  const A = prAll(), p = A[prId(m, P.t)];
  if (p && p.st !== "undo") return p;
  return Object.values(A).find((x) => x.m === m && x.d === P.d && !!x.cont === !!P.cont && (x.st === "open" || x.st === "done") && Math.abs(x.t - P.t) < 3 * 3600000) || null;
}
function prAnswerSet(m, yes) {
  const r = AN.res[m], P = prPos(r); if (!P || prAnswer(m, P)) return;
  const lot = PLAN.risk && rkAuto(m, P.en, P.sl) || tcNum(RK.lot || lotT()), p = { id: prId(m, P.t), m, d: P.d, en: P.en, sl: P.sl, t: P.t, t0: P.t, lot: lot > 0 ? lot : PLAN.lot, dec: r.dec, tp: PLAN.tp, zoneTf: r.zTf || "", ob: !!(r.zone && r.zone.ob), conf: CONFS.includes(P.conf) ? P.conf : "", ltf: P.tf || "", against: !!r.against, cont: !!P.cont, st: yes ? "open" : "no" };
  prPut(p); PR.panel = null; anPaint();
  if (!yes) { toast("Noté : pas prise. Rien ne va dans ton journal."); return; }
  if (!["sl", "be", "tp2"].includes(P.st)) toast("C'est noté. À la clôture, ce trade ira tout seul dans ton journal.", 5000);
  prTick();
}

/* ═════════ suivi ═════════ */
/* lit les bougies dans l'ordre. Stop et objectif dans la même bougie = stop. BE à partir de la bougie qui suit 1R. */
function prEval(p, B, iv) {
  const o = p.edit ? tcOffset({ en: p.en, t0: p.t0 }, B, iv) : { v: 0 }, off = o.v, R = prR(p), q = (x) => ((x + off - p.en) * p.d) / R, ms = iv * 60000;
  let r1 = 0;
  for (const b of B) {
    if (b.t < p.t0 - (p.edit ? ms - 1 : 0)) continue; // mon entrée corrigée peut tomber au milieu d'une bougie
    const st = r1 ? 0 : -1, worst = q(p.d === 1 ? b.l : b.h), best = q(p.d === 1 ? b.h : b.l), op = q(b.o), when = Math.min(b.t + ms, Date.now());
    if (worst <= st + 1e-9) { const g = b.t >= p.t0 && op < st - 0.1 ? op : st; return { k: r1 ? "be" : "sl", r: g, at: when, r1, gap: g !== st, off }; } // le marché a ouvert plus loin que le stop
    if (best >= PLAN.tp - 1e-9) return { k: "tp", r: PLAN.tp, at: when, r1: r1 || when, off };
    if (!r1 && best >= PLAN.tp1 - 1e-9) r1 = when;
  }
  const z = B[B.length - 1];
  return { k: "", r: z ? q(z.c) : null, px: z ? z.c + off : null, at: z ? z.t : 0, r1, off };
}
/* il me faut les bougies depuis l'entrée. Un trou au début, marché ouvert (plus long que la pause de 17 h) : je ne conclus rien */
const prFull = (p, B, iv) => { const f = B[0]; if (!f) return false; for (let t = Math.ceil(p.t0 / (iv * 60000)) * iv * 60000 + 75 * 60000; t < f.t; t += 1800000) if (tcOpenAt(p.m, t)) return false; return true; };
async function prTick() {
  if (PR.busy) { PR.again = true; return; }
  PR.busy = true;
  try {
    for (const p of prOpen()) {
      const key = [p.id, p.t0, p.en, p.sl].join("|"), age = (Date.now() - p.t0) / 60000, src = mkOf(p.m).auto.split(":")[0], max = src === "binance" ? 900 : 1900; // Deriv ne donne que 2 000 bougies à la fois
      let c = PR.bars[p.id];
      if (!c || c.key !== key) { const iv = [1, 5, 15].find((k) => age <= max * k) || (src === "deriv" ? 60 : 15); c = PR.bars[p.id] = { key, iv, B: [] }; }
      const w = c.iv * 60000, last = c.B[c.B.length - 1];
      if (last && Date.now() - last.t > max * w) c.B = [];
      try {
        const N = (await tcFetch(p.m, c.iv, c.B.length ? c.B[c.B.length - 1].t : Math.floor(p.t0 / w) * w)).filter((b) => tcOpenAt(p.m, b.t));
        if (N.length) c.B = [...c.B.filter((b) => b.t < N[0].t), ...N];
        PR.err[p.id] = c.B.length && !prFull(p, c.B, c.iv) ? "gap" : "";
      } catch (e) { PR.err[p.id] = "net"; continue; }
      const q = prAll()[p.id]; if (!q || q.st !== "open" || [q.id, q.t0, q.en, q.sl].join("|") !== key || !c.B.length || PR.err[p.id]) continue; // changée pendant la lecture
      const e = (PR.ev[p.id] = prEval(q, c.B, c.iv));
      if (e.k) prClose(q, e); else if (e.r1) prAlert1(q, e);
    }
  } finally { PR.busy = false; }
  if (PR.hold && !rgHold()) { rgApply(); prShow(); } // la dernière position d'avant est sortie : mes règles reprennent
  PR.hold = rgHold();
  prPaint();
  if (PR.again) { PR.again = false; prTick(); }
}
function prAlert1(p, e) {
  let s = []; try { s = JSON.parse(localStorage.getItem(PR_SEEN)) || []; } catch (x) { /* illisible */ }
  if (s.includes(p.id)) return;
  try { localStorage.setItem(PR_SEEN, JSON.stringify([...s, p.id].slice(-50))); } catch (x) { /* stockage plein */ }
  if (Date.now() - e.r1 > 15 * 60000) return; // trop vieux pour prévenir
  const t = `${p.m} : 1R atteint`, m = `Passe ton stop à BE : ${fmtNum(p.en, p.dec)}.`;
  showNotif("Juv Trading · " + t, m, "prise-" + p.id, "./#analyse"); toast(`${t}. ${m}`, 9000); tcBeep();
}

/* ═════════ la clôture : la fiche du journal ═════════ */
/* hors plan : seulement ce que l'application peut vérifier */
function prMiss(p, date, h) {
  const q = [], T = getTrades().filter((t) => t.date === date && t.id !== p.id && (t.hEntree || "") < h), others = prOpen().filter((x) => x.id !== p.id && prDay(x.t0) === date && x.t0 < p.t0).length;
  if (p.against) q.push("Contre le biais journalier");
  if (tradeSes({ hEntree: h }) === "Hors session" && !mkOf(p.m).synth) q.push("Hors session");
  // sans compte choisi, la limite du jour n'est dépassée à coup sûr que si elle l'est dans les deux comptes
  const full = (acc) => { const x = T.filter((t) => t.compte === acc || !COMPTES.includes(t.compte)); return x.length + others >= PLAN.trades || x.filter((t) => t.r < 0 && (t.hSortie || "") <= h).length >= PLAN.losses; };
  if (COMPTES.every(full)) q.push("Au-delà du maximum du jour");
  if (typeof dayQuality === "function" && dayQuality(date, p.m).k === "bad") q.push("Jour à éviter");
  return q;
}
function prClose(p, e) {
  const date = prDay(p.t0), h = tcHm(p.t0), miss = [...prMiss(p, date, h), ...(e.miss || [])], r = Math.round(e.r * 100) / 100 || 0, risk = prR(p) * (contracts()[p.m] || 0) * p.lot;
  const T = getTrades(), gone = DB.get("tradesDel", []).includes(p.id);
  if (!gone && !T.some((t) => t.id === p.id)) {
    // _t reste plus ancien que tout ce que je peux corriger moi-même, et identique sur mes appareils : ma correction gagne toujours
    const rec = { id: p.id, createdAt: new Date(e.at).toISOString(), auto: true, strat: "3.0", compte: "", marche: p.m, sens: p.d === 1 ? "Achat" : "Vente", date, hEntree: h, hSortie: tcHm(e.at), zoneTf: p.zoneTf, ...(p.ob ? { ob: true } : {}), conf: p.conf, ltf: p.ltf, fib: true, setup: "Standard", r, usd: risk && !mkOf(p.m).u ? Math.round(r * risk * 100) / 100 : null, respect: !miss.length, manque: miss, note: "", emoAvant: "", emoApres: "", favori: false, modele: "", en: p.en, sl: p.sl, lot: p.lot, cont: !!p.cont, fin: e.k, gap: !!e.gap, _t: e.k === "man" ? Date.now() : p.t0 + Math.round((e.at - p.t0) / 60000) };
    if (!setTrades([...T, rec])) return; // stockage plein : je réessaie au prochain passage
  }
  prPut({ ...p, st: "done", fin: e.k, r }); delete PR.bars[p.id]; delete PR.ev[p.id]; if (PR.panel && PR.panel.id === p.id) PR.panel = null;
  if (gone) return;
  const t = `${p.m} : ${{ tp: "objectif touché", sl: "stop touché", be: "sorti à BE" }[e.k] || "trade fermé"}, ${jR(r)}`, s = "C'est noté dans ton journal. Choisis démo ou réel quand tu veux.";
  if (Date.now() - e.at < 3600000) showNotif("Juv Trading · " + t, s, "prise-" + p.id, "./#journal");
  toast(`${t}. ${s}`, 8000); prShow();
}
/* une fiche vient d'arriver : la page se met à jour, sauf si je suis en train d'écrire */
function prShow() {
  const a = document.activeElement;
  if ((a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) || J.view === "edit" && current() === "journal" || SES.open || TC.open || etBusy()) return;
  if (current() === "analyse") anPaint(); else if (["journal", "stats"].includes(current())) { const y = window.scrollY; render(); window.scrollTo(0, y); }
}

/* ═════════ affichage dans l'Analyse ═════════ */
const PR_END = { tp: "objectif touché", tp2: "objectif touché", sl: "stop touché", be: "sorti à BE", man: "sorti avant" };
const prBtn = (k, id, t, c = "ghost") => `<button type="button" class="btn ${c}" data-pr="${k}" data-id="${esc(id)}">${t}</button>`;
function prOpenHtml(p) {
  const e = PR.ev[p.id], f = (v) => fmtNum(v, p.dec), er = PR.err[p.id], k = PR.panel && PR.panel.id === p.id ? PR.panel.k : "", r = e && e.r;
  const inp = (n, l, v, x = 'type="text" inputmode="decimal"') => `<label class="field"><span>${l}</span><input ${x} name="${n}" value="${esc(v)}" autocomplete="off"></label>`;
  const st = er === "gap" ? ["Je n'ai pas toutes les bougies", "Il en manque depuis ton entrée, alors je ne conclus rien. Dis-moi comment tu es sorti."]
    : er === "net" && !e ? ["Prix indisponible", "Je réessaie toutes les 20 secondes."]
      : e && e.r1 ? ["1R est fait, ton stop va à BE", `Mets-le à ${f(p.en)} chez ton courtier. Objectif ${rT(PLAN.tp)} à ${f(prAt(p, PLAN.tp))}.`]
        : ["Position prise, je la suis", `Stop ${f(p.sl)}, ${beOn() ? `BE quand le prix touche ${f(prAt(p, 1))}, ` : ""}objectif ${f(prAt(p, PLAN.tp))}.`];
  const pan = k === "out" ? `<form class="tcf pr-f" data-prf="out" data-id="${esc(p.id)}">${inp("p", "Mon prix de sortie", e && e.px != null ? e.px.toFixed(p.dec) : "")}<button class="btn red" type="submit">Noter dans mon journal</button>${prBtn("shut", p.id, "Annuler")}</form>`
    : k === "fix" ? `<form class="tcf pr-f" data-prf="fix" data-id="${esc(p.id)}">${inp("en", "Mon entrée", p.en.toFixed(p.dec))}${inp("sl", "Mon stop", p.sl.toFixed(p.dec))}${inp("lot", "Lot", String(p.lot).replace(".", ","))}${inp("h", "Heure d'entrée", tcHm(p.t0), 'type="time"')}<button class="btn red" type="submit">Enregistrer</button>${prBtn("shut", p.id, "Annuler")}</form>`
      : `<div class="actions">${prBtn("fix", p.id, "Corriger mon entrée")}${prBtn("out", p.id, "Je suis sorti avant")}${prBtn("undo", p.id, "Finalement, pas prise")}</div>`;
  return `<section class="card pr on" data-pid="${esc(p.id)}"><div class="sv-h"><div><small>${esc(p.m)} · ${p.d === 1 ? "achat" : "vente"} à ${f(p.en)} · ${tcHm(p.t0)} · lot ${String(p.lot).replace(".", ",")}</small><strong>${st[0]}</strong><p>${st[1]}</p></div>
    <div class="sv-r ${r > 0.05 ? "pos" : r < -0.05 ? "neg" : ""}"><b>${r == null ? "–" : tcRtxt(r)}</b></div></div>
    ${pan}<p class="note">À la clôture, ce trade va tout seul dans ton journal et tes stats. Si l'application est fermée, je le note à la prochaine ouverture.</p></section>`;
}
function prHtml(r) {
  const m = r.m, O = prOpen(m), P = svLive(r) ? null : prPos(r), a = P && prAnswer(m, P), end = P && ["sl", "be", "tp2"].includes(P.st), id = P && prId(m, P.t);
  let h = O.map(prOpenHtml).join("");
  if (P && !a && (!end || Date.now() - P.t < 2 * 86400000)) h += `<section class="card pr"><div class="pr-q"><div><small>${esc(m)} · ${P.cont ? "continuation · " : ""}${P.d === 1 ? "achat" : "vente"} à ${fmtNum(P.en, r.dec)} · confirmé ${anHr(P.t)}</small><strong>${end ? "Tu avais pris cette position ?" : "Tu as pris cette position ?"}</strong>
    <p>${end ? `Elle est terminée : ${PR_END[P.st]}. Si tu l'avais prise, je la note tout de suite dans ton journal.` : "Si oui, je la suis et je la note dans ton journal à la clôture."}</p></div>
    <div class="actions">${prBtn("yes", m, "J'ai pris la position", "red")}${prBtn("no", m, "Je ne l'ai pas prise")}</div></div></section>`;
  else if (a && a.st === "no") h += `<section class="card pr sm"><p>Position notée <b>pas prise</b>. Rien ne va dans ton journal.</p>${prBtn("undo", a.id, "Je me suis trompé")}</section>`;
  else if (a && a.st === "done" && getTrades().some((t) => t.id === a.id)) h += `<section class="card pr sm"><p>Position notée dans ton journal : <b>${PR_END[a.fin] || "fermée"}, ${jR(a.r)}</b>.</p>${prBtn("see", a.id, "Voir la fiche")}</section>`;
  return h ? `<div id="prBox">${h}</div>` : "";
}
/* seuls les chiffres bougent ; rien n'est redessiné pendant que je remplis un champ */
function prPaint() {
  if (current() === "analyse") { if (PR.panel) return; const b = document.getElementById("prBox"), r = AN.res[anHere()]; if (b && r) { const h = prHtml(r); if (h && b.outerHTML !== h && !b.contains(document.activeElement)) b.outerHTML = h; svTick(r); } }
  else if (current() === "journal") { const b = document.getElementById("prJ"); if (b) b.outerHTML = prJournal() || "<i id='prJ' hidden></i>"; }
}
/* en haut du Journal : ce qui arrive bientôt */
function prJournal() {
  const O = prOpen(); if (!O.length) return "";
  return `<section class="card pr-j" id="prJ"><h2>En cours</h2><p class="note">${O.length > 1 ? "Ces trades s'enregistrent tout seuls à leur clôture." : "Ce trade s'enregistre tout seul à sa clôture."}</p>${O.map((p) => { const e = PR.ev[p.id], r = e && e.r; return `<button type="button" data-pr="go" data-id="${esc(p.m)}"><b>${esc(p.m)} · ${p.d === 1 ? "Achat" : "Vente"}</b><small>${tcHm(p.t0)}</small><strong class="${r > 0.05 ? "pos" : r < -0.05 ? "neg" : ""}">${r == null ? "–" : tcRtxt(r)}</strong></button>`; }).join("")}</section>`;
}
/* sur la fiche d'un trade noté tout seul */
function prNote(t) {
  const n = !COMPTES.includes(t.compte) ? `<div class="pr-a"><b>C'était en démo ou en réel ?</b>${accPick(t.id)}</div>` : "";
  if (!t.auto) return n;
  const f = (v) => fmtNum(v, tcDec(v));
  return `${n}<p class="note">Noté tout seul par l'application : ${t.cont ? "continuation, " : ""}entrée ${f(t.en)}, stop ${f(t.sl)}, lot ${String(t.lot).replace(".", ",")}${t.fin === "man" ? ", sortie à ton prix" : ", avec les règles de ton plan"}.${t.gap ? " Le marché a ouvert plus loin que ton stop." : ""} Si ton courtier affiche autre chose, corrige avec « Modifier ».</p>`;
}

/* ═════════ actions ═════════ */
const PR_DO = {
  yes: (m) => { if (notifPerm() === "default") try { Notification.requestPermission(); } catch (e) { /* refusé */ } prAnswerSet(m, true); },
  no: (m) => prAnswerSet(m, false),
  undo: (id) => { const p = prAll()[id]; if (!p || p.st === "done") return; prPut({ ...p, st: p.st === "open" ? "no" : "undo" }); delete PR.bars[id]; delete PR.ev[id]; PR.panel = null; anPaint(); },
  fix: (id) => { PR.panel = { id, k: "fix" }; anPaint(); }, out: (id) => { PR.panel = { id, k: "out" }; anPaint(); }, shut: () => { PR.panel = null; anPaint(); },
  see: (id) => { Object.assign(J, { view: "show", editId: id, back: "list" }); location.hash = "#journal"; window.scrollTo(0, 0); },
  go: (m) => { A.market = m; location.hash = "#analyse"; },
};
document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-pr]"); if (b && PR_DO[b.dataset.pr]) PR_DO[b.dataset.pr](b.dataset.id); });
document.addEventListener("submit", (ev) => {
  const f = ev.target.closest("[data-prf]"); if (!f) return;
  ev.preventDefault(); const p = prAll()[f.dataset.id]; if (!p || p.st !== "open") { PR.panel = null; anPaint(); return; }
  const done = () => { PR.panel = null; if (document.activeElement) document.activeElement.blur(); };
  if (f.dataset.prf === "out") {
    const x = tcNum(f.p.value), r = ((x - p.en) * p.d) / prR(p), e = PR.ev[p.id] || {};
    if (!(x > 0)) { toast("Écris ton prix de sortie."); return; }
    if (Math.abs(r) > 20) { toast("Ce prix est trop loin de ton entrée. Vérifie-le."); return; }
    const be = e.r1 && Math.abs(r) < 0.05;
    done(); prClose(p, { k: "man", r, at: Date.now(), miss: !be && r > -0.95 && r < PLAN.tp - 0.1 ? ["Sortie avant l'objectif"] : [] }); return;
  }
  const v = { sens: p.d === 1 ? "Achat" : "Vente", en: tcNum(f.en.value), sl: tcNum(f.sl.value) }, lot = tcNum(f.lot.value), bad = tcBad(v);
  let t0 = p.t0;
  if (f.h.value && f.h.value !== tcHm(p.t0)) { t0 = +torontoUTC(prDay(p.t), f.h.value); if (t0 < p.t - 6 * 3600000) t0 = +torontoUTC(addDays(prDay(p.t), 1), f.h.value); }
  if (bad || !(lot > 0)) { toast(bad || "Écris ton lot, par exemple 0,01."); return; }
  if (Math.abs(v.en - p.en) > 0.02 * p.en) { toast("Cette entrée est trop loin de celle de l'application. Vérifie-la."); return; }
  if (!(t0 <= Date.now())) { toast("Cette heure n'est pas encore passée."); return; }
  prPut({ ...p, en: v.en, sl: v.sl, lot, t0, edit: p.edit || v.en !== p.en || t0 !== p.t0 }); done(); toast("Corrigé. Je recalcule avec tes prix."); anPaint(); prTick();
});
document.addEventListener("juv:ready", () => { setTimeout(prTick, 1500); setInterval(prTick, 20000); document.addEventListener("visibilitychange", () => { if (!document.hidden) prTick(); }); });
