/* Module D — Journal de trading : trades, captures, émotions, checklist rattachée, revue de la semaine et du mois,
   bibliothèque de setups, export / import, impression PDF. */
"use strict";

const MOTIFS = ["Contre le biais journalier", "Pas de FVG H4 ni H1", "FVG du mauvais côté du Fibonacci", "Prix pas arrivé dans la zone", "Pas de prise de liquidité", "Entrée avant la clôture de cassure", "Ni IFVG ni breaker", "Stop pas derrière le dernier swing", "Pas passé à BE à 1R", "Stop déplacé", "Sortie avant l'objectif", "Entrée forcée", "Hors session", "Revanche après une perte", "Au-delà du maximum du jour", "Jour à éviter"];
/* la session d'un trade se déduit de son heure d'entrée : rien à remplir */
const tradeSes = (t) => { if (!t.hEntree) return null; const [h, m] = t.hEntree.split(":").map(Number), s = sessionAt(h * 60 + m); return s ? s.id : "Hors session"; };
/* trades notés avec l'ancienne stratégie (1.0 / 1.1) */
const isOld = (t) => t.strat !== "3.0";
const EMOS = ["Calme", "Confiant", "Impatient", "Stressé", "Frustré", "Fatigué"];
const getTrades = () => DB.get("trades", []);
const setTrades = (t) => DB.set("trades", t);
const J = { view: "list", editId: null, pending: {}, week: mondayOf(isoToday()), month: isoToday().slice(0, 7), pick: false, filter: "tous", res: "tous", scope: "month", day: null, more: 40, forced: null, draft: null, back: "list", libSetup: "tous" };

/* ── deux comptes, deux séries de données : Réel et Démo. Le compte affiché est gardé sur cet appareil ── */
const COMPTES = ["Réel", "Démo"];
const accView = () => { const v = DB.get("compte", "Tous"); return COMPTES.includes(v) ? v : "Tous"; };
const accTrades = () => { const v = accView(); return getTrades().filter((t) => v === "Tous" || t.compte === v); };
const accNone = () => getTrades().filter((t) => !COMPTES.includes(t.compte));
const accChip = (t) => (t.compte === "Réel" ? '<span class="chip gold">RÉEL</span>' : t.compte === "Démo" ? '<span class="chip dim">DÉMO</span>' : '<span class="chip red">compte ?</span>');
/* le choix du compte, et les trades notés avant qui n'en ont pas encore */
function accBar() {
  const v = accView(), all = getTrades(), none = accNone().length, n = (k) => (k === "Tous" ? all.length : all.filter((t) => t.compte === k).length);
  return `<div class="toolbar" style="margin-bottom:16px"><div class="seg" role="group" aria-label="Compte affiché">${[...COMPTES, "Tous"].map((k) => `<button data-acc="${k}" aria-pressed="${v === k}" class="${v === k ? "on" : ""}">${k === "Tous" ? "Tous" : "Compte " + k.toLowerCase()} · ${n(k)}</button>`).join("")}</div></div>
  ${none ? `<section class="card pr-c noprint"><h2>Démo ou réel ?</h2><p class="note">${none > 1 ? `Ces ${none} trades comptent` : "Ce trade compte"} déjà dans « Tous ». Choisis le compte pour ${none > 1 ? "les" : "le"} ranger.</p>
    ${accNone().sort(jSort).slice(0, 5).map((t) => `<div class="pr-a"><span><b>${esc(t.marche)}${t.sens ? ` · ${esc(t.sens)}` : ""}</b><small>${dateFr(t.date)}${t.hEntree ? ` · ${esc(t.hEntree)}` : ""}</small></span><strong class="${jCol(t.r) === "g" ? "pos" : jCol(t.r) === "l" ? "neg" : ""}">${jR(t.r)}</strong>${accPick(t.id)}</div>`).join("")}
    ${none > 1 ? `<div class="actions">${COMPTES.map((c) => `<button class="btn ghost" data-accset="${c}">Tout en ${c.toLowerCase()}</button>`).join("")}</div>` : ""}</section>` : ""}`;
}
/* démo ou réel en un geste, pour un seul trade */
const accPick = (id) => `<div class="seg" role="group" aria-label="Compte de ce trade">${["Démo", "Réel"].map((c) => `<button type="button" data-accone="${c}" data-id="${esc(id)}">${c}</button>`).join("")}</div>`;
function bindAcc(view) {
  view.querySelectorAll("[data-acc]").forEach((b) => b.addEventListener("click", () => { DB.set("compte", b.dataset.acc); render(); }));
  view.querySelectorAll("[data-accone]").forEach((b) => b.addEventListener("click", () => {
    const c = b.dataset.accone, y = window.scrollY;
    setTrades(getTrades().map((t) => (t.id === b.dataset.id ? { ...t, compte: c, _t: Date.now() } : t)));
    toast(`Rangé en ${c.toLowerCase()}.`); render(); window.scrollTo(0, y);
  }));
  view.querySelectorAll("[data-accset]").forEach((b) => b.addEventListener("click", () => {
    const c = b.dataset.accset, n = accNone().length;
    if (n > 1 && !confirm(`Classer ces ${n} trades dans le compte ${c.toLowerCase()} ?`)) return;
    setTrades(getTrades().map((t) => (COMPTES.includes(t.compte) ? t : { ...t, compte: c, _t: Date.now() })));
    toast(`Classé dans le compte ${c.toLowerCase()}.`); render();
  }));
}

/* règle du plan : 1 à 2 trades par jour, après 1 perte il reste 1 trade, 2 pertes = journée fermée.
   Elle se compte par compte : la démo ne ferme pas la journée du réel. Un trade sans compte compte pour les deux. */
const ruleAcc = () => (accView() === "Démo" ? "Démo" : "Réel");
function dayRule(date = isoToday(), acc = ruleAcc()) {
  const t = getTrades().filter((x) => x.date === date && (x.compte === acc || !COMPTES.includes(x.compte)));
  const losses = t.filter((x) => x.r < 0).length, open = prOpen().filter((p) => prDay(p.t0) === date).length, n = t.length + open; // une position prise compte dès l'entrée
  let k = "ok", msg;
  const left = PLAN.trades - n;
  if (losses >= PLAN.losses) { k = "stop"; msg = `${rN(PLAN.losses, "perte")} aujourd'hui : journée fermée. On revient demain.`; }
  else if (left <= 0) { k = "stop"; msg = `${rN(n, "trade")} pris aujourd'hui : c'est ton maximum.`; }
  else if (losses && !open) { k = "warn"; msg = `${rN(losses, "perte")} aujourd'hui : il te reste ${rN(left, "trade")}, pas de revanche.`; }
  else if (n) { k = "warn"; msg = `${rN(n, "trade")} pris aujourd'hui : il t'en reste ${left} au maximum.`; }
  else msg = `Aucun trade aujourd'hui : ${rN(PLAN.trades, "trade")} maximum.`;
  return { k, msg: `Compte ${acc.toLowerCase()} · ${msg}`, n, losses, acc };
}
/* étapes cochées d'office quand la journée de ce compte est fermée, ou quand le jour est à éviter */
function forcedFor(acc) {
  const dr = dayRule(isoToday(), acc), bad = typeof dayQuality === "function" && dayQuality(isoToday()).k === "bad";
  const f = [].concat(dr.k === "stop" ? ["Au-delà du maximum du jour"] : [], dr.k === "stop" && dr.losses ? ["Revanche après une perte"] : [], bad ? ["Jour à éviter"] : []);
  return f.length ? f : null;
}

/* ouvre le formulaire d'un nouveau trade ; si la journée est fermée, le trade est d'office noté hors plan */
function openNewTrade() {
  const dr = dayRule();
  const dq = typeof dayQuality === "function" ? dayQuality(isoToday()) : { k: "ok", reasons: [] };
  J.forced = null;
  if (dr.k === "stop" || dq.k === "bad") {
    const why = [dr.k === "stop" ? dr.msg : "", dq.k === "bad" ? "Jour à éviter : " + dq.reasons.filter((r) => r.k === "bad").map((r) => r.t).join(" ") : ""].filter(Boolean).join("\n");
    if (!confirm(`${why}\n\nSi tu as quand même pris un trade, note-le honnêtement : il sera enregistré comme hors plan. Continuer ?`)) return false;
    J.forced = forcedFor(dr.acc);
  }
  J.view = "edit"; J.editId = null; J.pending = {}; J.draft = null; J.back = "list"; J.live = null;
  if (location.hash !== "#journal") location.hash = "#journal"; else render();
  window.scrollTo(0, 0);
  return true;
}

const jCol = (r) => (r > 0 ? "g" : r < 0 ? "l" : "z");
const jR = (r) => (r === 0 ? "BE" : fmtR(r));
const jSort = (a, b) => (b.date + (b.hEntree || "")).localeCompare(a.date + (a.hEntree || ""));
const jSeq = (t) => [t.zoneTf && `${t.ob ? "OB" : "FVG"} ${t.zoneTf}`, t.conf && t.conf + (t.ltf ? ` en ${t.ltf}` : "")].filter(Boolean).join(" · ");
const jPl = (n) => `${n} trade${n > 1 ? "s" : ""}`;
const monthFr = (mo) => new Date(mo + "-15T12:00:00Z").toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
/* un trade dans une liste : la capture d'abord, puis l'essentiel */
function tradeRow(t) {
  const im = t.imgApres || t.imgAvant;
  return `<button type="button" class="card jt jt-${jCol(t.r) || "z"}" data-show="${esc(t.id)}"><span class="jt-i ${im ? "" : "no"}" ${im ? `data-thumb="${esc(im)}"` : ""}>${im ? "" : viBadge(t.marche)}</span>
    <span class="jt-m"><b>${esc(t.marche)}${t.sens ? ` · ${esc(t.sens)}` : ""}${t.favori ? ' <i title="Trade modèle">★</i>' : ""}</b><small>${[t.hEntree && esc(t.hEntree), tradeSes(t) && esc(tradeSes(t)), esc(jSeq(t))].filter(Boolean).join(" · ")}</small>${t.respect ? "" : '<small class="neg">Hors plan</small>'}</span>
    <span class="jt-r ${jCol(t.r)}"><b>${jR(t.r)}</b><small>${t.usd != null && t.usd !== "" ? fmtUSD(+t.usd) + " · " : ""}${t.compte ? esc(t.compte) : "compte ?"}</small></span></button>`;
}
/* les trades rangés par jour, avec le total de chaque jour */
function tradeDays(L) {
  const days = [...new Set(L.map((t) => t.date))];
  return days.map((d) => { const x = L.filter((t) => t.date === d), s = x.reduce((a, t) => a + (+t.r || 0), 0); return `<div class="jd"><div class="jd-h"><h3>${dateFr(d)}${d.slice(0, 4) === isoToday().slice(0, 4) ? "" : " " + d.slice(0, 4)}</h3>${x.length > 1 ? `<span>${jPl(x.length)} · ${s ? fmtR(s) : "0R"}</span>` : ""}</div>${x.map(tradeRow).join("")}</div>`; }).join("");
}
/* mon mois en une ligne : le total en R après chaque trade */
function jmLine(L) {
  if (L.length < 2) return "";
  let c = 0; const P = [0, ...L.slice().sort((a, b) => jSort(b, a)).map((t) => (c += +t.r || 0))], lo = Math.min(...P), k = Math.max(...P) - lo || 1, p = P.map((v, i) => `${((i / (P.length - 1)) * 100).toFixed(1)} ${(4 + (1 - (v - lo) / k) * 36).toFixed(1)}`), u = c >= 0 ? "u" : "d";
  return `<span class="vsp jm-l" role="img" aria-label="Évolution du mois, de 0R à ${c ? fmtR(c) : "0R"}"><svg class="${u}" viewBox="0 0 100 44" preserveAspectRatio="none"><path class="a" d="M${p.join("L")}L100 44L0 44Z"/><path class="l" d="M${p.join("L")}"/></svg></span>`;
}
/* le mois en un coup d'œil : le résultat de chaque jour */
function monthCal(all) {
  const mo = J.month, [y, m] = mo.split("-").map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(), lead = (weekdayOf(mo + "-01") + 6) % 7, today = isoToday();
  const cell = (i) => {
    const d = `${mo}-${String(i).padStart(2, "0")}`, x = all.filter((t) => t.date === d), s = x.reduce((a, t) => a + (+t.r || 0), 0), r = Math.round(s * 100) / 100;
    if (!x.length) return `<span class="${d === today ? "td" : ""}"><em>${i}</em></span>`;
    return `<button type="button" data-day="${d}" class="${jCol(r)} ${d === today ? "td" : ""} ${J.day === d ? "on" : ""}" aria-pressed="${J.day === d}" aria-label="${dateFr(d)} : ${jPl(x.length)}, ${r ? fmtR(r) : "0R"}"><em>${i}</em><b>${r ? fmtR(r) : "0R"}</b><small>${jPl(x.length)}</small></button>`;
  };
  return `<div class="jc"><div class="jc-w" aria-hidden="true">${["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((d) => `<i>${d}</i>`).join("")}</div><div class="jc-g">${"<span class='o'></span>".repeat(lead)}${Array.from({ length: n }, (_, i) => cell(i + 1)).join("")}</div></div>`;
}
const monthNav = (print) => `<div class="jn"><button type="button" class="btn ghost" data-month="-1" aria-label="Mois précédent">←</button><h2>${monthFr(J.month)}</h2><button type="button" class="btn ghost" data-month="1" aria-label="Mois suivant">→</button>${print ? '<button type="button" class="btn ghost noprint" data-act="print">Imprimer / PDF</button>' : ""}</div>`;

/* le mois ouvert : celui que j'ai choisi, sinon le mois en cours. Tant qu'il est vide, mon dernier mois noté : un nouveau mois ne fait pas croire que tout a disparu */
function jMonth() {
  if (J.pick) return;
  const now = isoToday().slice(0, 7), L = accTrades().map((t) => t.date.slice(0, 7)).filter((m) => m <= now).sort(), mo = L.length ? L[L.length - 1] : now;
  if (mo !== J.month) { J.month = mo; J.day = null; }
}
const jNew = () => { const now = isoToday().slice(0, 7); return !J.pick && J.month < now ? `<p class="note jn-n">Pas encore de trade en ${monthFr(now)}. Voici ${monthFr(J.month)}, ton dernier mois noté.</p>` : ""; };

const SUBS = [["list", "Mes trades"], ["week", "Revue de la semaine"], ["month", "Revue du mois"], ["lib", "Mes modèles"]];
const J_RES = [["tous", "Tous", () => true], ["g", "Gagnants", (t) => t.r > 0], ["l", "Perdants", (t) => t.r < 0], ["hp", "Hors plan", (t) => !t.respect]];
function pageJournal() {
  jMonth();
  if (J.view === "edit") return pageEdit();
  if (J.view === "show") { const t = getTrades().find((x) => x.id === J.editId); if (t) return pageTrade(t); J.view = "list"; }
  const head = pageHead("Journal", "Mon journal", "Chaque trade, noté honnêtement.", `<button class="btn red" data-act="new">Nouveau trade</button>`) + accBar();
  const seg = `<div class="jtabs noprint" role="group" aria-label="Partie du journal">${SUBS.map(([k, l]) => `<button type="button" data-view="${k}" class="${J.view === k ? "on" : ""}" aria-pressed="${J.view === k}">${l}</button>`).join("")}</div>`;
  if (J.view === "week") return head + seg + pageWeek();
  if (J.view === "month") return head + seg + pageMonth();
  if (J.view === "lib") return head + seg + pageLib();

  const all = accTrades().sort(jSort), dr = dayRule(), inM = all.filter((t) => t.date.startsWith(J.month)), s = summarize(inM);
  const base = J.scope === "all" ? all : inM, mks = MARKETS.filter((m) => base.some((t) => t.marche === m));
  if (J.filter !== "tous" && !mks.includes(J.filter)) J.filter = "tous";
  const L = base.filter((t) => (!J.day || J.scope === "all" || t.date === J.day) && (J.filter === "tous" || t.marche === J.filter)).filter(J_RES.find((r) => r[0] === J.res)[2]), show = L.slice(0, J.more), last = all[0];
  const chip = (attr, k, l, on) => `<button type="button" data-${attr}="${esc(k)}" class="${on ? "on" : ""}" aria-pressed="${on}">${esc(l)}</button>`;
  return head + seg + prJournal() + `
  <section class="card jm"><div>${monthNav()}${jNew()}${monthCal(all)}</div>
    <div class="jm-s"><small>Résultat du mois</small><strong class="${s.n ? jCol(s.totR) : ""}">${s.totR ? fmtR(s.totR) : "0R"}</strong>
      <p class="jm-n">${jPl(s.n)}</p>${jmLine(inM)}<div class="jm-k">${viPct(s.n ? s.wr : null, "gagnants")}${viPct(s.n ? s.disc : null, "plan respecté", "w")}</div><dl>${s.hasUSD && accView() !== "Tous" ? `<div><dt>Montant</dt><dd>${fmtUSD(s.totUSD)}</dd></div>` : ""}</dl>
      <div class="jm-t ${dr.k}"><b>Aujourd'hui <span class="jm-d" role="img" aria-label="${dr.n} sur ${PLAN.trades}">${Array.from({ length: Math.max(PLAN.trades, dr.n) }, (_, i) => `<i class="${i < dr.n ? "on" : ""}"></i>`).join("")}</span></b><p>${dr.msg.replace(/^Compte (réel|démo) · /, "")} <span class="note">Compte ${dr.acc.toLowerCase()}.</span></p></div></div></section>
  ${all.length ? `<div class="jf"><div class="st-by" role="group" aria-label="Période">${chip("scope", "month", J.day && J.scope !== "all" ? dateFr(J.day) + " ✕" : monthFr(J.month), J.scope !== "all")}${chip("scope", "all", "Tous les mois", J.scope === "all")}</div>
    <div class="st-by" role="group" aria-label="Résultat">${J_RES.map(([k, l]) => chip("res", k, l, J.res === k)).join("")}</div>
    ${mks.length > 1 ? `<div class="st-by" role="group" aria-label="Marché">${chip("filter", "tous", "Tous les marchés", J.filter === "tous")}${mks.map((m) => chip("filter", m, m, J.filter === m)).join("")}</div>` : ""}</div>` : ""}
  ${show.length ? tradeDays(show) + (L.length > show.length ? `<div class="actions"><button class="btn ghost" data-act="more">Voir plus (${L.length - show.length})</button></div>` : "")
    : all.length ? `<div class="card empty"><h2>Aucun trade ici</h2><p>${J.res === "tous" && J.filter === "tous" ? `Rien de noté en ${monthFr(J.month)}.` : "Aucun trade ne correspond à ces choix."}</p><button class="btn" data-act="last">Voir mon dernier trade</button></div>`
    : `<div class="card empty"><h2>Aucun trade ${accView() === "Tous" ? "" : `en compte ${accView().toLowerCase()} `}pour l'instant</h2><p>Note ton premier trade. Tes résultats se calculeront tout seuls.</p></div>`}
  <section class="card jb noprint"><h2>Sauvegarde et appareils</h2><p class="note" id="saveInfo"></p><div class="actions"><button class="btn ghost" data-act="json">Tout sauvegarder</button><button class="btn ghost" data-act="csv">Exporter pour Excel</button><label class="btn ghost">Importer une sauvegarde<input type="file" accept="application/json,.json" data-act="import" hidden></label></div></section>
  <div id="phoneCard" class="noprint"></div>`;
}

/* ── un trade ouvert : on le relit avant de penser à le modifier ── */
const jOrder = () => accTrades().sort(jSort).map((t) => t.id);
function pageTrade(t) {
  const O = jOrder(), i = O.indexOf(t.id), prev = O[i + 1], next = i > 0 ? O[i - 1] : null, old = isOld(t), c = t.checklist;
  const row = (k, v, cls = "") => (v ? `<div><dt>${k}</dt><dd class="${cls}">${esc(v)}</dd></div>` : "");
  const shot = (id, l) => (id ? `<figure><button type="button" class="js-i" data-big="${esc(id)}" data-thumb="${esc(id)}" aria-label="Agrandir la capture ${l.toLowerCase()}"></button><figcaption>${l}</figcaption></figure>` : "");
  return `<div class="et-top"><button class="btn ghost" data-act="back">← Mon journal</button><div class="actions" style="margin:0"><button class="btn ghost" data-show="${esc(prev || "")}" ${prev ? "" : "disabled"} aria-label="Trade précédent">←</button><button class="btn ghost" data-show="${esc(next || "")}" ${next ? "" : "disabled"} aria-label="Trade suivant">→</button><button class="btn" data-edit="${esc(t.id)}">Modifier</button></div></div>
  <section class="card js"><div class="js-h"><div><small>${dateFr(t.date)}${t.hEntree ? ` · ${esc(t.hEntree)}${t.hSortie ? " à " + esc(t.hSortie) : ""}` : ""}</small><h1>${esc(t.marche)}${t.sens ? ` · ${esc(t.sens)}` : ""}</h1><p>${t.compte ? `Compte ${esc(t.compte.toLowerCase())}` : "Compte à préciser"}${t.favori ? " · ★ trade modèle" : ""}</p></div>
      <div class="js-r ${jCol(t.r)}"><strong>${jR(t.r)}</strong>${t.usd != null && t.usd !== "" ? `<span>${fmtUSD(+t.usd)}</span>` : ""}</div></div>
    ${t.imgAvant || t.imgApres ? `<div class="js-g ${t.imgAvant && t.imgApres ? "" : "one"}">${shot(t.imgAvant, "Avant")}${shot(t.imgApres, "Après")}</div>` : `<div class="js-n"><p>Pas de capture. Sans image, c'est dur de se relire plus tard.</p><button class="btn" data-edit="${esc(t.id)}">Ajouter une capture</button></div>`}${prNote(t)}</section>
  <div class="et-w"><div class="et-l">
    <section class="card"><h2>Ce que j'ai noté</h2><p class="js-x">${t.note ? esc(t.note) : "Aucune note."}</p>${t.favori && t.modele ? `<h3>Pourquoi c'est un modèle</h3><p class="js-x">${esc(t.modele)}</p>` : ""}</section>
  </div><div class="et-l">
    <section class="card"><h2>${t.respect ? "J'ai respecté mon plan" : "Hors plan"}</h2>${t.respect ? "" : `<ul class="js-m">${(t.manque || []).map((m) => `<li>${esc(m)}</li>`).join("")}</ul>`}
      <dl class="js-d">${row("Session", tradeSes(t))}${row("Zone", t.zoneTf && (t.ob ? "OB " : "FVG ") + t.zoneTf)}${old ? row("Ancien modèle", t.modeleStrat) + row("Dans l'OTE", t.fvgOte && "Oui") + row("Golden zone", t.golden && "Oui") : row("Bon côté du Fibonacci", t.fib === false ? "Non" : t.fib ? "Oui" : "", t.fib === false ? "neg" : "")}${row("Confirmation", t.conf)}${row("Clôture en", t.ltf)}${row("Setup", t.setup)}${c && c.n ? row("Checklist", `${c.n} sur ${c.total}${c.blocked ? ", une case bloquée" : ""}`) : ""}${row("Avant d'entrer", t.emoAvant)}${row("Après la sortie", t.emoApres)}</dl></section>
  </div></div>`;
}

const forcedHtml = (f) => `<div class="verdict stop" style="margin-bottom:16px"><div class="vi">${svg("stop")}</div><div><div class="vt">${f.includes("Au-delà du maximum du jour") ? "Journée fermée" : "Jour à éviter"}</div><div class="vs">Ce trade est noté hors plan. Merci d'être honnête avec ton journal : c'est comme ça qu'on progresse.</div></div></div>`;
/* ce que ma page Journée dit déjà de ce marché, pour ne pas le remplir deux fois */
function jFromPrep(m, date) {
  const p = (typeof getPrep === "function" && getPrep(date, m)) || {}, o = {};
  if (/Hauss|Baiss/.test(p.fvgDir || "")) o.sens = /Hauss/.test(p.fvgDir) ? "Achat" : "Vente";
  if (["H4", "H1"].includes(p.zoneTf)) o.zoneTf = p.zoneTf;
  if (CONFS.includes(p.conf)) o.conf = p.conf;
  return o;
}
/* tout ce qui est écrit dans le formulaire */
function jRead(form, old) {
  const fd = new FormData(form), g = (k) => fd.get(k) || "", num = (k) => { const x = parseFloat(String(g(k)).replace(",", ".")); return isNaN(x) ? null : x; }, respect = fd.get("respect") !== "Non";
  return { date: g("date") || isoToday(), compte: g("compte"), marche: g("marche"), sens: g("sens"), hEntree: g("hEntree"), hSortie: g("hSortie"), setup: g("setup") || "Standard", zoneTf: g("zoneTf"),
    ...(old ? { modeleStrat: g("modeleStrat"), fvgOte: g("fvgOte") === "Oui", golden: g("golden") === "Oui" } : { strat: "3.0", fib: g("fib") !== "Non", conf: g("conf"), ltf: g("ltf") }),
    r: num("r"), usd: num("usd"), respect, manque: respect ? [] : fd.getAll("manque"), note: g("note"), emoAvant: g("emoAvant"), emoApres: g("emoApres"), favori: !!fd.get("favori"), modele: g("modele") };
}
/* ce que les réponses montrent déjà : l'application le signale, toi tu décides */
function jDoubt(v) {
  const o = [];
  if (v.hEntree && tradeSes(v) === "Hors session" && !/^V\d/.test(v.marche)) o.push(["Hors session", `${v.hEntree}, c'est hors de mes sessions.`]);
  if (v.strat === "3.0" && v.fib === false) o.push(["FVG du mauvais côté du Fibonacci", "La FVG n'était pas du bon côté du Fibonacci."]);
  return o.filter(([m]) => !(v.manque || []).includes(m));
}
const jDoubtHtml = (v) => { const d = jDoubt(v); return d.length ? `<div class="je-w"><p>${d.map((x) => esc(x[1])).join(" ")}</p><button type="button" class="btn" data-doubt>Noter hors plan</button></div>` : ""; };
function pageEdit() {
  const t = J.editId ? getTrades().find((x) => x.id === J.editId) : null;
  const forced = !t && J.forced;
  const old = !!t && isOld(t); // un ancien trade garde ses champs d'origine
  const m0 = MARKETS.includes(CL.marche) ? CL.marche : MARKETS[0], pre = t ? {} : jFromPrep(m0, isoToday());
  const v = J.draft && J.draft.k === (J.editId || "new") ? J.draft.v : t || { compte: accView() === "Tous" ? "" : accView(), strat: "3.0", conf: CONFS.includes(CL.modele) ? CL.modele : "", ltf: "", fib: true, date: isoToday(), marche: m0, sens: "", hEntree: "", hSortie: "", setup: "Standard", zoneTf: "", r: null, usd: null, respect: !forced, manque: forced || [], note: "", emoAvant: "", emoApres: "", favori: false, modele: "", ...pre };
  const radios = (name, opts, cur) => `<div class="seg wrap">${withCur(opts, cur).map((o) => `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>`;
  const yn = (name, cur) => radios(name, ["Oui", "Non"], cur ? "Oui" : "Non"), step = (n, l) => `<h2 class="je-h"><i>${n}</i>${l}</h2>`;
  const ck = !t && nChecked() ? `<p class="note">Ma checklist (${nChecked()} sur ${TOTAL}${CL.blocked ? ", une case bloquée" : ""}) sera rattachée à ce trade, puis remise à zéro.</p>` : "";
  return `
  <div class="et-top"><button type="button" class="btn ghost" data-act="cancel">← ${t ? "Retour au trade" : "Mon journal"}</button>${t ? '<button type="button" class="btn ghost danger" data-act="delete">Supprimer ce trade</button>' : ""}</div>
  <div class="page-head"><div><h1>${t ? "Modifier le trade" : "Nouveau trade"}</h1></div></div>
  <div id="forcedBox">${forced ? forcedHtml(forced) : ""}</div>
  <form class="je" id="jform" autocomplete="off" novalidate>
    <section class="card">${step(1, "Mon trade")}
      <div class="fields">
        <div class="field"><span>Compte</span>${radios("compte", COMPTES, v.compte)}</div>
        <div class="field"><span>Marché</span>${radios("marche", MARKETS, v.marche)}</div>
        <div class="field"><span>Sens</span>${radios("sens", ["Achat", "Vente"], v.sens)}</div>
        <div class="row3 je-3"><label class="field"><span>Date</span><input type="date" name="date" value="${esc(v.date)}"></label>
          <label class="field"><span>Entrée</span><input type="time" name="hEntree" value="${esc(v.hEntree)}"></label>
          <label class="field"><span>Sortie</span><input type="time" name="hSortie" value="${esc(v.hSortie)}"></label></div>
      </div>
      ${step(2, "Ma séquence")}<p class="note" id="jPre" ${Object.keys(pre).length && !J.draft ? "" : "hidden"}>Repris de ma page Journée. Corrige si besoin.</p>
      <div class="fields">
        <div class="row2 je-2"><div class="field"><span>Ma ${zMot()}</span>${radios("zoneTf", old ? ["Daily", "H4", "H1"] : ["H4", "H1"], v.zoneTf)}</div>
        ${old ? `<div class="field"><span>Ancien modèle</span>${radios("modeleStrat", ["1.0", "1.1"], v.modeleStrat)}</div>
        <div class="field"><span>FVG en OTE</span>${yn("fvgOte", v.fvgOte)}</div><div class="field"><span>Golden zone</span>${yn("golden", v.golden)}</div>`
    : `<div class="field"><span>Bon côté du Fibonacci</span>${yn("fib", v.fib !== false)}</div>
        <div class="field"><span>Confirmation</span>${radios("conf", CONFS, v.conf)}</div><div class="field"><span>Clôture en</span>${radios("ltf", ["M30", "M15"], v.ltf)}</div>`}</div>
        <div class="field"><span>J'ai respecté mon plan</span>${yn("respect", v.respect)}</div>
        <div id="jDoubt">${jDoubtHtml(v)}</div>
        <div class="field motifs ${v.respect ? "hide" : ""}"><span>Ce qui a manqué</span>
          <div class="chips">${[...MOTIFS, ...(v.manque || []).filter((m) => !MOTIFS.includes(m))].map((m) => `<label class="chip-ck"><input type="checkbox" name="manque" value="${esc(m)}" ${(v.manque || []).includes(m) ? "checked" : ""}><span>${esc(m)}</span></label>`).join("")}</div></div>
      </div></section>
    <section class="card">${step(3, "Mon résultat")}
      <div class="fields">
        <div class="field"><span>Résultat en R</span><div class="et-q je-r" role="group">${[["-1", "−1R"], ["0", "BE"], ...[...new Set([1, 1.5, 2, PLAN.tp, PLAN.max])].sort((a, b) => a - b).map((x) => [String(x), `+${rT(x)}`])].map(([val, l]) => `<button type="button" data-r="${val}" class="btn ${+val > 0 ? "g" : +val < 0 ? "l" : ""} ${v.r != null && +v.r === +val ? "on" : ""}" aria-pressed="${v.r != null && +v.r === +val}">${l}</button>`).join("")}</div></div>
        <div class="row2 je-2"><label class="field"><span>Autre valeur en R</span><input type="text" inputmode="text" name="r" value="${v.r == null ? "" : String(v.r).replace(".", ",")}" placeholder="ex. -0,5"></label>
          <label class="field"><span>Montant en $ (facultatif)</span><input type="text" inputmode="text" name="usd" value="${v.usd == null ? "" : esc(String(v.usd).replace(".", ","))}" placeholder="ex. 12,40 ou -6,20"></label></div>
        <div class="field"><span>Mes captures</span><div class="shots">${["avant", "apres"].map((k) => `<div class="je-s"><label class="shot"><input type="file" accept="image/*" data-file="${k}" hidden><div class="shot-img" id="shot-${k}"><span>${k === "avant" ? "Avant" : "Après"}<small>toucher pour ajouter</small></span></div></label><button type="button" class="icon-btn" data-undo="${k}" aria-label="Retirer la capture ${k === "avant" ? "avant" : "après"}" hidden>✕</button></div>`).join("")}</div><p class="note">Sur ordinateur, copie ton graphique dans TradingView, puis fais Ctrl + V ici.</p></div>
        <div class="field"><span>Avant d'entrer, j'étais</span>${radios("emoAvant", EMOS, v.emoAvant)}</div>
        <div class="field"><span>Après la sortie</span>${radios("emoApres", EMOS, v.emoApres)}</div>
        <div class="field"><span>Ma note</span><textarea name="note" rows="5" aria-label="Ma note" placeholder="Ce que j'ai vu, ce que j'ai ressenti, ce que je retiens">${esc(v.note)}</textarea>
          <div class="actions" style="margin:4px 0 0"><button type="button" class="btn" id="btnDict">${svg("mic", "ic")}<span>Dicter</span></button><span class="note" id="dictState"></span></div></div>
        <details ${v.favori || v.setup === "A+" ? "open" : ""}><summary>Facultatif</summary><div class="fields" style="margin-top:12px"><div class="field"><span>Setup</span>${radios("setup", ["A+", "Standard"], v.setup)}</div>
          <label class="chip-ck big"><input type="checkbox" name="favori" ${v.favori ? "checked" : ""}><span>★ Garder dans mes modèles</span></label>
          <label class="field modele ${v.favori ? "" : "hide"}"><span>Pourquoi c'est un modèle</span><textarea name="modele" rows="2" placeholder="ex. FVG H4 en premium, liquidité prise, IFVG M15 cassée en clôture">${esc(v.modele)}</textarea></label></div></details>
      </div></section>
    <div class="je-a"><button type="submit" class="btn red">${t ? "Enregistrer" : "Ajouter au journal"}</button>${ck}</div>
  </form>`;
}

/* ── revues ── */
function sumBlock(tw) {
  const s = summarize(tw);
  return `<section class="card jz"><div class="et-n"><div><strong class="${s.n ? jCol(s.totR) : ""}">${s.totR ? fmtR(s.totR) : "0R"}</strong><span>${jPl(s.n)}</span></div><div><strong>${s.n ? Math.round(s.wr * 100) + " %" : "–"}</strong><span>gagnants</span></div><div><strong>${s.n ? Math.round(s.disc * 100) + " %" : "–"}</strong><span>plan respecté</span></div></div></section>`;
}
const jDay = (iso, y) => new Date(iso + "T12:00:00Z").toLocaleDateString("fr-CA", { day: "numeric", month: "long", ...(y ? { year: "numeric" } : {}), timeZone: "UTC" });
function pageWeek() {
  const ws = J.week, we = addDays(ws, 6), tw = accTrades().filter((t) => t.date >= ws && t.date <= we).sort(jSort), rv = DB.get("reviews", {})[ws] || {};
  const off = tw.filter((t) => !t.respect), mot = {}; off.forEach((t) => (t.manque || []).forEach((m) => (mot[m] = (mot[m] || 0) + 1)));
  const top = Object.entries(mot).sort((a, b) => b[1] - a[1])[0];
  return `<div class="jn wide"><button class="btn ghost" data-week="-7" aria-label="Semaine précédente">←</button><h2>Du ${jDay(ws)} au ${jDay(we, 1)}</h2><button class="btn ghost" data-week="7" aria-label="Semaine suivante">→</button><button class="btn ghost noprint" data-act="print">Imprimer / PDF</button></div>
  ${sumBlock(tw)}
  <div class="et-w"><section class="card review"><h2>Ma revue</h2>${top ? `<p class="je-w">Ce qui revient cette semaine : <b>${esc(top[0])}</b>${top[1] > 1 ? `, ${top[1]} fois` : ""}.</p>` : ""}
      <div class="fields"><label class="field"><span>Ce qui a marché</span><textarea rows="3" data-rv="ok">${esc(rv.ok)}</textarea></label>
      <label class="field"><span>Ce que je corrige</span><textarea rows="3" data-rv="fix">${esc(rv.fix)}</textarea></label>
      <div class="field"><span>Le problème venait de</span><div class="seg wrap">${["Setup", "Risque", "Patience", "Rien à signaler"].map((o) => `<label class="seg-opt"><input type="radio" name="cause" value="${o}" ${rv.cause === o ? "checked" : ""}><span>${o}</span></label>`).join("")}</div></div>
      <label class="field"><span>Pourquoi, en une phrase</span><textarea rows="2" data-rv="why">${esc(rv.why)}</textarea></label></div>
      <p class="note" id="rvSaved">Enregistré automatiquement.</p></section>
    <section>${tw.length ? tradeDays(tw) : `<div class="card empty"><p>Aucun trade noté cette semaine.</p></div>`}</section></div>`;
}
function pageMonth() {
  const mo = J.month, tm = accTrades().filter((t) => t.date.startsWith(mo)).sort((a, b) => jSort(b, a)), rv = DB.get("monthReviews", {})[mo] || {};
  let c = 0; const pts = tm.map((t) => (c += +t.r || 0)), best = tm.filter((t) => t.r > 0).sort((a, b) => b.r - a.r).slice(0, 3), worst = tm.filter((t) => t.r < 0).sort((a, b) => a.r - b.r).slice(0, 3);
  return `${monthNav(true).replace('class="jn"', 'class="jn wide"')}
  ${sumBlock(tm)}
  <div class="et-w"><div class="et-l"><section class="card"><h2>Mon évolution</h2>${curve(pts, "R")}</section>
    <section class="card review"><h2>Ma revue du mois</h2><div class="fields"><label class="field"><span>Ce que je retiens</span><textarea rows="4" data-mv="retiens">${esc(rv.retiens)}</textarea></label>
      <label class="field"><span>Ce que je change le mois prochain</span><textarea rows="4" data-mv="change">${esc(rv.change)}</textarea></label></div><p class="note" id="mvSaved">Enregistré automatiquement.</p></section></div>
    <div><div class="jd"><div class="jd-h"><h3>Mes meilleurs trades</h3></div>${best.length ? best.map(tradeRow).join("") : `<p class="note">Aucun gain ce mois-ci.</p>`}</div>
      <div class="jd"><div class="jd-h"><h3>Mes pertes à revoir</h3></div>${worst.length ? worst.map(tradeRow).join("") : `<p class="note">Aucune perte ce mois-ci.</p>`}</div></div></div>`;
}
function pageLib() {
  const all = accTrades().filter((t) => t.favori).sort(jSort), F = [["tous", "Tous", () => true], ["A+", "A+", (t) => t.setup === "A+"], ["H4", "FVG H4", (t) => t.zoneTf === "H4"], ["H1", "FVG H1", (t) => t.zoneTf === "H1"], ...CONFS.map((c) => [c, c, (t) => t.conf === c])];
  const lib = all.filter((F.find((f) => f[0] === J.libSetup) || F[0])[2]);
  if (!all.length) return `<div class="card empty"><h2>Aucun modèle pour l'instant</h2><p>Quand un trade suit parfaitement ta stratégie, coche « ★ Garder dans mes modèles ». Tu retrouveras ici ses captures.</p></div>`;
  return `<p class="note" style="margin:0 0 12px">Mes meilleurs exemples. Je les relis avant de trader, pour reconnaître un vrai setup.</p>
  <div class="st-by" role="group" aria-label="Trier mes modèles">${F.map(([k, l, f]) => `<button type="button" data-lib="${k}" class="${J.libSetup === k ? "on" : ""}" aria-pressed="${J.libSetup === k}">${l} · ${all.filter(f).length}</button>`).join("")}</div>
  ${lib.length ? `<div class="jl">${lib.map((t) => { const im = t.imgAvant || t.imgApres; return `<button type="button" class="card et-c" data-show="${esc(t.id)}"><span class="et-i" ${im ? `data-thumb="${esc(im)}"` : ""}>${im ? "" : `<i>${svg("journal")}</i>`}</span><span class="et-x"><small>${[esc(jSeq(t)), dateFr(t.date)].filter(Boolean).join(" · ")}</small><b>${esc(t.marche)} · ${esc(t.sens || "")} · ${jR(t.r)}</b><span class="jl-w">${esc(t.modele || t.note || "")}</span></span></button>`; }).join("")}</div>` : `<p class="note">Aucun modèle dans cette catégorie.</p>`}`;
}

/* ── export / import ── */
function toCSV() {
  const cols = ["Date", "Marché", "Sens", "Heure entrée", "Heure sortie", "Setup", "Zone", "FVG en OTE", "Golden zone", "Résultat R", "Montant $", "Séquence respectée", "Étapes manquées", "Checklist", "Émotion avant", "Émotion après", "Modèle", "Note", "Stratégie", "Session", "Confirmation", "Unité de cassure", "Bon côté du Fibonacci", "Compte"];
  const q = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
  const rows = getTrades().sort((a, b) => a.date.localeCompare(b.date)).map((t) => [t.date, t.marche, t.sens, t.hEntree, t.hSortie, t.setup, t.zoneTf, t.fvgOte ? "oui" : "non", t.golden ? "oui" : "non", String(t.r).replace(".", ","), t.usd === "" || t.usd == null ? "" : String(t.usd).replace(".", ","), t.respect ? "oui" : "non", (t.manque || []).join(" / "), t.checklist ? `${t.checklist.n}/${t.checklist.total}` : "", t.emoAvant, t.emoApres, t.favori ? "oui" : "non", t.note, isOld(t) ? t.modeleStrat || "ancienne" : t.strat, tradeSes(t), t.conf, t.ltf, isOld(t) ? "" : t.fib ? "oui" : "non", t.compte].map(q).join(";"));
  return "﻿" + [cols.map(q).join(";"), ...rows].join("\r\n");
}
async function exportAll() {
  const keys = ["trades", "reviews", "monthReviews", "weeks", "prep", "events", "csv", "valid", "contracts", "riskDays", "checklists", "etudes", "acad", "train"];
  const data = { app: "Juv Trading", version: 2, exporte: new Date().toISOString(), images: await IMG.all().catch(() => ({})) };
  keys.forEach((k) => (data[k] = DB.get(k, null)));
  download(`juv-trading-sauvegarde-${isoToday()}.json`, JSON.stringify(data), "application/json");
  DB.set("lastExport", Date.now());
}
async function importAll(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { toast("Fichier illisible : ce n'est pas une sauvegarde Juv Trading."); return; }
  if (data && !data.trades && data.app === "Juv Trading") data.trades = [];
  if (!data || !Array.isArray(data.trades)) { toast("Ce fichier n'est pas une sauvegarde Juv Trading."); return; }
  if (!confirm(`Importer cette sauvegarde (${data.trades.length} trade(s), ${Object.keys(data.weeks || {}).length} semaine(s) préparée(s)) ? Les trades déjà présents avec le même identifiant seront remplacés, les autres sont gardés.`)) return;
  const map = new Map(getTrades().map((t) => [t.id, t]));
  data.trades.forEach((t) => map.set(t.id, t));
  setTrades([...map.values()]);
  if (data.weeks) { const all = DB.get("weeks", {}); Object.entries(data.weeks).forEach(([w, v]) => (all[w] = Object.assign(all[w] || {}, v))); DB.set("weeks", all); }
  if (Array.isArray(data.riskDays)) { const rm = new Map(DB.get("riskDays", []).map((d) => [d.id, d])); data.riskDays.forEach((d) => rm.set(d.id, d)); DB.set("riskDays", [...rm.values()]); }
  ["reviews", "monthReviews", "prep", "valid", "contracts", "csv"].forEach((k) => { if (data[k]) DB.set(k, Object.assign(DB.get(k, {}), data[k])); });
  if (Array.isArray(data.checklists)) { const cm = new Map(getFiches().map((c) => [c.id, c])); data.checklists.forEach((c) => cm.set(c.id, c)); DB.set("checklists", [...cm.values()]); }
  if (Array.isArray(data.etudes)) { const sm = new Map(getEtudes().map((e) => [e.id, e])); data.etudes.forEach((e) => sm.set(e.id, newer(e, sm.get(e.id)))); DB.set("etudes", [...sm.values()]); }
  ["acad", "train"].forEach((k) => { if (Array.isArray(data[k])) { const m = new Map(DB.get(k, []).map((x) => [x.id, x])); data[k].forEach((x) => m.set(x.id, newer(x, m.get(x.id)))); DB.set(k, [...m.values()]); } });
  if (Array.isArray(data.events)) { const em = new Map(DB.get("events", []).map((e) => [e.id, e])); data.events.forEach((e) => em.set(e.id, e)); DB.set("events", [...em.values()]); }
  for (const [k, v] of Object.entries(data.images || {})) await IMG.put(k, v).catch(() => {});
  toast("Sauvegarde importée.");
  render();
}

/* ── dictée vocale (Chrome / Edge) ── */
let REC = null;
function toggleDict(ta, stateEl, btn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { stateEl.textContent = "La dictée n'est pas disponible dans ce navigateur (utilise Chrome ou Edge)."; return; }
  if (REC) { REC.stop(); return; }
  REC = new SR();
  REC.lang = "fr-CA"; REC.continuous = true; REC.interimResults = false;
  REC.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) {
      const txt = e.results[i][0].transcript.trim();
      ta.value = (ta.value && !/\s$/.test(ta.value) ? ta.value + " " : ta.value) + txt;
    }
  };
  REC.onstart = () => { btn.classList.add("rec"); stateEl.textContent = "J'écoute… parle normalement, clique à nouveau pour arrêter."; };
  REC.onerror = (e) => { stateEl.textContent = e.error === "not-allowed" ? "Micro refusé : autorise le micro pour cette page." : "Dictée interrompue (" + e.error + ")."; };
  REC.onend = () => { btn.classList.remove("rec"); if (!/refusé|interrompue/.test(stateEl.textContent)) stateEl.textContent = ""; REC = null; };
  REC.start();
}

function showThumb(el, id) {
  if (!id) return;
  IMG.get(id).then((src) => { if (src) { el.style.backgroundImage = `url("${src}")`; el.classList.add("has"); } }).catch(() => {});
}

async function saveInfo(el) {
  if (!el) return;
  const box = document.getElementById("phoneCard");
  if (!SERVED) {
    const le = DB.get("lastExport", 0), d = le ? Math.floor((Date.now() - le) / 86400000) : null, on = typeof syncOn === "function" && syncOn();
    el.innerHTML = mbIs() ? `Enregistré dans mon compte : <span id="mbState">${mbLabel()}</span>.` : on ? `Synchronisation : ${syncLabel()}.` : `Tes données restent dans ce navigateur. ${d == null ? "<b style='color:var(--warn)'>Aucune sauvegarde exportée pour l'instant.</b>" : d > 7 ? `<b style='color:var(--warn)'>Dernière sauvegarde il y a ${d} jours.</b>` : `Dernière sauvegarde il y a ${d} jour${d > 1 ? "s" : ""}.`}`;
    if (box && mbIs()) { box.innerHTML = mbCard(); mbBind(box.firstElementChild); } else if (box && typeof syncCard === "function") { box.innerHTML = syncCard(); bindSync(box); }
    return;
  }
  try {
    const i = await (await fetch("/api/info")).json();
    el.innerHTML = `${SYNC.ok === false ? "<b style='color:var(--red2)'>Serveur local injoignable : les dernières modifications restent dans ce navigateur.</b> " : ""}Version ordinateur : données dans le dossier du projet (donnees/). Copie hebdomadaire : ${i.backup ? "dernière le " + i.backup : "la première sera faite à ta prochaine modification"}.${i.lan && i.urls.length ? ` <b>Sur ton téléphone (même Wi-Fi) :</b> ${i.urls.map((u) => `<span class="chip">${esc(u)}</span>`).join(" ")}${i.code ? ` Code à taper une fois : <b>${esc(i.code)}</b>` : ""}` : ""}`;
    if (syncOn()) el.innerHTML += ` Synchronisation : <span id="syncState">${syncLabel()}</span>.`;
    if (box) { box.innerHTML = syncable() ? syncCard() : ""; if (syncable()) bindSync(box); }
  } catch (e) { el.textContent = ""; }
}

BINDS.journal = (view) => {
  bindAcc(view);
  view.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { J.view = b.dataset.view; render(); }));
  const stay = () => { const y = window.scrollY; render(); window.scrollTo(0, y); }, on = (k, f) => view.querySelectorAll(`[data-${k}]`).forEach((b) => b.addEventListener("click", () => f(b.dataset[k])));
  on("filter", (v) => { J.filter = v; stay(); }); on("res", (v) => { J.res = v; stay(); });
  on("scope", (v) => { J.scope = v; J.day = null; J.more = 40; stay(); }); on("day", (v) => { J.day = J.day === v ? null : v; J.scope = "month"; stay(); });
  on("show", (v) => { if (J.view !== "show") { J.back = J.view; J.y = window.scrollY; } J.view = "show"; J.editId = v; render(); window.scrollTo(0, 0); });
  on("edit", (v) => { J.view = "edit"; J.editId = v; J.pending = {}; J.draft = null; J.forced = null; render(); window.scrollTo(0, 0); });
  on("big", async (v) => { const x = await IMG.get(v); if (x) etZoom(x); });
  view.querySelectorAll("[data-lib]").forEach((b) => b.addEventListener("click", () => { J.libSetup = b.dataset.lib; render(); }));
  view.querySelectorAll("[data-thumb]").forEach((el) => showThumb(el, el.dataset.thumb));
  const act = (a) => view.querySelector(`[data-act="${a}"]`);
  act("back") && act("back").addEventListener("click", () => { J.view = J.back || "list"; J.editId = null; render(); window.scrollTo(0, J.y || 0); });
  act("more") && act("more").addEventListener("click", () => { J.more += 40; stay(); });
  act("last") && act("last").addEventListener("click", () => { const l = accTrades().sort(jSort)[0]; J.month = l.date.slice(0, 7); J.pick = true; J.day = null; J.scope = "month"; J.res = J.filter = "tous"; stay(); });
  act("new") && act("new").addEventListener("click", openNewTrade);
  act("csv") && act("csv").addEventListener("click", () => { download(`juv-journal-${isoToday()}.csv`, toCSV(), "text/csv"); });
  act("json") && act("json").addEventListener("click", exportAll);
  act("import") && act("import").addEventListener("change", (e) => { if (e.target.files[0]) importAll(e.target.files[0]); });
  act("print") && act("print").addEventListener("click", () => window.print());
  view.querySelectorAll("[data-week]").forEach((b) => b.addEventListener("click", () => { J.week = addDays(J.week, +b.dataset.week); render(); }));
  view.querySelectorAll("[data-month]").forEach((b) => b.addEventListener("click", () => {
    const [y, m] = J.month.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + +b.dataset.month, 1));
    J.month = d.toISOString().slice(0, 7); J.pick = true; J.day = null; J.scope = "month"; stay();
  }));
  saveInfo(view.querySelector("#saveInfo"));

  // revues : sauvegarde automatique
  const saveRv = () => {
    const all = DB.get("reviews", {}), rv = all[J.week] || {};
    view.querySelectorAll("[data-rv]").forEach((ta) => { rv[ta.dataset.rv] = ta.value; });
    const c = view.querySelector('input[name="cause"]:checked'); rv.cause = c ? c.value : "";
    all[J.week] = rv; DB.set("reviews", all);
    const s = view.querySelector("#rvSaved"); if (s) s.textContent = "Enregistré ✓";
  };
  view.querySelectorAll("[data-rv], input[name='cause']").forEach((el) => el.addEventListener(el.tagName === "TEXTAREA" ? "input" : "change", saveRv));
  view.querySelectorAll("[data-mv]").forEach((el) => el.addEventListener("input", () => {
    const all = DB.get("monthReviews", {}), rv = all[J.month] || {};
    view.querySelectorAll("[data-mv]").forEach((ta) => { rv[ta.dataset.mv] = ta.value; });
    all[J.month] = rv; DB.set("monthReviews", all);
    view.querySelector("#mvSaved").textContent = "Enregistré ✓";
  }));

  const form = view.querySelector("#jform");
  if (!form) return;
  const t = J.editId ? getTrades().find((x) => x.id === J.editId) : null, old = !!t && isOld(t);
  ["avant", "apres"].forEach((k) => {
    const box = view.querySelector(`#shot-${k}`), key = "img" + (k === "avant" ? "Avant" : "Apres");
    const x = view.querySelector(`[data-undo="${k}"]`), has = J.pending[k] || (t && t[key] && J.pending[k] !== null);
    x.hidden = !has; x.addEventListener("click", () => { J.pending[k] = null; box.style.backgroundImage = ""; box.classList.remove("has"); x.hidden = true; });
    if (J.pending[k]) { box.style.backgroundImage = `url("${J.pending[k]}")`; box.classList.add("has"); }
    else if (has) showThumb(box, t[key]);
  });
  const addShot = async (k, f) => {
    try {
      const d = await fileToImage(f); J.pending[k] = d;
      const box = view.querySelector(`#shot-${k}`); if (!box || !form.isConnected) return;
      box.style.backgroundImage = `url("${d}")`; box.classList.add("has"); view.querySelector(`[data-undo="${k}"]`).hidden = false;
    } catch (e) { toast("Image illisible."); }
  };
  form.querySelectorAll("[data-file]").forEach((inp) => inp.addEventListener("change", () => { if (inp.files[0]) addShot(inp.dataset.file, inp.files[0]); inp.value = ""; }));
  // coller une capture (Ctrl + V) : elle va dans la première case vide
  const paste = (e) => {
    if (!form.isConnected) { document.removeEventListener("paste", paste); return; }
    const f = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => /^image\//.test(x.type)); if (!f) return;
    e.preventDefault(); const k = ["avant", "apres"].find((x) => !view.querySelector(`#shot-${x}`).classList.contains("has"));
    if (!k) { toast("Les deux captures sont déjà là. Retire-en une d'abord."); return; }
    addShot(k, f); toast(`Capture « ${k === "avant" ? "avant" : "après"} » ajoutée.`);
  };
  document.addEventListener("paste", paste);
  // brouillon : changer d'onglet n'efface pas ce qui est écrit
  const cur = () => ({ ...(t || {}), ...jRead(form, old) }), keep = () => { const v = cur(); J.draft = { k: J.editId || "new", v }; const d = view.querySelector("#jDoubt"), h = jDoubtHtml(v); if (d.innerHTML !== h) d.innerHTML = h; };
  form.addEventListener("input", keep); form.addEventListener("change", keep);
  const ta0 = form.note; let was = ta0.value; const tm = setInterval(() => { if (!form.isConnected) clearInterval(tm); else if (ta0.value !== was) { was = ta0.value; keep(); } }, 1000); // la dictée n'envoie pas d'événement
  view.querySelector("#jDoubt").addEventListener("click", (e) => {
    if (!e.target.closest("[data-doubt]")) return;
    const d = jDoubt(cur()).map((x) => x[0]); form.querySelector('input[name="respect"][value="Non"]').checked = true;
    form.querySelectorAll('input[name="manque"]').forEach((c) => { if (d.includes(c.value)) c.checked = true; });
    form.querySelector(".motifs").classList.remove("hide"); keep();
  });
  // nouveau trade : changer de marché reprend ce que dit la page Journée, sans écraser tes choix
  if (!t) { let got = J.draft ? {} : jFromPrep(cur().marche, isoToday()); form.querySelectorAll('input[name="marche"]').forEach((el) => el.addEventListener("change", () => {
    const n = jFromPrep(el.value, isoToday()), v = cur(); let used = 0;
    ["sens", "zoneTf", "conf"].forEach((k) => { if (v[k] && v[k] !== got[k]) return; form.querySelectorAll(`input[name="${k}"]`).forEach((i) => { i.checked = i.value === n[k]; }); if (n[k]) used++; });
    got = n; view.querySelector("#jPre").hidden = !used; keep();
  })); }
  form.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => {
    form.r.value = b.dataset.r.replace(".", ","); form.r.dispatchEvent(new Event("input", { bubbles: true }));
  }));
  form.r.addEventListener("input", () => { const n = parseFloat(form.r.value.replace(",", ".")); form.querySelectorAll("[data-r]").forEach((x) => { const y = n === +x.dataset.r; x.classList.toggle("on", y); x.setAttribute("aria-pressed", y); }); });
  form.querySelectorAll('input[name="respect"]').forEach((r) => r.addEventListener("change", () => {
    form.querySelector(".motifs").classList.toggle("hide", form.querySelector('input[name="respect"]:checked').value === "Oui");
  }));
  // nouveau trade : la règle du jour suit le compte choisi
  if (!t) form.querySelectorAll('input[name="compte"]').forEach((el) => el.addEventListener("change", () => {
    const was = J.forced || [], now = forcedFor(el.value) || [];
    if (was.join() === now.join()) return;
    J.forced = now.length ? now : null;
    view.querySelector("#forcedBox").innerHTML = now.length ? forcedHtml(now) : "";
    form.querySelectorAll('input[name="manque"]').forEach((c) => { if (now.includes(c.value)) c.checked = true; else if (was.includes(c.value)) c.checked = false; });
    const other = form.querySelectorAll('input[name="manque"]:checked').length > 0;
    form.querySelector(`input[name="respect"][value="${other ? "Non" : "Oui"}"]`).checked = true;
    form.querySelector(".motifs").classList.toggle("hide", !other);
  }));
  form.favori.addEventListener("change", () => form.querySelector(".modele").classList.toggle("hide", !form.favori.checked));
  view.querySelector("#btnDict").addEventListener("click", (e) => toggleDict(form.note, view.querySelector("#dictState"), e.currentTarget));
  act("cancel").addEventListener("click", () => { 
    if ((J.draft || Object.keys(J.pending).length) && !confirm(t ? "Quitter sans enregistrer tes changements ?" : "Quitter sans enregistrer ce trade ?")) return;
    if (REC) REC.stop(); J.view = t ? "show" : "list"; J.forced = null; J.draft = null; J.pending = {}; render(); window.scrollTo(0, 0); });
  act("delete") && act("delete").addEventListener("click", async () => {
    if (!confirm("Supprimer définitivement ce trade et ses captures ? Ce n'est pas réversible.")) return;
    setTrades(getTrades().filter((x) => x.id !== t.id));
    DB.set("tradesDel", [...DB.get("tradesDel", []), t.id].slice(-300)); // pour que la synchronisation l'efface aussi ailleurs
    if (t.imgAvant) await IMG.del(t.imgAvant).catch(() => {});
    if (t.imgApres) await IMG.del(t.imgApres).catch(() => {});
    J.view = "list"; J.draft = null; J.pending = {}; toast("Trade supprimé."); render(); window.scrollTo(0, 0);
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (REC) REC.stop();
    const v = jRead(form, old), miss = (m, sel) => { toast(m); const el = form.querySelector(sel); (el.closest(".field") || el).scrollIntoView({ block: "center" }); };
    if (!v.compte) return miss("Choisis le compte : réel ou démo.", '[name="compte"]');
    if (!v.marche) return miss("Choisis le marché.", '[name="marche"]');
    if (v.r == null) return miss("Indique le résultat en R.", '[name="r"]');
    if (form.usd.value.trim() && v.usd == null) return miss("Le montant en $ n'est pas un nombre.", '[name="usd"]');
    const rec = Object.assign({}, t || { id: uid(), createdAt: new Date().toISOString() }, v, { _t: Date.now() }, t && t.auto ? { auto: false } : {}), respect = v.respect;
    if (!respect && !rec.manque.length) return miss("Hors plan : coche ce qui a manqué.", ".motifs");
    const sub = form.querySelector('[type="submit"]'); sub.disabled = true; // un double clic ne crée pas deux trades
    // la checklist en cours est rattachée au nouveau trade, puis remise à zéro pour le suivant
    if (!t) rec.checklist = { n: nChecked(), total: TOTAL, modele: CL.modele, blocked: !!CL.blocked, ids: ALL_IDS.filter((id) => CL.checked[id]), trade: CL.trade };
    for (const k of ["avant", "apres"]) if (J.pending[k]) {
      const key = "img" + (k === "avant" ? "Avant" : "Apres");
      const id = rec[key] || uid();
      try { await IMG.put(id, J.pending[k]); rec[key] = id; } catch (err) { toast("Capture non enregistrée."); }
    }
    for (const k of ["avant", "apres"]) if (J.pending[k] === null) { const key = "img" + (k === "avant" ? "Avant" : "Apres"); if (rec[key]) await IMG.del(rec[key]).catch(() => {}); rec[key] = ""; }
    const list = getTrades().filter((x) => x.id !== rec.id); list.push(rec);
    if (setTrades(list)) {
      if (accView() !== "Tous" && accView() !== rec.compte) DB.set("compte", rec.compte); // le trade doit être visible dans la liste
      if (!t) { linkFiche(rec.id); resetCL(); const l = tcGet(); if (l && J.live === l.id) tcClear(); J.live = null; }
      toast(t ? "Trade mis à jour." : "Trade ajouté au journal. Checklist remise à zéro pour le prochain.");
      J.month = rec.date.slice(0, 7); J.pick = true; J.day = null; J.view = "show"; J.editId = rec.id; if (!t) J.back = "list"; J.pending = {}; J.forced = null; J.draft = null; render(); window.scrollTo(0, 0);
    } else sub.disabled = false;
  });
};
PAGES.journal = pageJournal;
