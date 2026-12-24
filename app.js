/* Juv Trading — plateforme personnelle de Juvince (phase 1 : structure, Stratégie, Checklist)
   Aucun signal, aucun ordre, aucune connexion à un courtier. */
"use strict";

const TZ = "America/Toronto";
const STORE = "juv.checklist.v1";

/* ───────── icônes ───────── */
const I = {
  semaine: '<rect x="3.5" y="4.5" width="17" height="15.5" rx="3"/><path d="M3.5 9.5h17M8 3v3m8-3v3M7.5 16l3-3 2.5 2 3.5-3.5"/>',
  prep: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v3M4.9 9.9l2 1.5M19.1 9.9l-2 1.5"/>',
  strat: '<path d="M4 5h16M4 12h10M4 19h7"/><circle cx="18" cy="17" r="3"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.5 2.5 2.5 5-6"/>',
  journal: '<path d="M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 18a2 2 0 0 1 2-2h10M10 8h5M10 11h5"/>',
  stats: '<path d="M4 20V10m6 10V4m6 16v-7m4 7H2"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4m6-4v4"/>',
  analyse: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M8.5 11h5M11 8.5v5"/>',
  tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  stop: '<circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8"/>',
  wait: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  warn: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4m0 3v.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};
const svg = (k, cls = "") => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

/* ───────── onglets ───────── */
const TABS = [
  { id: "semaine", nom: "Semaine", ic: "semaine" },
  { id: "preparation", nom: "Journée", ic: "prep" },
  { id: "strategie", nom: "Stratégie", ic: "strat" },
  { id: "checklist", nom: "Checklist", ic: "check" },
  { id: "journal", nom: "Journal", ic: "journal" },
  { id: "stats", nom: "Stats", ic: "stats" },
  { id: "calendrier", nom: "Calendrier", ic: "cal" },
  { id: "analyse", nom: "Analyse", ic: "analyse" },
];

/* ───────── heure de Toronto et session ───────── */
function torontoNow() {
  const p = new Intl.DateTimeFormat("fr-CA", { timeZone: TZ, weekday: "long", hour: "2-digit", minute: "2-digit", hour12: false, day: "numeric", month: "long" }).formatToParts(new Date());
  const g = (t) => (p.find((x) => x.type === t) || {}).value;
  const h = parseInt(g("hour"), 10) % 24, m = parseInt(g("minute"), 10);
  const wd = new Date(new Date().toLocaleString("en-US", { timeZone: TZ })).getDay(); // 0 dimanche
  return { h, m, wd, jour: g("weekday"), date: `${g("day")} ${g("month")}`, mins: h * 60 + m };
}
const JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const JOUR_PLAN = ["Or", "BTC", "NASDAQ", "EURUSD", "GBPUSD", "AUDCAD", "US30"];
const MARCHES = { 2: JOUR_PLAN, 3: JOUR_PLAN, 4: JOUR_PLAN, 6: ["Volatility 100 (2s)", "Volatility 25 (1s)"] };
const COURT_PLAN = "Or · BTC · Nasdaq · puis Forex et US30";
const MARCHES_COURT = { 2: COURT_PLAN, 3: COURT_PLAN, 4: COURT_PLAN, 6: "V100 · V25" };
/* live = session en cours · next = la prochaine aujourd'hui */
function sessionState(t) {
  const trading = !!MARCHES[t.wd], live = trading ? sessionAt(t.mins) : null, next = SESSIONS.find((s) => s.a > t.mins) || null;
  let txt;
  if (!trading) txt = "pas un jour de trading";
  else if (live) txt = `${live.court.toUpperCase()} EN COURS`;
  else if (next) txt = `${next.court} dans ${fmtDur(next.a - t.mins)}`;
  else txt = "sessions terminées";
  return { trading, live, next, txt };
}
/* frise de la journée : Asie (préparation), puis mes sessions (exécution) */
const pct = (h) => `${(h / 24) * 100}%`;
function timeline() {
  const segs = [["asie", 20, 24, "Asie"], ...SESSIONS.map((s) => ["ny", s.a / 60, s.b / 60, s.court])]
    .map(([c, a, b, n]) => `<div class="tl-seg ${c}" style="left:${pct(a)};width:${pct(b - a)}">${n}</div>`).join("");
  const ticks = [0, 4, 8, 12, 16, 20, 24].map((h) => `<span style="left:${pct(h)}">${String(h).padStart(2, "0")}h</span>`).join("");
  return `<section class="card tl">
    <div class="tl-head"><div><div class="kicker">Ta journée · heure de Toronto</div><div class="tl-now-t" id="tlTime">--:--</div></div><div class="tl-now-s" id="tlTxt"></div></div>
    <div class="tl-bar">${segs}<div class="tl-now" id="tlNow"></div></div>
    <div class="tl-ticks">${ticks}</div>
    <div class="tl-legend"><span><i style="background:rgba(255,255,255,.12)"></i>Asie : préparation</span><span><i style="background:var(--red)"></i>Mes sessions : ${SES_TXT}</span></div>
  </section>`;
}
function updateTimeline() {
  const n = document.getElementById("tlNow");
  if (!n) return;
  const t = torontoNow(), s = sessionState(t);
  n.style.left = pct(t.mins / 60);
  document.getElementById("tlTime").textContent = `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`;
  let txt;
  if (!s.trading) txt = `${t.jour.charAt(0).toUpperCase() + t.jour.slice(1)} : <b>pas un jour de trading</b> de ton plan.`;
  else if (s.live) txt = `<b>Session ${s.live.id} en cours</b> · fin dans ${fmtDur(s.live.b - t.mins)}`;
  else if (s.next) txt = `Session ${s.next.id} dans <b>${fmtDur(s.next.a - t.mins)}</b>`;
  else txt = `Sessions terminées pour aujourd'hui.`;
  document.getElementById("tlTxt").innerHTML = txt;
}
function fmtDur(min) {
  if (min >= 1440) { const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60); return `${d} j ${h} h`; }
  const h = Math.floor(min / 60), m = min % 60; return h ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

function updateDayChip() {
  const dc = document.getElementById("dayChip");
  if (dc && typeof dayRule === "function") { const r = dayRule(); dc.hidden = r.k !== "stop"; dc.title = r.msg; }
  // qualité du jour : « JOUR À ÉVITER » ou « PRUDENCE » dans l'en-tête
  const q = document.getElementById("dqChip");
  if (q && typeof dayQuality === "function") {
    const d = dayQuality(isoToday());
    q.hidden = d.k === "ok";
    q.textContent = d.k === "bad" ? "JOUR À ÉVITER" : "PRUDENCE";
    q.className = "chip dq-chip " + (d.k === "bad" ? "red" : "gold");
    q.title = d.reasons.map((r) => r.t).join("\n");
  }
}
function tickClock() {
  const t = torontoNow(), s = sessionState(t);
  document.getElementById("clock").textContent = `${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}`;
  const ses = document.getElementById("session");
  ses.textContent = s.txt;
  ses.classList.toggle("live", !!s.live);
  const mk = MARCHES[t.wd];
  document.getElementById("today").textContent = `${t.jour} ${t.date} · ${mk ? MARCHES_COURT[t.wd] : "pas de trading aujourd'hui"}`;
  updateTimeline();
  // bandeau « journée fermée » (2 pertes ou 2 trades) et bouton Session qui pulse pendant une session
  updateDayChip();
  const sb = document.getElementById("btnSession");
  if (sb) sb.classList.toggle("live", !!s.live);
  if (typeof sessionTick === "function") sessionTick(t, s);
}

/* ───────── checklist : données (texte du plan de Juvince) ───────── */
const CHECK = [
  {
    id: "z", titre: "Ma tendance et ma zone · H4, sinon H1", items: [
      { id: "z1", t: "Ma FVG est identifiée en H4, ou en H1 si le H4 n'en a pas", s: "Elle donne ma tendance : haussière = achats seulement, baissière = ventes seulement." },
      { id: "z2", t: "Fibonacci tracé : elle est dans la bonne zone", s: "Baissière en premium (au-dessus de 50 %), haussière en discount (sous 50 %). Sinon elle n'est pas valide." },
      { id: "z3", t: "Le prix est arrivé dans cette FVG", s: "Je l'attends en M30, puis en M15 pour plus de détails." },
    ],
  },
  {
    id: "c", titre: "Ma confirmation · M30 / M15", session: true, modele: true, items: [
      { id: "c1", t: "La prise de liquidité est faite" },
      { id: "c2", t: "La FVG contraire est tracée, ou le breaker s'il n'y a pas de FVG" },
      { id: "c3", t: "Une bougie M30 ou M15 a CLÔTURÉ au-delà", s: "Une mèche ou un rejet dans la FVG ne compte pas : le prix peut encore aller prendre de la liquidité. Dès la clôture, j'entre, sans attendre de retest." },
    ],
  },
  {
    id: "r", titre: "Risque et sortie · déjà décidés", items: [
      { id: "r1", t: "Lot 0,01 vérifié · 2 trades maximum dans la journée, toutes sessions comprises" },
      { id: "r2", t: "Stop loss derrière le dernier swing · objectif 1,5R", s: "À 1R (TP1), je passe à BE et je laisse le reste aller à l'objectif. Jamais plus loin que 2R." },
      { id: "r3", t: "Trade noté au journal avec capture et résultat en R" },
    ],
  },
];
const CONF_BTN = { IFVG: "IFVG", Breaker: "Breaker", none: "Aucune confirmation" };
const ALL_IDS = CHECK.flatMap((s) => s.items.map((i) => i.id));
const TOTAL = ALL_IDS.length;

function loadCL() {
  const v = DB.get("checklist.v1", null);
  if (!v || !v.checked) return { checked: {}, modele: null, blocked: false, trade: 1 };
  if (v.modele && !CONF_BTN[v.modele]) v.modele = null; // ancien modèle 1.0 / 1.1
  return v;
}
let CL = loadCL();
function saveCL() { DB.set("checklist.v1", CL); }
/* nouveau trade : la checklist repart à zéro (appelé aussi quand un trade est noté au journal) */
function resetCL() { CL = { checked: {}, modele: null, blocked: false, trade: (CL.trade || 1) + 1 }; saveCL(); }
const nChecked = () => ALL_IDS.filter((id) => CL.checked[id]).length;

function verdict() {
  const n = nChecked();
  if (CL.modele === "none") return { k: "stop", t: "Pas de confirmation, pas de trade", s: "Aucune FVG contraire ni breaker n'a cassé en clôture. J'attends : le prix peut encore aller prendre de la liquidité." };
  if (CL.blocked) return { k: "stop", t: "Pas de trade, on attend le prochain scénario", s: "Une case ne peut pas être cochée honnêtement. Si un seul élément manque, je me méfie du trade." };
  if (n === TOTAL && CL.modele) return { k: "go", t: "Checklist complète : ta séquence est respectée", s: "Toutes les cases sont cochées honnêtement. La décision reste la tienne : lot 0,01, stop derrière le dernier swing, BE à 1R, objectif 1,5R." };
  const reste = TOTAL - n + (CL.modele ? 0 : 1);
  return { k: "wait", t: "Pas encore : pas de trade tant qu'une case manque", s: `Il reste ${reste} élément${reste > 1 ? "s" : ""} à valider${CL.modele ? "" : ", dont ta confirmation (IFVG ou breaker)"}.` };
}

function updateMini() {
  const n = nChecked(), c = 2 * Math.PI * 15;
  const r = document.getElementById("miniRing");
  r.style.strokeDasharray = c;
  r.style.strokeDashoffset = c * (1 - n / TOTAL);
  const v = verdict();
  r.style.stroke = v.k === "stop" ? "#e11d2e" : v.k === "go" ? "#22c55e" : "#e11d2e";
  document.getElementById("miniTxt").textContent = v.k === "stop" ? "STOP" : `${n}/${TOTAL}`;
}

/* ───────── pages ───────── */
function pageHead(kicker, titre, lead, right = "") {
  return `<div class="page-head"><div><div class="kicker">${kicker}</div><h1>${titre}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}</div>${right}</div>`;
}

function pageStrategie() {
  const t = torontoNow();
  const week = [1, 2, 3, 4, 5, 6, 0].map((d) => `<div class="day ${MARCHES[d] ? "on" : ""} ${d === t.wd ? "today" : ""}"><b>${JOURS[d].slice(0, 3)}</b><span class="m">${d === 6 ? "V100<br>V25" : MARCHES[d] ? "Or · BTC<br>Nasdaq<br>+ Forex" : d === 0 ? "Prépa<br>semaine" : "—"}</span></div>`).join("");
  const steps = EXEC_STEPS.map(([tt, d], i) => `<div class="step"><div class="step-dot">${i + 1}</div><div class="step-body"><div class="t">${tt}</div><div class="d">${d}</div></div></div>`).join("");
  const concept = (k, nom, pts) => `<section class="card"><div class="card-title"><span class="num wide">${k}</span><h2>${nom}</h2></div><ul class="clean">${pts.map((p) => `<li>${p}</li>`).join("")}</ul></section>`;
  const sens = (k, nom, a, b, li) => `<section class="card"><div class="kicker">${k}</div><h2 style="margin:4px 0 12px">${nom}</h2>
    <div class="flow"><span><small>Ma FVG</small>${a}</span><i>→</i><span class="hot"><small>Je cherche</small>${b}</span></div><ul class="clean" style="margin-top:12px">${li.map((p) => `<li>${p}</li>`).join("")}</ul></section>`;

  return `
  ${pageHead("JUV STRATÉGIE 3.0", "Ma stratégie", "Une tendance, une zone, une confirmation. Le but n'est pas de toujours gagner : c'est de mettre les probabilités de mon côté.")}
  <div style="margin-bottom:16px">${timeline()}</div>
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card stat"><span class="lbl">Tendance</span><span class="big red">H4</span><span class="sub">la FVG décide · H1 si le H4 n'en a pas</span></div>
    <div class="card stat"><span class="lbl">Confirmation</span><span class="big">M30 / M15</span><span class="sub">IFVG, sinon breaker, en clôture</span></div>
    <div class="card stat"><span class="lbl">Objectif</span><span class="big">1,5R</span><span class="sub">BE à 1R · jamais plus loin que 2R</span></div>
    <div class="card stat"><span class="lbl">Maximum</span><span class="big">2 trades</span><span class="sub">par jour · 2 pertes = journée fermée · lot 0,01</span></div>
  </div>

  <div class="grid g2" style="margin-bottom:16px">
    ${sens("Tendance haussière", "FVG haussière en discount", "sous 50 % du Fibonacci", "des ACHATS", ["Je trouve la FVG haussière en <b>H4</b>. S'il n'y en a pas, je regarde en <b>H1</b>.", "Je trace le Fibonacci : elle doit être <b>sous 50 %</b>.", "Sinon elle n'est pas valide : je passe à autre chose."])}
    ${sens("Tendance baissière", "FVG baissière en premium", "au-dessus de 50 % du Fibonacci", "des VENTES", ["Je trouve la FVG baissière en <b>H4</b>. S'il n'y en a pas, je regarde en <b>H1</b>.", "Je trace le Fibonacci : elle doit être <b>au-dessus de 50 %</b>.", "Sinon elle n'est pas valide : je passe à autre chose."])}
  </div>

  <section class="card hot" style="margin-bottom:16px">
    <div class="card-title"><h2>Ma confirmation d'entrée</h2></div>
    <p>Je bascule en M30 pour avoir moins de bruit, puis en M15 pour plus de détails, et j'attends ces 4 étapes dans l'ordre.</p>
    <div class="seq two">${steps}</div>
    <div class="rule" style="margin-top:14px">${svg("warn", "ic")}<div><b>Pas de clôture au-delà = pas de confirmation = pas d'entrée.</b> Si le prix entre dans la FVG et se fait rejeter, elle n'est pas cassée : le marché peut encore aller prendre de la liquidité.</div></div>
    <div class="rule soft" style="margin-top:10px">${svg("tick", "ic")}<div><b>Une fois entré :</b> stop loss derrière le dernier swing. À <b>1R</b>, je passe à BE. Le reste va à <b>1,5R</b>.</div></div>
  </section>

  <div class="grid g3" style="margin-bottom:16px">
    ${concept("IFVG", "La FVG contraire cassée", ["Pour vendre : la FVG <b>haussière</b> laissée par la montée qui a pris la liquidité.", "Une bougie clôture dessous : elle devient une <b>IFVG</b>. Pour acheter, c'est l'inverse."])}
    ${concept("BRK", "Le breaker", ["Quand il n'y a <b>pas de FVG</b> : le bloc de bougies juste avant l'impulsion.", "J'attends sa cassure en clôture, puis j'entre."])}
    ${concept("50 %", "Premium et discount", ["Fibonacci tracé sur le mouvement en cours, en H4 ou H1.", "Au-dessus de 50 % = <b>premium</b>, je vends. En dessous = <b>discount</b>, j'achète."])}
  </div>

  <div class="grid g3">
    <section class="card span2">
      <div class="card-title"><h2>Marchés, jours et sessions</h2></div>
      <div class="week" style="margin-bottom:14px">${week}</div>
      <ul class="clean">
        <li><b>Mes priorités :</b> or, BTC et NASDAQ. Ensuite : EURUSD, GBPUSD, AUDCAD et US30.</li>
        <li><b>Mardi, mercredi, jeudi.</b> Samedi : Volatility 100 (2s) et Volatility 25 (1s). Dimanche : préparation de la semaine.</li>
        <li><b>Sessions, heure de Toronto :</b> ${SES_TXT}.</li>
        <li><b>DXY :</b> ma boussole, je ne le trade pas. S'il baisse, le forex contre dollar et l'or montent en général, et l'inverse.</li>
      </ul>
    </section>
    <section class="card">
      <div class="card-title"><h2>Discipline</h2></div>
      <ul class="clean">
        <li>Mécanique et répétable, tous les jours.</li>
        <li>Pas de FVG valable = marché pas négociable ce jour-là.</li>
        <li>Après <b>1 perte</b>, il reste 1 trade. <b>2 pertes</b> = journée fermée, pas de revanche.</li>
        <li>Pas de signaux, pas de groupes de signaux.</li>
        <li><b>Jours à éviter :</b> férié américain, séance courte, fêtes de fin d'année, et les jours que je marque.</li>
      </ul>
    </section>
  </div>`;
}

function pageChecklist() {
  const t = torontoNow(), s = sessionState(t);
  const v = verdict(), n = nChecked();
  const c = 2 * Math.PI * 64;
  const secs = CHECK.map((sec) => {
    const k = sec.items.filter((i) => CL.checked[i.id]).length;
    const extra = sec.modele ? `
      <div class="field" style="margin:4px 0 10px"><span>Ce qui a cassé</span>
        <div class="seg" role="group" aria-label="Type de confirmation">
          ${Object.entries(CONF_BTN).map(([f, l]) => `<button data-modele="${f}" class="${CL.modele === f ? "on" : ""}">${l}</button>`).join("")}
        </div></div>` : "";
    const sesChip = sec.session ? (s.live ? `<span class="chip red">● en session</span>` : `<span class="chip dim">${s.trading ? "hors session" : "pas un jour de trading"}</span>`) : "";
    return `<section class="card">
      <div class="sec-head"><h2 style="margin:0">${sec.titre}</h2><div class="chips">${sesChip}<span class="sec-count ${k === sec.items.length ? "full" : ""}">${k}/${sec.items.length}</span></div></div>
      <div class="sec-bar"><i style="width:${(k / sec.items.length) * 100}%"></i></div>
      ${extra}
      <div class="cl-sec">${sec.items.map((i) => `
        <label class="cl-item ${CL.checked[i.id] ? "on" : ""}" tabindex="0" data-id="${i.id}">
          <input type="checkbox" ${CL.checked[i.id] ? "checked" : ""}>
          <span class="box">${svg("tick")}</span>
          <span class="tx">${i.t}${i.s ? `<small>${i.s}</small>` : ""}</span>
        </label>`).join("")}</div>
    </section>`;
  }).join("");

  return `
  ${pageHead("Trade n° " + CL.trade, "Checklist avant le trade", "Je coche seulement ce qui est vrai. Elle se remet à zéro à chaque nouveau trade, pas à chaque session.")}
  ${typeof dayBanner === "function" ? dayBanner(isoToday()) : ""}
  <div class="check-top" style="margin-bottom:16px">
    <div class="card gauge ${v.k === "go" ? "done" : ""}">
      <div class="gauge-wrap">
        <svg viewBox="0 0 160 160"><circle cx="80" cy="80" r="64" class="ring-bg"/><circle cx="80" cy="80" r="64" class="ring-fg" style="stroke-dasharray:${c};stroke-dashoffset:${c * (1 - n / TOTAL)};stroke:${v.k === "go" ? "var(--ok)" : "var(--red)"}"/></svg>
        <div class="gauge-center"><div class="big">${n}<span style="color:var(--txt3);font-size:20px">/${TOTAL}</span></div><div class="lbl">cochées</div></div>
      </div>
    </div>
    <div class="grid" style="align-content:start">
      <div class="verdict ${v.k}" role="status" aria-live="polite">
        <div class="vi">${svg(v.k === "go" ? "tick" : v.k === "stop" ? "stop" : "wait")}</div>
        <div><div class="vt">${v.t}</div><div class="vs">${v.s}</div></div>
      </div>
      <div class="actions">
        <button class="btn ${CL.blocked ? "" : "ghost"}" id="btnBlock">${svg("warn")}<span>${CL.blocked ? "Annuler : la case peut être cochée" : "Une case ne peut pas être cochée"}</span></button>
        <button class="btn red" id="fiTop" ${ficheSame() ? "disabled" : ""}>${ficheSame() ? "Enregistrée" : "Enregistrer"}</button>
        <button class="btn ghost" id="btnNew">Nouveau trade</button>
      </div>
      <p class="note" style="margin:0">${s.trading ? `Aujourd'hui : ${MARCHES[t.wd].join(", ")}. ${s.live ? `Session ${s.live.id} en cours.` : `Exécution seulement pendant mes sessions : ${SES_TXT}.`}` : "Aujourd'hui n'est pas un jour de trading de ton plan."}</p>
    </div>
  </div>
  <div style="margin-bottom:16px">${timeline()}</div>
  <div class="grid g2">${secs}</div>
  ${ficheSaveHtml()}
  ${fichesHtml()}
  <section class="card" style="margin-top:16px"><div class="card-title"><h2>Calculateur de risque</h2></div>${typeof riskCalc === "function" ? riskCalc("rkCheck") : ""}</section>`;
}

const PAGES = { strategie: pageStrategie, checklist: pageChecklist };

/* chaque module peut ajouter sa page (PAGES) et ses actions (BINDS) */
const BINDS = {};

/* ───────── rendu et navigation ───────── */
function current() { const h = location.hash.replace("#", ""); return PAGES[h] ? h : "strategie"; }
let lastPage = null;
function placeInd() {
  const on = document.querySelector(".tab.on"), ind = document.getElementById("tabInd");
  if (!on || !ind) return;
  const first = !ind.dataset.ready;
  if (first) ind.style.transition = "none";
  ind.style.width = `${on.offsetWidth}px`;
  ind.style.transform = `translateX(${on.offsetLeft}px)`;
  if (first) { void ind.offsetWidth; ind.style.transition = ""; ind.dataset.ready = "1"; }
}
/* le navigateur peut garder une ancienne page avec du code neuf : on recharge tous les fichiers, une seule fois, sans toucher aux données */
async function refreshApp() {
  const files = [location.pathname, ...[...document.querySelectorAll("script[src], link[rel=stylesheet]")].map((e) => e.src || e.href).filter((u) => u.startsWith(location.origin))];
  await Promise.all(files.map((u) => fetch(u, { cache: "reload" }).catch(() => {})));
  location.reload();
}
function render(pop) {
  try { draw(pop); sessionStorage.removeItem("juvheal"); }
  catch (e) {
    console.error(e);
    if (!sessionStorage.getItem("juvheal")) { sessionStorage.setItem("juvheal", "1"); refreshApp(); return; }
    const v = document.getElementById("view");
    v.innerHTML = `<div class="card empty"><h2>Cette page n'a pas pu s'afficher</h2><p>Tes données sont intactes. Recharge l'application ; si ça continue, envoie-moi ce message :</p><p class="note">${esc(e.message || String(e))}</p><button class="btn red" id="healBtn">Recharger l'application</button></div>`;
    document.getElementById("healBtn").addEventListener("click", refreshApp);
  }
}
function draw(pop) {
  const id = current();
  const entering = id !== lastPage;
  lastPage = id;
  document.getElementById("tabs").innerHTML = TABS.map((t) => `<a class="tab ${t.id === id ? "on" : ""}" href="#${t.id}" ${t.id === id ? 'aria-current="page"' : ""}>${svg(t.ic)}<span>${t.nom}</span></a>`).join("");
  const view = document.getElementById("view");
  view.classList.toggle("enter", entering);
  view.innerHTML = PAGES[id]();
  // entrée en cascade : chaque carte arrive un peu après la précédente (seulement quand on change d'onglet)
  if (entering) view.querySelectorAll(".page-head, .card, .verdict").forEach((el, i) => el.style.setProperty("--i", Math.min(i, 14)));
  document.title = `${TABS.find((t) => t.id === id).nom} · Juv Trading`;
  updateMini();
  updateTimeline();
  updateDayChip();
  placeInd();
  if (id === "checklist") bindChecklist();
  if (BINDS[id]) BINDS[id](view);
  if (pop) { const el = view.querySelector(`.cl-item[data-id="${pop}"]`); if (el) { el.classList.add("pop"); el.focus({ preventScroll: true }); } }
}
// lueur rouge qui suit la souris sur les cartes
document.addEventListener("pointermove", (e) => {
  const c = e.target.closest && e.target.closest(".card");
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty("--mx", `${e.clientX - r.left}px`);
  c.style.setProperty("--my", `${e.clientY - r.top}px`);
});
window.addEventListener("resize", placeInd);
function bindChecklist() {
  document.querySelectorAll(".cl-item").forEach((el) => {
    const toggle = () => { const k = el.dataset.id; CL.checked[k] = !CL.checked[k]; saveCL(); render(CL.checked[k] ? k : null); };
    el.addEventListener("click", (e) => { e.preventDefault(); toggle(); });
    el.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(); } });
  });
  document.querySelectorAll("[data-modele]").forEach((b) => b.addEventListener("click", () => { CL.modele = CL.modele === b.dataset.modele ? null : b.dataset.modele; saveCL(); render(); }));
  document.getElementById("btnBlock").addEventListener("click", () => { CL.blocked = !CL.blocked; saveCL(); render(); });
  if (typeof bindRisk === "function") bindRisk(document.getElementById("rkCheck"));
  bindFiches(document.getElementById("view"));
  document.getElementById("btnNew").addEventListener("click", () => {
    if (nChecked() > 0 && !confirm(ficheSame() ? "Commencer une nouvelle checklist ? Celle-ci reste dans tes checklists enregistrées." : "Cette checklist n'est pas enregistrée. La remettre à zéro quand même ?")) return;
    resetCL(); render();
  });
}

window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });
// démarrage après le chargement de tous les modules (journal, stats, préparation, calendrier, analyse)
window.addEventListener("DOMContentLoaded", async () => {
  await DB.boot();          // avec le serveur : on recharge les données du dossier du projet
  CL = loadCL();
  tickClock();
  setInterval(tickClock, 15000);
  render();
  document.dispatchEvent(new Event("juv:ready"));
});
