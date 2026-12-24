/* Module F — Calendrier économique : suivi automatique des annonces qui font bouger ses marchés (USD, EUR, GBP, AUD, CAD),
   et un plan détaillé pour trader chaque annonce avec SA méthode. Jamais de prédiction : des scénarios si / alors. */
"use strict";

const FF_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const CAL = { showSecond: false, open: {} };

/* types d'annonces : ce qu'elles mesurent, pourquoi l'or et le BTC bougent, ce qu'il faut lire */
const KINDS = [
  { k: "fomc", re: /federal funds rate|fomc statement/i, nom: "Décision de taux FOMC", mesure: "Le taux directeur de la Fed et son communiqué.", lire: "Le taux est souvent déjà anticipé : c'est le ton du communiqué (puis la conférence 30 min après) qui fait bouger. Deux vagues de volatilité.", canal: "Ton plus ferme que prévu (« hawkish ») → dollar et taux en hausse → pression habituelle sur l'or et le BTC. Ton plus souple (« dovish ») → l'inverse." },
  { k: "presser", re: /fomc press conference/i, nom: "Conférence de presse FOMC", mesure: "Les réponses du président de la Fed aux journalistes.", lire: "Pas de chiffre : chaque phrase peut relancer le mouvement pendant 45 min. Mèches dans les deux sens fréquentes.", canal: "Discours ferme → dollar plus fort → pression habituelle sur l'or et le BTC. Discours souple → l'inverse." },
  { k: "minutes", re: /fomc meeting minutes/i, nom: "Minutes du FOMC", mesure: "Le compte rendu détaillé de la dernière réunion de la Fed.", lire: "Réaction souvent plus faible qu'une décision, mais un ton surprenant peut lancer un vrai mouvement.", canal: "Minutes plus fermes qu'attendu → dollar plus fort → pression habituelle sur l'or et le BTC. Plus souples → l'inverse." },
  { k: "nfp", re: /non-farm employment change/i, nom: "NFP (emplois non agricoles)", mesure: "Les créations d'emplois aux États-Unis le mois dernier.", lire: "Sort en même temps que le taux de chômage et les salaires horaires moyens : lis les trois, et les révisions des mois précédents. Un chiffre fort avec un chômage en hausse peut donner une réaction confuse.", canal: "Chiffre plus fort que le consensus → dollar et taux en hausse → pression habituelle sur l'or et le BTC. Plus faible → l'inverse." },
  { k: "chomage", re: /unemployment rate/i, nom: "Taux de chômage US", mesure: "La part de la population active sans emploi.", lire: "Se lit avec le NFP, publié à la même heure.", canal: "Chômage plus bas que prévu → économie solide → dollar plus fort → pression habituelle sur l'or et le BTC. Plus haut → l'inverse." },
  { k: "salaires", re: /average hourly earnings/i, nom: "Salaires horaires moyens", mesure: "La hausse des salaires, une source d'inflation.", lire: "Se lit avec le NFP, publié à la même heure.", canal: "Salaires plus hauts que prévu → inflation → Fed ferme → pression habituelle sur l'or et le BTC. Plus bas → l'inverse." },
  { k: "cpi", re: /\bcpi\b/i, nom: "CPI US (inflation)", mesure: "L'inflation des prix à la consommation.", lire: "Le chiffre clé est le CPI de base (core) sur un mois (m/m). Un écart de 0,1 % avec le consensus suffit à faire bouger fort.", canal: "Inflation plus haute que prévu → la Fed reste ferme → dollar et taux en hausse → pression habituelle sur l'or et le BTC. Plus basse → l'inverse." },
  { k: "ppi", re: /\bppi\b/i, nom: "PPI US (prix à la production)", mesure: "L'inflation des prix payés par les entreprises.", lire: "Souvent moins violent que le CPI, sauf grosse surprise. Regarde le PPI de base sur un mois.", canal: "Inflation plus haute que prévu → dollar et taux en hausse → pression habituelle sur l'or et le BTC. Plus basse → l'inverse." },
  { k: "pce", re: /\bpce\b/i, nom: "PCE (inflation préférée de la Fed)", mesure: "L'indice d'inflation que la Fed suit en priorité.", lire: "Le PCE de base sur un mois compte le plus. Souvent anticipé grâce au CPI et au PPI du mois.", canal: "Inflation plus haute que prévu → dollar et taux en hausse → pression habituelle sur l'or et le BTC. Plus basse → l'inverse." },
  { k: "gdp", re: /\bgdp\b/i, nom: "PIB US", mesure: "La croissance de l'économie américaine sur le trimestre.", lire: "La première estimation (« advance ») bouge plus que les révisions (« prelim », « final »).", canal: "Croissance plus forte que prévu → dollar plus fort → pression habituelle sur l'or et le BTC. Plus faible → l'inverse." },
  { k: "retail", re: /retail sales/i, nom: "Ventes au détail US", mesure: "Les dépenses des consommateurs américains.", lire: "Regarde aussi les ventes « core » (hors automobiles).", canal: "Ventes plus fortes que prévu → dollar plus fort → pression habituelle sur l'or et le BTC. Plus faibles → l'inverse." },
  { k: "ism", re: /\bism\b/i, nom: "ISM (activité des entreprises)", mesure: "Le moral des directeurs d'achat, industrie ou services.", lire: "Au-dessus de 50 = expansion, en dessous = contraction. Tombe à 10h00, pendant ta session New York.", canal: "Chiffre plus fort que prévu → dollar plus fort → pression habituelle sur l'or et le BTC. Plus faible → l'inverse." },
  { k: "jolts", re: /jolts/i, nom: "JOLTS (offres d'emploi)", mesure: "Le nombre de postes à pourvoir aux États-Unis.", lire: "Tombe à 10h00, pendant ta session New York.", canal: "Plus d'offres que prévu → marché de l'emploi solide → pression habituelle sur l'or et le BTC. Moins → l'inverse." },
  { k: "claims", re: /unemployment claims/i, nom: "Inscriptions au chômage (hebdo)", mesure: "Les nouvelles demandes d'allocations chômage de la semaine.", lire: "Chaque jeudi à 8h30. Bouge surtout si l'écart avec le consensus est grand.", canal: "Moins d'inscriptions que prévu → dollar plus fort → pression habituelle sur l'or et le BTC. Plus → l'inverse." },
  { k: "fed", re: /fed chair|fomc member|powell|testifies/i, nom: "Discours de la Fed", mesure: "Une prise de parole d'un membre de la Fed (président en priorité).", lire: "Pas de chiffre ni de consensus : la volatilité peut arriver à n'importe quelle phrase pendant le discours.", canal: "Message ferme → dollar plus fort → pression habituelle sur l'or et le BTC. Message souple → l'inverse." },
];
const GENERIC = { k: "autre", nom: "", mesure: "Une donnée économique américaine.", lire: "Compare le chiffre réel au consensus : c'est la surprise qui fait bouger, pas le chiffre lui-même.", canal: "Donnée plus forte que prévu → dollar plus fort → pression habituelle sur l'or et le BTC. Plus faible → l'inverse." };
const kindOf = (title) => KINDS.find((x) => x.re.test(title)) || GENERIC;
/* annonces hors États-Unis : elles comptent seulement pour les paires de cette devise */
const CURS = { USD: "américaine", EUR: "de la zone euro", GBP: "britannique", AUD: "australienne", CAD: "canadienne" };
const foreignKind = (cur, title) => ({ k: "devise", nom: "", mesure: `Une donnée économique ${CURS[cur] || cur}.`, lire: "Compare le chiffre réel au consensus : c'est la surprise qui fait bouger, pas le chiffre lui-même.", canal: `Donnée plus forte que prévu → ${cur} plus fort, en général. Plus faible → l'inverse.` });
const evCur = (e) => e.cur || "USD";
const evMarkets = (e) => MK.filter((m) => m.cur.includes(evCur(e)) && !m.ref).map((m) => m.id);

const getEvents = () => DB.get("events", []);
const setEvents = (e) => DB.set("events", e);

function torontoParts(isoStr) {
  const d = new Date(isoStr);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return { date, time };
}
const toMin = (t) => { const [h, m] = (t || "0:0").split(":").map(Number); return h * 60 + m; };
const fromMin = (x) => { x = ((x % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
function sessionFlag(time) {
  if (!time) return { k: "dim", t: "heure inconnue" };
  const mins = toMin(time);
  const s = sessionAt(mins), fin = SESSIONS.find((x) => x.b === mins), next = SESSIONS.find((x) => x.a > mins);
  if (s) return { k: "red", t: `PENDANT ta session ${s.id} ${sesHours(s)}`, in: true, s };
  if (fin) return { k: "warn", t: `À la fin de ta session ${fin.id}`, end: true, s: fin };
  if (next) return { k: "warn", t: `AVANT ta session ${next.id}`, before: true, gap: next.a - mins, s: next };
  return { k: "dim", t: "après tes sessions", after: true };
}
/* minutes jusqu'à l'annonce (heure de Toronto) */
function minutesUntil(e) {
  const t = torontoNow(), today = isoToday();
  const dd = Math.round((Date.UTC(...e.date.split("-").map((v, i) => (i === 1 ? v - 1 : +v))) - Date.UTC(...today.split("-").map((v, i) => (i === 1 ? v - 1 : +v)))) / 86400000);
  return dd * 1440 + toMin(e.time) - t.mins;
}
/* « CPI » et « CPI de base » sortent ensemble sous le même nom : une seule ligne dans les résumés */
const uniqEv = (l) => l.filter((e, i) => l.findIndex((x) => x.date === e.date && x.time === e.time && x.title === e.title) === i);
function eventsOn(date) { return uniqEv(getEvents().filter((e) => e.date === date && e.prem !== false)); }

/* ═════════ synchronisation automatique (via le petit serveur local) ═════════ */
async function calSync(force) {
  if (!/^https?:/.test(location.protocol)) return { mode: "file" };
  const st = DB.get("calSync", {});
  if (!force && st.at && Date.now() - st.at < 25 * 60000) return st;
  try {
    const r = await fetch(SERVED ? "/api/calendrier" : "data/calendrier.json", { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "calendrier indisponible");
    const n = mergeFF(j.events);
    const s = { at: Date.now(), ok: true, n, fetched: j.fetched * 1000, error: j.error };
    DB.set("calSync", s);
    return s;
  } catch (e) {
    const s = Object.assign({}, st, { ok: false, error: /Failed to fetch|404/.test(e.message) ? "calendrier pas encore disponible" : e.message, tried: Date.now() });
    DB.set("calSync", s);
    return s;
  }
}
function mergeFF(data) {
  if (!Array.isArray(data)) throw new Error("format");
  const keep = [], hol = DB.get("ffHolidays", {});
  data.forEach((x) => {
    if (!x || !x.title || !x.date) return;
    const imp = x.impact || "", ctry = (x.country || "").toUpperCase();
    // jours fériés (États-Unis, Royaume-Uni) : servent à la qualité du jour
    if (imp === "Holiday" && ["USD", "GBP"].includes(ctry)) {
      const d = torontoParts(x.date).date, lab = `${ctry}: ${x.title}`;
      hol[d] = Array.from(new Set([...(hol[d] || []), lab]));
      return;
    }
    if (!CURS[ctry]) return;
    const us = ctry === "USD", kd = us ? kindOf(x.title) : foreignKind(ctry, x.title);
    if (!us && imp !== "High") return; // hors USD : seulement les annonces à fort impact
    const prem = imp === "High" || (kd.k === "fed" && /chair|powell|testifies/i.test(x.title));
    if (!prem && imp !== "Medium") return;
    const p = torontoParts(x.date);
    keep.push({ id: "ff-" + (us ? "" : ctry.toLowerCase() + "-") + p.date + "-" + x.title.replace(/\W+/g, "").toLowerCase(), title: us ? kd.nom || x.title : `${ctry} · ${x.title}`, cur: ctry, detail: us ? x.title : "", kind: kd.k, date: p.date, time: p.time, forecast: x.forecast || "", previous: x.previous || "", actual: x.actual || "", impact: imp, prem, source: "auto" });
  });
  const map = new Map(getEvents().map((e) => [e.id, e]));
  keep.forEach((e) => map.set(e.id, Object.assign({}, map.get(e.id) || {}, e)));
  setEvents([...map.values()]);
  DB.set("ffHolidays", hol);
  return keep.filter((e) => e.prem).length;
}

/* ═════════ alertes 30 minutes avant (page ouverte) ═════════ */
function notifyCheck() {
  if (!DB.get("notifOn", false)) return;
  const done = DB.get("notified", []);
  getEvents().filter((e) => e.prem !== false).forEach((e) => {
    const m = minutesUntil(e);
    if (m > 0 && m <= 30 && !done.includes(e.id)) {
      done.push(e.id);
      const body = `${e.time} (Toronto) · consensus ${e.forecast || "—"} · précédent ${e.previous || "—"}. Plus de nouvelle entrée maintenant : ouvre ton plan d'annonce.`;
      try { if ("Notification" in window && Notification.permission === "granted") new Notification(`Annonce dans ${m} min : ${e.title}`, { body }); } catch (err) { /* notifications indisponibles */ }
      toast(`Annonce dans ${m} min : ${e.title}`, 6000);
    }
  });
  DB.set("notified", done.slice(-200));
}

/* ═════════ le plan pour trader l'annonce ═════════ */
function prepLine(m, date) {
  const p = getPrep(date, m);
  if (!Object.keys(p).length) return `<li><b>${m} :</b> préparation pas encore faite pour ce jour. <a href="#preparation" class="lnk">La remplir</a></li>`;
  const tr = prepTrend(p);
  return `<li><b>${m} :</b> ${tr ? `FVG ${tr === 1 ? "haussière, je cherche des achats" : "baissière, je cherche des ventes"}` : "tendance pas encore définie"}${p.zTop ? ` · zone ${esc(p.zoneTf || "")} ${esc(p.zBot)}–${esc(p.zTop)}` : ""}${p.fvgDir === "Aucune" || p.hasFvg === "Non" ? " · <b style='color:var(--red2)'>pas de FVG : pas de trade sur cet actif</b>" : ""}</li>`;
}
function planHtml(e) {
  const us = evCur(e) === "USD", kd = us ? KINDS.find((x) => x.k === e.kind) || kindOf(e.detail || e.title) : foreignKind(evCur(e), e.title), ems = evMarkets(e);
  const f = sessionFlag(e.time), T = toMin(e.time);
  const at = (d) => fromMin(T + d);
  const same = getEvents().filter((x) => x.date === e.date && x.time === e.time && x.id !== e.id && x.prem !== false);
  const outSession = f.after || (f.before && f.gap > 60);
  return `<div class="plan">
    <div class="plan-grid">
      <div><h3>L'annonce</h3>
        <ul class="clean">
          <li><b>${esc(kd.nom || e.title)}</b>${e.detail && e.detail !== e.title ? ` (${esc(e.detail)})` : ""} : ${esc(kd.mesure)}</li>
          <li><b>${esc(dateFr(e.date))} à ${esc(e.time)}</b>, heure de Toronto · ${f.t}.</li>
          <li>Consensus <b>${esc(e.forecast || "—")}</b> · précédent <b>${esc(e.previous || "—")}</b>${e.actual ? ` · réel <b>${esc(e.actual)}</b>` : ""}.</li>
          ${same.length ? `<li>Publié à la même heure : ${same.map((x) => esc(x.title)).join(", ")}. Les réactions s'additionnent.</li>` : ""}
          <li>${esc(kd.lire)}</li>
        </ul>
      </div>
      <div><h3>Pourquoi ${us ? "tes marchés bougent" : esc(ems.join(" et ")) + " bouge" + (ems.length > 1 ? "nt" : "")}</h3>
        <ul class="clean">
          <li>${esc(kd.canal)}</li>
          <li>C'est une <b>réaction fréquente, pas une règle</b> : si le marché avait déjà anticipé, il peut faire l'inverse. On ne parie jamais sur le chiffre.</li>
          ${us ? `<li>Dollar plus fort : le DXY monte, EURUSD et GBPUSD baissent en général. Dollar plus faible : l'inverse.</li>
          <li>Le BTC réagit souvent plus fort et plus longtemps que l'or ; l'or fait souvent une mèche dans les deux sens avant de choisir.</li>` : ""}
        </ul>
      </div>
    </div>
    ${outSession ? `<div class="rule" style="margin:14px 0">${svg("warn", "ic")}<div><b>Hors de tes sessions :</b> selon ton plan, tu ne trades pas cette annonce. Si tu as une position ouverte à ce moment-là, elle doit être à breakeven ou fermée avant. Le lendemain, revérifie ta FVG H4 : la bougie de l'annonce peut l'avoir cassée.</div></div>` : ""}
    <h3 style="margin-top:14px">Ta préparation ce jour-là</h3>
    <ul class="clean">${ems.map((m) => prepLine(m, e.date)).join("")}</ul>
    ${outSession ? "" : `
    <h3 style="margin-top:16px">Le déroulé, minute par minute</h3>
    <div class="plan-tl">
      <div class="pt"><b>${at(-60)}</b><span>Préparation finie : FVG H4 (ou H1), Fibonacci, haut et bas de l'Asie et de Londres tracés. Décide maintenant si tu trades l'annonce ou si tu restes dehors.</span></div>
      <div class="pt"><b>${at(-30)}</b><span><b>Plus aucune nouvelle entrée.</b> Un trade ouvert doit être à breakeven, sinon tu le fermes : il ne traverse pas l'annonce à risque plein.</span></div>
      <div class="pt"><b>${at(-15)}</b><span>Note le <b>range pré-annonce</b> en M15 (haut et bas des bougies juste avant). C'est la liquidité que le spike va probablement aller chercher.</span></div>
      <div class="pt hot"><b>${e.time}</b><span><b>Publication : tu ne touches à rien.</b> Spreads élargis, mèches dans les deux sens. Pas d'entrée sur le spike, jamais.</span></div>
      <div class="pt"><b>${at(15)}</b><span>Clôture de la 1<sup>re</sup> bougie M15. Regarde quelle liquidité a été prise (range pré-annonce, Asie, PDH / PDL) et si le prix a réagi dans ta zone.</span></div>
      <div class="pt"><b>${at(30)}–${fromMin(Math.max(T + 60, f.s ? f.s.b : 0))}</b><span>Fenêtre d'entrée possible, <b>seulement avec ta séquence complète</b> (voir les scénarios). À la fin de la session, plus de nouvelle entrée.</span></div>
    </div>
    <h3 style="margin-top:16px">Les scénarios (si / alors, jamais de pari)</h3>
    <div class="grid g3">
      <div class="scn ok"><b>A · Le spike prend la liquidité, puis ça repart dans le sens de ton biais</b>
        <ul class="clean"><li>La 1<sup>re</sup> vague va chercher le haut (biais baissier) ou le bas (biais haussier) du range pré-annonce, idéalement jusque dans ta FVG H4.</li>
        <li>Puis ta <b>confirmation</b> en M30 ou M15 : une bougie clôture au-delà de la FVG contraire (IFVG) ou du breaker.</li>
        <li>Ta <a href="#checklist" class="lnk">checklist</a> complète, sinon rien.</li></ul></div>
      <div class="scn stop"><b>B · L'annonce casse ta structure</b>
        <ul class="clean"><li>Une clôture H4 au-delà de ta <b>FVG</b> : elle ne donne plus ta tendance.</li>
        <li><b>Pas de trade</b> aujourd'hui sur cet actif. Tu refais ton biais demain.</li></ul></div>
      <div class="scn wait"><b>C · Rien de clair</b>
        <ul class="clean"><li>Mèches dans les deux sens, aucune clôture au-delà de la FVG contraire ni du breaker.</li>
        <li><b>Pas de trade.</b> L'annonce n'est pas une obligation : on attend le prochain scénario.</li></ul></div>
    </div>
    <h3 style="margin-top:16px">Risque, spécial annonce</h3>
    <ul class="clean">
      <li>Lot <b>0,01</b>, comme toujours. Pas plus parce que « ça va bouger ».</li>
      <li><b>Stop loss</b> derrière l'extrême du spike (la dernière impulsion), avec une marge pour le spread élargi.</li>
      <li>Si ce stop rend le risque trop large par rapport à ton plan, <b>pas de trade</b>.</li>
      <li>Breakeven à <b>1R</b>, objectif <b>1,5R</b>. Un seul essai sur l'annonce : si tu perds, c'est terminé pour ce marché aujourd'hui.</li>
      <li>Dans le journal, coche « Hors session » si tu as tradé en dehors de tes sessions.</li>
    </ul>`}
  </div>`;
}

/* ═════════ page ═════════ */
function pageCal() {
  const today = isoToday();
  const sync = DB.get("calSync", {});
  const fileMode = !/^https?:/.test(location.protocol);
  const all = getEvents().slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const vis = all.filter((e) => e.prem !== false || CAL.showSecond);
  const up = vis.filter((e) => e.date >= today), past = vis.filter((e) => e.date < today && e.date >= addDays(today, -14)).reverse();
  const next = all.filter((e) => e.prem !== false && minutesUntil(e) > -15).sort((a, b) => minutesUntil(a) - minutesUntil(b))[0];
  const byDay = {};
  up.forEach((e) => (byDay[e.date] = byDay[e.date] || []).push(e));
  const secN = all.filter((e) => e.prem === false && e.date >= today).length;
  const evCard = (e) => {
    const f = sessionFlag(e.time), m = minutesUntil(e), prem = e.prem !== false;
    const when = m > 0 && m < 1440 * 7 ? `dans ${fmtDur(m)}` : m <= 0 && m > -90 ? "en cours" : "";
    return `<div class="ev ${prem ? "" : "second"}">
      <div class="ev-time">${esc(e.time || "--:--")}</div>
      <div class="ev-body">
        <div class="ev-title">${esc(e.title)}${e.detail && e.detail !== e.title ? `<small>${esc(e.detail)}</small>` : ""}</div>
        <div class="chips"><span class="chip" title="Marchés concernés : ${esc(evMarkets(e).join(", "))}">${evCur(e)}</span><span class="chip ${f.k === "red" ? "red" : f.k === "warn" ? "gold" : "dim"}">${f.t}</span>${prem ? "" : '<span class="chip dim">secondaire</span>'}${when ? `<span class="chip">${when}</span>` : ""}
          <span class="chip dim">Consensus : ${esc(e.forecast || "—")}</span><span class="chip dim">Précédent : ${esc(e.previous || "—")}</span>${e.actual ? `<span class="chip ok">Réel : ${esc(e.actual)}</span>` : ""}</div>
        ${prem ? `<button class="btn ghost plan-btn" data-plan="${e.id}">${CAL.open[e.id] ? "Masquer le plan" : "Voir le plan pour trader l'annonce"}</button>${CAL.open[e.id] ? planHtml(e) : ""}` : ""}
      </div>
      ${e.source === "manuel" ? `<button class="icon-btn" data-del="${e.id}" title="Retirer cette annonce" aria-label="Retirer cette annonce">✕</button>` : "<span></span>"}
    </div>`;
  };
  const syncTxt = fileMode ? "Mode fichier : le suivi automatique marche seulement avec la version en ligne ou le lanceur."
    : sync.ok ? `Suivi automatique actif · mis à jour ${new Date(sync.at).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })} · toutes les 30 min`
    : sync.error ? `Suivi automatique en erreur (${esc(sync.error)}) · nouvelle tentative dans 30 min` : "Synchronisation…";
  return `
  ${pageHead("Calendrier", "Annonces de la semaine", "Les annonces qui font bouger tes marchés, suivies automatiquement, avec un plan pour chacune. Heures de Toronto. Jamais de prédiction.",
    `<div class="actions"><button class="btn ghost" id="calRefresh" ${fileMode ? "disabled" : ""}>${svg("refresh")}<span>Actualiser</span></button><button class="btn ${DB.get("notifOn", false) ? "red" : "ghost"}" id="calNotif">${DB.get("notifOn", false) ? "Alerte 30 min avant : activée" : "M'alerter 30 min avant"}</button></div>`)}
  <p class="note" style="margin:-6px 0 14px"><span class="dot ${sync.ok && !fileMode ? "on" : ""}"></span>${syncTxt}</p>
  ${next ? `<section class="card hot nextev" style="margin-bottom:16px">
      <div class="kicker">Prochaine annonce premium</div>
      <div class="nextev-row"><div><div class="nextev-t">${esc(next.title)}</div><div class="note">${esc(dateFr(next.date))} à ${esc(next.time)} · ${sessionFlag(next.time).t}</div></div>
      <div class="nextev-cd">${minutesUntil(next) > 0 ? fmtDur(minutesUntil(next)) : "maintenant"}</div></div>
    </section>` : ""}
  ${typeof dayRiskCard === "function" ? dayRiskCard() : ""}
  <div class="rule" style="margin-bottom:16px">${svg("warn", "ic")}<div><b>Prudence autour de chaque annonce :</b> spreads élargis et mouvements violents possibles dans les deux sens au moment de la publication. Le plan ne dit jamais dans quel sens ça va partir : il te dit quoi attendre avant d'agir.</div></div>
  <div class="grid g3">
    <section class="card span2">
      <div class="sec-head"><h2 style="margin:0">À venir</h2>${secN ? `<label class="chip-ck"><input type="checkbox" id="calSecond" ${CAL.showSecond ? "checked" : ""}><span>Afficher les secondaires (${secN})</span></label>` : ""}</div>
      ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, evs]) => `<div class="ev-day"><div class="kicker" style="margin:10px 0 8px">${d === today ? "Aujourd'hui · " : ""}${dateFr(d)}</div>${evs.map(evCard).join("")}</div>`).join("")
        : `<div class="empty"><p>${fileMode ? "Aucune annonce enregistrée. Ajoute-les à la main ci-contre." : "Aucune annonce premium à venir cette semaine dans le calendrier."}</p></div>`}
      ${past.length ? `<details class="past"><summary>Annonces des 14 derniers jours (${past.length})</summary>${past.map((e) => `<div class="kicker" style="margin:10px 0 6px">${dateFr(e.date)}</div>${evCard(e)}`).join("")}</details>` : ""}
    </section>
    <div class="grid" style="align-content:start">
      <section class="card">
        <h2>Ce qui est suivi</h2>
        <ul class="clean">
          <li><b>Premium</b> (avec plan) : toutes les annonces américaines à fort impact (FOMC, NFP, CPI, PPI, PCE, PIB, ventes au détail, ISM…) et les discours du président de la Fed.</li>
          <li><b>EUR, GBP, AUD, CAD</b> : seulement les annonces à fort impact, pour EURUSD, GBPUSD et AUDCAD.</li>
          <li><b>Secondaires</b> : impact moyen, masquées par défaut.</li>
          <li>Source : calendrier public de Forex Factory, semaine en cours.</li>
        </ul>
      </section>
      <section class="card">
        <h2>Ajouter à la main</h2>
        <form id="evForm" class="fields" autocomplete="off">
          <label class="field"><span>Annonce</span><select name="kind">${KINDS.map((x) => `<option value="${x.k}">${x.nom}</option>`).join("")}</select></label>
          <div class="row2"><label class="field"><span>Date</span><input type="date" name="date" value="${today}" required></label>
          <label class="field"><span>Heure (Toronto)</span><input type="time" name="time" value="08:30"></label></div>
          <div class="row2"><label class="field"><span>Consensus</span><input name="forecast" placeholder="ex. 0,3 %"></label>
          <label class="field"><span>Précédent</span><input name="previous" placeholder="ex. 0,2 %"></label></div>
          <button class="btn" type="submit">Ajouter</button>
        </form>
        ${fileMode ? `<p class="note" style="margin-top:10px">Ou <a href="${FF_URL}" target="_blank" rel="noopener noreferrer" class="lnk">ouvre le fichier de la semaine</a>, enregistre-le (Ctrl+S) et importe-le : <label class="lnk" style="cursor:pointer">importer<input type="file" accept=".json,application/json" id="ffFile" hidden></label>.</p>` : ""}
      </section>
    </div>
  </div>`;
}

BINDS.calendrier = (view) => {
  if (typeof bindDayRisk === "function") bindDayRisk(view);
  view.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { setEvents(getEvents().filter((e) => e.id !== b.dataset.del)); render(); }));
  view.querySelectorAll("[data-plan]").forEach((b) => b.addEventListener("click", () => { CAL.open[b.dataset.plan] = !CAL.open[b.dataset.plan]; const y = window.scrollY; render(); window.scrollTo(0, y); }));
  const sc = view.querySelector("#calSecond"); sc && sc.addEventListener("change", () => { CAL.showSecond = sc.checked; render(); });
  const rf = view.querySelector("#calRefresh");
  rf && rf.addEventListener("click", async () => { rf.disabled = true; const s = await calSync(true); toast(s.ok ? `Calendrier à jour : ${s.n} annonce(s) premium cette semaine.` : "Calendrier indisponible : " + (s.error || "erreur")); render(); });
  view.querySelector("#calNotif").addEventListener("click", async () => {
    const on = !DB.get("notifOn", false);
    if (on && "Notification" in window && Notification.permission === "default") { try { await Notification.requestPermission(); } catch (e) { /* refusé */ } }
    DB.set("notifOn", on);
    toast(on ? "Alerte activée : je te préviens 30 min avant chaque annonce premium, tant que la plateforme est ouverte." : "Alerte désactivée.");
    render();
  });
  const ff = view.querySelector("#ffFile");
  ff && ff.addEventListener("change", async () => {
    const f = ff.files[0]; if (!f) return;
    try { const n = mergeFF(JSON.parse(await f.text())); toast(`${n} annonce(s) premium importée(s).`); render(); }
    catch (e) { toast("Ce fichier n'est pas le calendrier attendu."); }
  });
  const fm = view.querySelector("#evForm");
  fm && fm.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(fm), kd = KINDS.find((x) => x.k === fd.get("kind")) || GENERIC;
    setEvents([...getEvents(), { id: uid(), title: kd.nom, kind: kd.k, date: fd.get("date"), time: fd.get("time") || "", forecast: fd.get("forecast") || "", previous: fd.get("previous") || "", prem: true, source: "manuel" }]);
    toast("Annonce ajoutée."); render();
  });
};
PAGES.calendrier = pageCal;

/* suivi automatique : au démarrage puis toutes les 30 min ; alerte vérifiée chaque minute */
document.addEventListener("juv:ready", () => {
  calSync(false).then((s) => { if (s && s.ok && current() === "calendrier") render(); });
  setInterval(() => calSync(true).then(() => { if (current() === "calendrier") { const y = window.scrollY; render(); window.scrollTo(0, y); } }), 30 * 60000);
  setInterval(notifyCheck, 60000);
  setTimeout(notifyCheck, 3000);
});
