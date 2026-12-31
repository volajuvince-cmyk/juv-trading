/* Études, « M'entraîner » : d'anciennes bougies avancent une par une, je dis ce que je vois avec MES règles, puis l'application montre sa lecture.
   - Le moment est tiré au hasard dans mes sessions, sans regarder la suite : les situations sans issue comptent autant que les autres.
   - La lecture est celle de l'Analyse (analyse), avec seulement les bougies clôturées à ce moment-là.
   - Ces résultats restent à part : ni dans mon journal, ni dans mes stats, ni dans mes backtests. */
"use strict";

const TN = { on: false, m: "", bars: {}, busy: false, err: "", s: null, tf: null, chart: null, se: null, lay: null, view: "" };
const TN_Q = [["bias", "Biais journalier"], ["dir", "Achats, ventes ou rien"], ["zone", "Ma FVG"], ["liq", "Prise de liquidité"], ["entry", "Entrée"]];
const TN_MAX = 480; // bougies M15 : après 5 jours sans rien, la situation se termine
const tnAll = () => DB.get("train", []);
const tnSig = () => JSON.stringify([RULE, PLAN.tp]);
/* mes marchés, quand leurs anciennes bougies sont lisibles */
const tnMk = () => MK.filter((m) => !m.ref && (m.auto || "").startsWith("deriv:") && (TRADE_DAYS[m.id] || []).length).map((m) => m.id);
const TN_T = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
function tnTor(t) { const o = {}; TN_T.formatToParts(t).forEach((p) => { o[p.type] = p.value; }); return { wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday), mins: +o.hour * 60 + +o.minute }; }
/* suis-je dans mes jours et mes sessions à ce moment-là ? */
const tnSes = (m, t) => { const q = tnTor(t); return (TRADE_DAYS[m] || []).includes(q.wd) ? sessionAt(q.mins) : null; };

/* ── anciennes bougies : deux mois environ, gardées en mémoire seulement ── */
async function tnPages(sym, sec, pages) {
  const all = new Map(); let end;
  for (let k = 0; k < pages; k++) {
    let B; for (let a = 0; ; a++) { try { B = await deriv(sec, 2000, sym, 0, end); break; } catch (e) { if (a === 2) throw e; await new Promise((ok) => setTimeout(ok, 700 * (a + 1))); } }
    if (!B.length) break;
    B.forEach((b) => all.set(b.t, b)); end = B[0].t / 1000 - 1;
  }
  return [...all.values()].sort((a, b) => a.t - b.t);
}
async function tnLoad(m) {
  if (TN.bars[m]) return TN.bars[m];
  const sym = mkOf(m).auto.slice(6), real = (B) => (isFx(sym) ? B.filter((b) => b.h > b.l) : B); // une bougie plate = marché fermé
  const M15 = real(await tnPages(sym, 900, 3)), H1 = real(await tnPages(sym, 3600, 2)), N = await tnPages(sym, 86400, 1), R = fxDays(H1);
  if (M15.length < 1500 || !R.length) throw new Error("pas assez d'anciennes bougies pour " + m);
  return (TN.bars[m] = { M15, H1, H4: h4From(H1, mkOf(m).h4), D: [...N.filter((b) => b.t < R[0].t), ...R] });
}
/* seulement ce qui était clôturé à « now » */
function tnData(m, now) {
  const B = TN.bars[m], cut = (L, tf, n) => { let a = 0, b = L.length; while (a < b) { const k = (a + b) >> 1; if (barEnd(L[k], tf) <= now) a = k + 1; else b = k; } return L.slice(Math.max(0, a - n), a); };
  const M15 = cut(B.M15, "M15", 500);
  return { D: cut(B.D, "D", 300), H4: cut(B.H4, "H4", 500), H1: cut(B.H1, "H1", 500), M15, px: M15[M15.length - 1].c, live: false };
}
const tnRead = (m, now, key = null) => analyse(tnData(m, now), m, now, key);

/* ── une situation, tirée au hasard ── */
function tnPick(m) {
  const B = TN.bars[m].M15, lo = 700, hi = B.length - 200;
  let spare = null;
  for (let k = 0; k < 400; k++) {
    const i = lo + Math.floor(Math.random() * (hi - lo)), now = B[i].t + TF_MS.M15;
    if (!tnSes(m, now)) continue;
    const r = tnRead(m, now);
    if (r.past || r.x.n > 1) continue; // la séquence était déjà commencée
    spare = { i, now, r };
    // une partie des moments sans zone, ou loin de la zone, est passée : le tri ne regarde que ce qui était visible à ce moment
    if (Math.random() < (!r.zone ? 0.5 : r.where === "En cours" ? 0.3 : 1)) break;
  }
  return spare;
}
async function tnStart() {
  if (TN.busy) return;
  const L = tnMk(); if (!L.length) { toast("Aucun de tes marchés n'a d'anciennes bougies ici."); return; }
  const m = L.includes(TN.m) ? TN.m : L[Math.floor(Math.random() * L.length)], sig = tnSig();
  TN.on = true; TN.busy = true; TN.err = ""; TN.s = null; TN.tf = null; render(); window.scrollTo(0, 0);
  try {
    await tnLoad(m); const q = tnPick(m); if (!q) throw new Error(`aucun moment dans tes jours et tes sessions pour ${m}`);
    if (sig !== tnSig()) throw new Error("tes règles viennent de changer, recommence");
    TN.s = { id: uid(), m, sig, t0: q.now, now: q.now, i: q.i, r: q.r, a: {}, q: {}, ask: [...(RULE.day ? ["bias"] : []), "dir"], k: 0, ph: "ask", key: q.r.zone ? zKey(q.r.zone) : null, liq: false, open: null, msg: null, P: null, n: 0 };
  } catch (e) { TN.err = e.message || String(e); }
  TN.busy = false; if (TN.on && location.hash === "#etudes") render();
}
/* ma réponse, puis la question suivante ; à la fin, la lecture de l'application */
function tnAnswer(v) {
  const s = TN.s, q = s.ask[s.k]; s.a[q] = v;
  if (q === "dir" && v) s.ask.push("zone");
  s.k++; if (s.k < s.ask.length) { TN.tf = null; return; }
  const r = s.r, z = r.zone;
  if (RULE.day) s.q.bias = s.a.bias === r.bias;
  s.q.dir = s.a.dir === r.dir;
  if (s.a.zone != null && z && s.a.dir === r.dir) {
    const inn = (o) => { const e = (o.top - o.bot) * 0.25; return s.a.zone >= o.bot - e && s.a.zone <= o.top + e; };
    s.near = inn(z) ? null : (r.others.find((o) => !o.z.con && o.z.dir === r.dir && inn(o.z)) || {}).z || null; s.q.zone = inn(z) || !!s.near;
  }
  s.ph = "fix"; TN.tf = null;
}

/* ── les bougies avancent ── */
function tnEnd(k) { const s = TN.s; s.ph = "end"; s.end = k; s.msg = null; TN.tf = null; tnSave(); }
function tnStep() {
  const s = TN.s, B = TN.bars[s.m].M15;
  if (s.i + 1 >= B.length) { tnEnd("data"); return; }
  s.i++; s.n++; s.now = B[s.i].t + TF_MS.M15;
  if (s.ph === "pos") {
    const P = s.P, L = B.slice(0, s.i + 1).filter((b) => b.t >= P.t); P.st = followPos(P, L);
    const d = tnData(s.m, s.now); s.r = { ...s.r, data: d, px: d.px, lastBar: B[s.i].t };
    if (["sl", "be", "tp2"].includes(P.st)) { P.end = B[s.i].t; tnEnd("pos"); }
    return;
  }
  const was = s.r, r = tnRead(s.m, s.now, s.key), done = r.past || (r.x.n === 4 && r.late);
  s.r = r;
  if (done) { if (s.r4) s.r = { ...s.r4, data: r.data, px: r.px }; if (s.open) { s.q.entry = false; tnEnd("miss"); } else tnEnd("hors"); return; }
  if (!r.zone || zKey(r.zone) !== s.key) { s.r = { ...was, data: r.data, px: r.px }; tnEnd("zone"); return; }
  if (r.against) { tnEnd("bias"); return; }
  if (r.x.n === 4) { s.r4 = r; if (!r.hold && tnSes(s.m, s.now)) s.open = s.open || s.now; }
  if (s.liq && r.x.n < 2) { s.liq = false; s.msg = ["warn", "La séquence a recommencé", "Attends une nouvelle prise de liquidité."]; }
  if (s.n > TN_MAX) tnEnd("rien");
}
/* +1 h : s'arrête quand le prix entre dans la zone, ce que tout le monde voit */
function tnMany(n, stop) { const s = TN.s; s.msg = null; for (let k = 0; k < n && s.ph !== "end"; k++) { tnStep(); if (stop && s.ph !== "end" && stop()) break; } }

/* pourquoi pas encore, avec les niveaux */
function tnWhy(r) {
  const x = r.x, f = anF(r), buy = r.dir === 1;
  if (!x.n) return "Le prix n'est pas encore arrivé dans ma zone.";
  if (x.n === 1) return x.need != null ? `Le prix doit ${buy ? "passer sous" : "dépasser"} ${f(x.need)}, le ${buy ? "creux" : "sommet"} laissé dans ma zone.` : `Le prix a touché ma zone, mais il n'a pas encore pris ${buy ? "un creux" : "un sommet"}.`;
  if (x.n === 2) return `La liquidité est prise, mais il manque encore ${suT()}.`;
  return `Il faut une clôture ${x.tf} ${buy ? "au-dessus de" : "sous"} ${f(buy ? x.at[2].z.top : x.at[2].z.bot)}. Une mèche ne compte pas.`;
}
function tnDo(k) {
  const s = TN.s, r = s.r, f = anF(r), first = (q, ok) => { if (s.q[q] == null) s.q[q] = ok; };
  if (k === "go") { if (!r.zone) tnEnd("none"); else { s.ph = "go"; s.msg = null; TN.tf = null; } }
  else if (k === "liq") {
    const ok = r.x.n >= 2; first("liq", ok); s.liq = ok;
    s.msg = ok ? ["ok", "Oui, la liquidité est prise", `${r.dir === 1 ? "Creux" : "Sommet"} pris à ${f(r.x.at[1].lvl)}, à ${anHm(r.x.at[1].t)}. ${pdzSay(r)}Maintenant, attends ta clôture.`] : ["bad", "Pas encore, selon l'application", tnWhy(r)];
  } else if (k === "enter") {
    const no = r.x.n < 4 ? ["Trop tôt, selon l'application", tnWhy(r)] : r.hold ? ["Pas d'entrée", pdWait(r)] : !tnSes(s.m, s.now) ? ["Pas d'entrée", "La séquence est complète, mais c'est hors de tes jours ou de tes sessions."] : null;
    first("entry", !no); if (no) { s.msg = ["bad", ...no]; return; }
    const b = TN.bars[s.m].M15[s.i + 1]; if (!b) { tnEnd("data"); return; }
    const R = (b.o - r.x.ext) * r.dir; if (!(R > 0)) { tnEnd("gap"); return; }
    s.P = { d: r.dir, en: b.o, sl: r.x.ext, r: R, t: b.t, tp1: b.o + r.dir * PLAN.tp1 * R, tp2: b.o + r.dir * PLAN.tp * R, st: "open", end: null };
    s.r = { ...r, pos: s.P }; s.ph = "pos"; s.msg = null; TN.tf = null; tnStep();
  } else if (k === "pass") { s.pass = r.x.n === 4 && !r.hold && !!tnSes(s.m, s.now); tnEnd("pass"); }
  else if (k === "one") tnMany(1);
  else if (k === "hour") tnMany(4, () => s.ph === "go" && s.r.x.n >= 1);
  else if (k === "ses") tnMany(TN_MAX, () => !!tnSes(s.m, s.now));
  else if (k === "all") { for (let g = 0; g < 2000 && s.ph !== "end"; g++) tnStep(); }
}
const tnR = (s) => (s.end === "pos" ? { sl: -1, be: 0, tp2: PLAN.tp }[s.P.st] : null);
function tnSave() {
  const s = TN.s, r = tnR(s);
  DB.set("train", [...tnAll(), { id: s.id, at: Date.now(), _t: Date.now(), m: s.m, t: s.t0, sig: s.sig, q: s.q, end: s.end, r }].sort((a, b) => a.at - b.at).slice(-500));
}

/* ── ce qui est écrit ── */
const TN_END = {
  none: () => ["Rien à prendre ici", "Selon tes règles, il n'y a pas de zone à suivre. Passer est la bonne décision."],
  zone: (s) => {
    const z = s.r.zone, L = s.r.data[z.tf], c = L[L.length - 1].c, cut = z.dir === 1 ? c < z.bot : c > z.top;
    return ["Ta zone n'est plus valable", cut ? `Une bougie ${z.tf} a clôturé ${z.dir === 1 ? "sous" : "au-dessus de"} ta zone. Ne pas entrer était la bonne décision.` : `Le marché a fait un nouveau mouvement : ${RULE.fib ? "le Fibonacci change et cette zone n'est plus celle à suivre" : "cette zone n'est plus celle à suivre"}. Tu cherches une nouvelle zone.`];
  },
  bias: () => ["Le Daily a changé de sens", "Ta zone est maintenant contre la tendance. Tu la laisses."],
  rien: () => ["Rien ne s'est confirmé en cinq jours", "Attendre sans entrer fait partie de ta stratégie."],
  hors: (s) => ["Séquence complète, mais pas pour toi", s.r.al ? "Le Daily était en alerte : la tendance pouvait changer, donc pas d'entrée." : s.r.hold ? "Elle s'est complétée alors que la liquidité du jour était de l'autre côté." : "Elle s'est complétée hors de tes jours ou de tes sessions. Tu n'avais rien à prendre."],
  miss: (s) => ["Tu as laissé passer la clôture", `${s.r.x.conf} cassé en clôture ${s.r.x.tf}, ${anHr(anClose(s.r))}. Regarde le graphique : où était la prise de liquidité ?`],
  gap: () => ["Le prix a ouvert au-delà du stop", "Dans ce cas, tu n'entres pas."],
  data: () => ["Fin des bougies disponibles", "La situation s'arrête ici, sans résultat."],
  pass: (s) => (s.pass ? ["Tu es passé", "L'application voyait pourtant ta séquence complète. Regarde ce qui t'a fait hésiter."] : ["Tu es passé", `L'application attendait encore. ${tnWhy(s.r)}`]),
  pos: (s) => ({ sl: ["Stop touché : −1R", "Une perte peut arriver même quand la séquence est respectée."], be: ["Sorti à BE : 0R", "1R a été touché, puis le prix est revenu à ton entrée."], tp2: [`Objectif touché : +${rT(PLAN.tp)}`, "La séquence a été respectée. Un seul trade ne prouve rien : c'est la répétition qui compte."] })[s.P.st],
};
function tnSay(s) {
  const r = s.r, f = anF(r);
  if (s.ph === "ask") return ["wait", ...({ bias: ["Le Daily va dans quel sens ?", "Regarde ses creux et ses sommets."], dir: ["Avec tes règles, tu cherches quoi ?", `Regarde ${zNo().replace("ni en", "et en")} s'il y a ${RULE.poi.length > 1 ? "une FVG ou un OB" : RULE.poi[0] === "OB" ? "un OB" : "une FVG"} pour toi.`], zone: [RULE.poi.length > 1 ? "Où est ta zone ?" : RULE.poi[0] === "OB" ? "Où est ton OB ?" : "Où est ta FVG ?", `Touche-la sur le graphique, ${zNo().replace("ni en", "ou en")}.`] })[s.ask[s.k]]];
  if (s.ph === "fix") { const L = tnRows(s), n = L.filter((x) => x.ok).length; return [n === L.length ? "go" : "live", n === L.length ? "Vous voyez pareil" : `${n} réponse${n > 1 ? "s" : ""} sur ${L.length} comme l'application`, n === L.length ? "Continue avec cette zone, ou passe." : "Compare avec le graphique avant de continuer."]; }
  if (s.ph === "end") { const [t, d] = TN_END[s.end](s); return [s.end === "miss" || (s.end === "pos" && s.P.st === "sl") ? "stop" : "go", t, d]; }
  if (s.ph === "pos") return ["live", s.P.st === "tp1" ? "1R touché : ton stop passe à BE" : "Tu es en position", `Entrée ${f(s.P.en)}, stop ${f(s.P.st === "tp1" ? s.P.en : s.P.sl)}, objectif ${f(s.P.tp2)}. Tu laisses ton plan travailler.`];
  if (s.msg) return [{ ok: "go", bad: "stop", warn: "live" }[s.msg[0]], s.msg[1], s.msg[2]];
  if (!s.liq) return ["wait", r.x.n ? "Le prix est arrivé dans ta zone" : "Le prix avance", r.x.gate ? `Attends la clôture ${r.zone.tf} de ${anHm(r.x.gate)} : avant, elle peut encore casser ta zone.` : r.x.n ? "Dis-le quand tu vois la prise de liquidité." : `Ta zone : ${f(r.zone.bot)} – ${f(r.zone.top)}.`];
  return ["wait", "Tu attends ta clôture", `${suT().replace(/^./, (c) => c.toUpperCase())} doit casser en clôture ${ltfT()}.`];
}
/* ma réponse à côté de celle de l'application */
function tnRows(s) {
  const r = s.r, f = anF(r), z = r.zone, bt = (b) => (b === 1 ? "Haussier" : b === -1 ? "Baissier" : "Pas clair"), go = (d) => (d === 1 ? "Achats" : d === -1 ? "Ventes" : "Je passe"), L = [];
  if (s.q.bias != null) L.push({ n: "Biais journalier", me: bt(s.a.bias), app: bt(r.bias), ok: s.q.bias, why: r.al ? `Le Daily est en alerte. ${alHow(r)}` : r.bias ? `Il tient tant qu'aucune bougie Daily ne clôture ${r.bias === 1 ? "sous" : "au-dessus de"} ${f(r.bLvl)}.` : "Le Daily n'a pas encore choisi son sens." });
  L.push({ n: "Ce que je cherche", me: go(s.a.dir), app: go(r.dir), ok: s.q.dir, why: z ? `${zK(z, "FVG", "OB")} ${z.tf} ${zAdj(z)}${RULE.fib ? `, en ${z.side.toLowerCase()}` : ""}${RULE.day && r.bias ? ", dans le sens du Daily" : ""}.` : anNow(r, s.m).s });
  if (s.q.zone != null) L.push({ n: zK(z, "Ma FVG", "Mon OB"), me: f(s.a.zone), app: `${f(z.bot)} – ${f(z.top)}`, ok: s.q.zone, why: s.near ? `Ta zone ${s.near.tf} ${f(s.near.bot)} – ${f(s.near.top)} est valable aussi. Ici, on suit celle de l'application.` : `En ${z.tf}.` });
  return L;
}
function tnSide(s) {
  if (s.ph === "ask") return `<h2>Mes réponses</h2><ol class="tn-l">${s.ask.map((q, i) => `<li class="${i < s.k ? "ok" : i === s.k ? "cur" : ""}">${TN_Q.find((x) => x[0] === q)[1]}</li>`).join("")}</ol><p class="note">L'application montre sa lecture seulement après tes réponses. La date est cachée jusqu'à la fin.</p>`;
  const rows = tnRows0(s).map((x) => `<div class="tn-r ${x.ok ? "ok" : "ko"}"><b>${x.n}</b><span><small>Moi</small>${esc(x.me)}</span><span><small>L'application</small>${esc(x.app)}</span><p>${esc(x.why)}</p></div>`).join("");
  if (s.ph === "fix") return `<h2>Ma lecture et celle de l'application</h2>${rows}<p class="note">Elle applique tes règles à la lettre. Si tu vois autre chose, vérifie sur le graphique : elle peut manquer ce que ton œil voit.</p>`;
  const st = [["Zone suivie", 1], ["Prix dans ma zone", s.r.x.n >= 1 || s.ph === "pos"], ["Prise de liquidité", s.liq || s.ph === "pos"], ["Clôture au-delà", s.ph === "pos" || !!s.P]];
  if (s.ph !== "end") return `<h2>Ma séquence</h2><ol class="tn-l">${st.map(([t, ok], i) => `<li class="${ok ? "ok" : st.findIndex((x) => !x[1]) === i ? "cur" : ""}">${t}</li>`).join("")}</ol><p class="note">${s.ph === "pos" ? "BE à 1R, comme dans ton plan." : "Passer est toujours permis. Mieux vaut rater un trade que forcer une entrée."}</p>`;
  const q = TN_Q.filter(([k]) => s.q[k] != null);
  return `<h2>Bilan</h2><p class="note">${esc(s.m)}, ${new Date(s.t0).toLocaleString("fr-CA", { timeZone: "America/Toronto", weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p><ul class="tn-b">${q.map(([k, n]) => `<li class="${s.q[k] ? "ok" : "ko"}"><b>${n}</b><span>${s.q[k] ? "comme l'application" : k === "entry" ? (s.end === "miss" ? "pas vue" : "trop tôt la première fois") : k === "liq" ? "trop tôt la première fois" : "différent"}</span></li>`).join("")}</ul>${isFx(mkOf(s.m).auto.slice(6)) ? `<p class="note">Pour l'or et le forex, il manque les bougies du vendredi soir et du dimanche soir.</p>` : ""}`;
}
/* les lignes de comparaison sont gardées telles qu'elles étaient au départ */
const tnRows0 = (s) => s.rows || (s.rows = tnRows(s));
function tnActs(s) {
  const b = (k, t, c = "") => `<button type="button" class="btn ${c}" data-tn="${k}">${t}</button>`, a = (v, t) => `<button type="button" class="btn" data-tna="${v}">${t}</button>`;
  if (s.ph === "ask") return ({ bias: a(1, "Haussier") + a(-1, "Baissier") + a(0, "Pas clair"), dir: a(1, "Achats") + a(-1, "Ventes") + a(0, "Je passe"), zone: `<button type="button" class="btn red" data-tn="ok" ${s.tap == null ? "disabled" : ""}>${s.tap == null ? "Touche ta FVG" : `Valider ${anF(s.r)(s.tap)}`}</button>` })[s.ask[s.k]];
  if (s.ph === "fix") return b("go", s.r.zone ? "Faire avancer les bougies" : "Voir le bilan", "red");
  if (s.ph === "end") return b("next", "Situation suivante", "red") + b("quit", "Terminer");
  if (s.ph === "pos") return b("one", "Bougie suivante", "red") + b("hour", "+1 h") + b("all", "Voir la fin");
  return b("one", "Bougie suivante", "red") + (!s.r.x.n ? b("hour", "+1 h") : "") + (!tnSes(s.m, s.now) ? b("ses", "Prochaine session") : "") + (s.liq ? b("enter", "J'entre") : b("liq", "Liquidité prise")) + b("pass", "Je passe");
}
const tnTf = (s) => TN.tf || (s.ph === "ask" ? (s.ask[s.k] === "bias" ? "D" : RULE.h4 ? "H4" : "H1") : s.ph === "fix" ? (s.r.zone ? s.r.zone.tf : RULE.h4 ? "H4" : "H1") : s.ph === "end" && !["miss", "pos", "pass", "hors"].includes(s.end) ? (s.r.zone ? s.r.zone.tf : "H4") : "M15");
/* ce que je peux voir : avant mes réponses, seulement les bougies ; ensuite la zone ; la séquence quand je l'ai dite */
function tnSeen(s) {
  const r = s.r; if (s.ph === "end" || s.ph === "pos") return r;
  const n = s.ph === "go" && s.liq ? Math.min(2, r.x.n) : 0; return { ...r, x: { ...r.x, n, at: r.x.at.slice(0, n) }, cont: null, pdz: n ? r.pdz : null, pos: null };
}
function tnDraw(s) {
  const box = document.getElementById("tnChart"); if (!box) return;
  const tf = tnTf(s), r = tnSeen(s), seen = new Set(), B = anBars(r, tf).slice(-300).filter((b) => { const t = trTime(b.t, tf); if (seen.has(t)) return false; seen.add(t); return true; });
  const S = s.ph === "ask" ? { boxes: [], lines: s.ask[s.k] === "zone" && s.tap != null ? [{ i: Math.max(0, B.length - 40), p: s.tap, n: "Ma FVG", c: "#ffffff" }] : [], dots: [], prices: [r.px], fc: null } : anShapes(r, tf, B);
  const rows = B.map((b) => ({ time: trTime(b.t, tf), open: b.o, high: b.h, low: b.l, close: b.c })).sort((a, b) => a.time - b.time);
  anNext(s.m, B[B.length - 1].t, tf, AN_AHEAD).forEach((t) => { const time = trTime(t, tf); if (time > rows[rows.length - 1].time) rows.push({ time }); });
  const key = [s.id, tf].join("|"), L = LightweightCharts;
  if (!TN.chart || TN.box !== box) {
    if (TN.chart) TN.chart.remove();
    const day = (t) => TN.s && TN.s.ph === "end" ? new Date(t * 1000).toLocaleDateString("fr-CA", { timeZone: "UTC", day: "numeric", month: "short" }) : "", hm = (t) => new Date(t * 1000).toISOString().slice(11, 16), D = () => TN.key && TN.key.endsWith("|D");
    TN.chart = L.createChart(box, { autoSize: true, layout: { background: { color: "transparent" }, textColor: "#a1a1aa", fontFamily: "Inter, system-ui, sans-serif" }, grid: { vertLines: { color: "rgba(255,255,255,.035)" }, horzLines: { color: "rgba(255,255,255,.035)" } }, rightPriceScale: { borderColor: "#33333a", scaleMargins: { top: 0.1, bottom: 0.08 } },
      timeScale: { borderColor: "#33333a", timeVisible: true, tickMarkFormatter: (t) => (D() ? day(t) : TN.s && TN.s.ph === "end" && hm(t) === "00:00" ? day(t) : /\|H[14]$/.test(TN.key) ? new Date(t * 1000).toLocaleDateString("fr-CA", { timeZone: "UTC", weekday: "short" }) : hm(t)) }, localization: { locale: "fr-CA", timeFormatter: (t) => (D() ? day(t) : [day(t), hm(t)].filter(Boolean).join(" ")) }, handleScroll: { vertTouchDrag: false } });
    TN.se = TN.chart.addSeries(L.CandlestickSeries, { upColor: "#26a69a", downColor: "#ef5350", wickUpColor: "#26a69a", wickDownColor: "#ef5350", borderVisible: false, priceFormat: { type: "price", precision: r.dec, minMove: 1 / 10 ** r.dec } });
    TN.chart.subscribeClick((p) => { const q = TN.s; if (!q || q.ph !== "ask" || q.ask[q.k] !== "zone" || !p.point) return; q.tap = TN.se.coordinateToPrice(p.point.y); tnPaint(); });
    TN.box = box; TN.lay = null; TN.key = "";
  }
  if (TN.lay) TN.se.detachPrimitive(TN.lay);
  const was = TN.key; TN.key = key; TN.se.setData(rows); TN.se.attachPrimitive((TN.lay = anLayer(S)));
  if (was !== key) TN.chart.timeScale().setVisibleLogicalRange({ from: B.length - Math.round(AN_SHOW[tf] * (box.clientWidth < 480 ? 0.5 : 1)), to: B.length + AN_AHEAD - 1 });
}
/* seules les parties qui changent sont réécrites : le graphique garde son zoom */
function tnPaint(focus) {
  const s = TN.s, put = (id, h) => { const e = document.getElementById(id); if (e) e.innerHTML = h; }; if (!s || !document.getElementById("tnNow")) return;
  if (s.ph === "fix") tnRows0(s);
  const [k, t, d] = tnSay(s), q = tnTor(s.now), ses = tnSes(s.m, s.now), tf = tnTf(s);
  document.getElementById("tnNow").className = `card an-now tn-now n-${k}`;
  put("tnTxt", `<small>${esc(s.m)} · ${JOURS[q.wd]} ${String(Math.floor(q.mins / 60)).padStart(2, "0")} h ${String(q.mins % 60).padStart(2, "0")} · ${ses ? ses.id : "hors session"} · ${anF(s.r)(s.r.px)}</small><strong>${esc(t)}</strong><p>${esc(d)}</p>`);
  put("tnTf", ["D", "H4", "H1", "M30", "M15"].map((u) => `<button type="button" data-tntf="${u}" class="${u === tf ? "on" : ""}" aria-pressed="${u === tf}">${u === "D" ? "Daily" : u}</button>`).join(""));
  put("tnFib", s.ph !== "ask" && s.r.zone && RULE.fib && ["H4", "H1"].includes(tf) ? anFib(s.r) : "");
  put("tnActs", tnActs(s)); put("tnSide", tnSide(s)); tnDraw(s);
  if (focus) { const b = document.querySelector(focus) || document.querySelector("#tnActs .btn.red"); if (b) b.focus({ preventScroll: true }); }
}
function tnPage() {
  const s = TN.s;
  return `<div class="et-top"><button type="button" class="btn ghost" data-tn="quit">← Études</button>${s ? `<span class="chip">Entraînement</span>` : ""}</div>
    ${s ? `<section id="tnNow" class="card an-now tn-now"><div id="tnTxt" aria-live="polite"></div><div class="tn-a" id="tnActs"></div></section><div class="et-w"><section class="card tn-g"><div class="seg wrap an-tf" role="group" aria-label="Unité de temps" id="tnTf"></div><div id="tnChart" class="an-chart"></div><div id="tnFib"></div></section><section class="card" id="tnSide"></section></div>`
    : TN.err ? `<section class="card"><h2>L'entraînement n'a pas pu commencer</h2><p>${esc(TN.err)}.</p><div class="actions"><button type="button" class="btn red" data-tn="next">Réessayer</button></div></section>`
    : `<section class="card"><h2>Je prépare une situation…</h2><p class="note">Je charge environ deux mois d'anciennes bougies. La première fois, ça prend quelques secondes.</p></section>`}`;
}
/* la carte dans la page Études */
function tnCard() {
  const L = tnAll(), same = L.filter((x) => x.sig === tnSig() && x.r != null), mk = tnMk(), pc = TN_Q.map(([k, n]) => { const q = L.filter((x) => x.q && x.q[k] != null); return [n, q.length, q.filter((x) => x.q[k]).length]; }).filter((x) => x[1]);
  return `<section class="card tn-c"><div><h2>M'entraîner bougie par bougie</h2><p>Une situation passée, tirée au hasard dans mes sessions. Je dis ce que je vois avec mes règles, puis l'application me montre sa lecture.</p>
      <div class="tn-go"><label class="field"><span>Marché</span><select id="tnM"><option value="">Au hasard</option>${mk.map((m) => `<option ${TN.m === m ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label><button type="button" class="btn red" data-tn="next" ${mk.length ? "" : "disabled"}>Commencer</button></div></div>
    ${L.length ? `<div><h3>Je vois comme l'application · ${rN(L.length, "situation")}</h3><dl>${pc.map(([n, a, b]) => `<div><dt>${n}</dt><dd>${b} sur ${a}</dd></div>`).join("")}</dl>${same.length ? `<p class="note">${same.length < ET_MIN ? `${rN(same.length, "trade")} sur ${ET_MIN} avec mes règles actuelles : trop tôt pour parler de résultat.` : `${same.length} trades avec mes règles actuelles : ${etR0(same.reduce((a, x) => a + x.r, 0))} au total, sans les frais ni le spread. À part de mes vrais trades.`}</p>` : ""}</div>` : ""}</section>`;
}
function tnBind(view) {
  const box = view.querySelector("#et");
  if (TN.on && TN.s) tnPaint();
  const sel = box.querySelector("#tnM"); if (sel) sel.addEventListener("change", () => { TN.m = sel.value; });
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tn], [data-tna], [data-tntf]"); if (!b || b.disabled) return; const d = b.dataset, s = TN.s;
    if (d.tntf) { TN.tf = d.tntf; tnPaint(`[data-tntf="${d.tntf}"]`); return; }
    if (d.tn === "next") { tnStart(); return; }
    if (d.tn === "quit") {
      if (s && !["end", "ask"].includes(s.ph) && !confirm("Cette situation n'est pas finie et ne sera pas notée. Sortir quand même ?")) return;
      TN.on = false; TN.s = null; if (TN.chart) { TN.chart.remove(); TN.chart = null; } render(); window.scrollTo(0, 0); return;
    }
    if (!s) return;
    if (d.tna != null) tnAnswer(+d.tna); else if (d.tn === "ok") { if (s.tap != null) tnAnswer(s.tap); } else tnDo(d.tn);
    tnPaint(d.tn ? `[data-tn="${d.tn}"]` : "#tnActs .btn");
  });
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" || !TN.on || !TN.s || !["go", "pos"].includes(TN.s.ph) || location.hash !== "#etudes" || SES.open || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  e.preventDefault(); tnDo("one"); tnPaint();
});
