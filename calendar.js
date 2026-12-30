/* Module F — Calendrier économique : suivi automatique des annonces qui font bouger ses marchés (USD, EUR, GBP, AUD, CAD),
   et un plan détaillé pour trader chaque annonce avec SA méthode. Jamais de prédiction : des scénarios si / alors. */
"use strict";

const FF_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const CAL = { showSecond: false, open: {}, sel: null, off: 0 }; // sel : jour choisi (vide = aujourd'hui), off : semaines de décalage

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
/* ce que le navigateur permet vraiment : "granted", "denied", "default" (pas encore demandé) ou "none" (impossible ici) */
const notifPerm = () => ("Notification" in window ? Notification.permission : "none");
/* Android n'accepte les notifications que par le service worker ; l'ordinateur accepte les deux. Renvoie true si elle est partie. */
async function showNotif(title, body, tag, url = "./#calendrier") {
  if (notifPerm() !== "granted") return false;
  const opt = { body, tag, icon: "icons/icon-192.png", requireInteraction: true, data: { url } };
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg && reg.active) { await reg.showNotification(title, opt); return true; }
    const n = new Notification(title, opt);
    n.onclick = () => { window.focus(); location.hash = url.split("#")[1] || "calendrier"; n.close(); };
    return true;
  } catch (e) { return false; }
}
/* rappels dans l'agenda du téléphone ou de l'ordinateur : ils sonnent même application fermée */
function torontoUTC(date, time) { // heure de Toronto → instant réel, été comme hiver
  const t = Date.parse(`${date}T${time}:00Z`);
  for (const h of [4, 5]) { const d = new Date(t + h * 36e5), p = torontoParts(d.toISOString()); if (p.date === date && p.time === time) return d; }
  return new Date(t + 5 * 36e5);
}
const agendaEvents = () => uniqEv(getEvents().filter((e) => e.prem !== false && e.time && minutesUntil(e) > 0)).sort((a, b) => minutesUntil(a) - minutesUntil(b));
function toICS(list) {
  const z = (d) => d.toISOString().replace(/[-:]|\.\d{3}/g, ""), t = (s) => String(s).replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
  // une ligne d'agenda ne dépasse pas 75 octets : la suite continue sur la ligne d'après
  const fold = (l) => { const enc = new TextEncoder(); let out = "", n = 0; for (const c of l) { const b = enc.encode(c).length; if (n + b > 73) { out += "\r\n "; n = 1; } out += c; n += b; } return out; };
  const ev = (e) => { const a = torontoUTC(e.date, e.time); return ["BEGIN:VEVENT", `UID:${e.id}@juv-trading`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(a)}`, `DTEND:${z(new Date(+a + 15 * 6e4))}`, `SUMMARY:${t("Annonce : " + e.title)}`,
    `DESCRIPTION:${t(`Attendu ${e.forecast || "—"}, précédent ${e.previous || "—"}. Plus de nouvelle entrée 30 min avant. Pas d'entrée sur le spike.`)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT30M", `DESCRIPTION:${t(`Dans 30 min : ${e.title}. Plus de nouvelle entrée.`)}`, "END:VALARM", "END:VEVENT"]; };
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Juv Trading//Annonces//FR", "CALSCALE:GREGORIAN", ...list.flatMap(ev), "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
function notifyCheck() {
  if (!DB.get("notifOn", false)) return;
  const done = DB.get("notified", []);
  uniqEv(getEvents().filter((e) => e.prem !== false && e.time)).forEach((e) => {
    const m = minutesUntil(e);
    if (m > 0 && m <= 30 && !done.includes(e.id)) {
      done.push(e.id);
      const body = `${e.time} (Toronto) · consensus ${e.forecast || "—"} · précédent ${e.previous || "—"}. Plus de nouvelle entrée maintenant : ouvre ton plan d'annonce.`;
      showNotif(`Annonce dans ${m} min : ${e.title}`, body, e.id);
      toast(`Annonce dans ${m} min : ${e.title}`, 6000);
    }
  });
  DB.set("notified", done.slice(-200));
}

/* ═════════ le plan pour trader l'annonce ═════════ */
/* un marché = une étiquette : ce que dit ta préparation de ce jour-là */
function prepChip(m, date) {
  const p = getPrep(date, m), tr = Object.keys(p).length ? prepTrend(p) : null;
  if (tr === 1 || tr === -1) return `<span class="chip ${tr === 1 ? "ok" : "red"}">${m} ${tr === 1 ? "▲ achats" : "▼ ventes"}${p.zTop ? ` · ${esc(p.zoneTf || "")} ${esc(p.zBot)}–${esc(p.zTop)}` : ""}</span>`;
  return `<span class="chip dim">${m} · ${tr === 0 ? "pas de FVG, pas de trade" : "à préparer"}</span>`;
}
/* « condition → effet. Autre condition → l'inverse. » devient deux cartes avec des flèches */
function reactCards(kd, cur) {
  let [a, b] = kd.canal.split(/\.\s+/).map((x) => (x || "").split("→")[0].trim());
  if (/^(Plus|Moins)$/.test(b)) b = a.replace(/^\S+/, b); else if (/^Plus /.test(b)) b = a.replace(/plus \S+/i, b.toLowerCase()); // « Plus basse » → « Inflation plus basse que prévu »
  const mk = cur === "USD" ? [["Dollar", 1], ["Or", -1], ["BTC", -1], ["EURUSD", -1], ["GBPUSD", -1]]
    : [[cur, 1], ...MK.filter((m) => !m.ref && m.cur.includes(cur)).map((m) => [m.id, m.id.startsWith(cur) ? 1 : -1])];
  const card = (t, s) => `<div class="rc"><b>${esc(t)}</b><div class="rc-m">${mk.map(([n, d]) => `<span class="${d * s > 0 ? "up" : "dn"}">${n} <i>${d * s > 0 ? "▲" : "▼"}</i></span>`).join("")}</div></div>`;
  return `<div class="rcs">${card(a, 1)}${card(b, -1)}</div>`;
}
function planHtml(e) {
  const us = evCur(e) === "USD", kd = us ? KINDS.find((x) => x.k === e.kind) || kindOf(e.detail || e.title) : foreignKind(evCur(e), e.title), ems = evMarkets(e);
  const f = sessionFlag(e.time), T = toMin(e.time), at = (d) => fromMin(T + d);
  const same = getEvents().filter((x) => x.date === e.date && x.time === e.time && x.id !== e.id && x.prem !== false);
  const outSession = f.after || (f.before && f.gap > 60);
  const fin = fromMin(Math.max(T + 60, f.s ? f.s.b : 0));
  const step = (h, t, s, c = "") => `<div class="pst ${c}"><time>${h}</time><b>${t}</b><span>${s}</span></div>`;
  return `<div class="plan">
    <h3>Réaction fréquente <small>pas une règle : on ne parie jamais sur le chiffre</small></h3>
    ${reactCards(kd, evCur(e))}
    ${same.length ? `<p class="note">Même heure : ${same.map((x) => esc(x.title)).join(", ")}. Les réactions s'additionnent.</p>` : ""}
    <h3>Ta préparation <a href="#preparation" class="lnk">ouvrir</a></h3>
    <div class="chips">${ems.map((m) => prepChip(m, e.date)).join("")}</div>
    ${outSession ? `<div class="plan-no">${svg("stop")}<div><b>Hors de tes sessions : tu ne la trades pas.</b><span>Position ouverte ? Breakeven ou fermée avant ${esc(e.time)}. Le lendemain, revérifie ta FVG H4 : la bougie de l'annonce peut l'avoir cassée.</span></div></div>` : `
    <h3>Minute par minute</h3>
    <div class="psts">
      ${step(at(-60), "Prépare", "FVG, Fibonacci, Asie et Londres tracés")}
      ${step(at(-30), "Plus d'entrée", "Trade ouvert : BE ou fermé")}
      ${step(at(-15), "Note le range", "Haut et bas en M15")}
      ${step(esc(e.time), "Ne touche à rien", "Spreads élargis, mèches", "hot")}
      ${step(at(15), "Lis la bougie", "Quelle liquidité est prise ?")}
      ${step(`${at(30)}–${fin}`, "Entrée possible", "Avec ta confirmation complète", "go")}
    </div>
    <h3>Trois scénarios</h3>
    <div class="scs">
      <div class="sc3 go"><i>A</i><b>Le spike prend la liquidité, puis repart dans ton sens</b><span>Clôture ${ltfT()} au-delà ${RULE.confs.length === 2 ? "de l'IFVG ou du breaker" : RULE.confs[0] === "IFVG" ? "de l'IFVG" : "du breaker"}</span><em>J'entre, <a href="#checklist" class="lnk">checklist</a> complète</em></div>
      <div class="sc3 no"><i>B</i><b>L'annonce casse ta FVG</b><span>Clôture H4 au-delà : plus de tendance</span><em>Pas de trade aujourd'hui</em></div>
      <div class="sc3"><i>C</i><b>Rien de clair</b><span>Mèches des deux côtés, aucune clôture</span><em>Pas de trade, j'attends</em></div>
    </div>
    <div class="chips plan-risk"><span class="chip">${PLAN.risk ? "Risque" : "Lot"} ${PLAN.risk ? String(PLAN.risk).replace(".", ",") + " %" : lotT()}</span><span class="chip">Stop derrière le spike</span><span class="chip">BE à 1R</span><span class="chip">Objectif ${rT(PLAN.tp)}</span><span class="chip">1 seul essai</span></div>`}
    <details class="more"><summary>Comprendre l'annonce</summary>
      <ul class="clean">
        <li><b>${esc(kd.nom || e.title)}</b>${e.detail && e.detail !== e.title ? ` (${esc(e.detail)})` : ""} : ${esc(kd.mesure)}</li>
        <li>${esc(kd.lire)}</li>
        <li>${esc(kd.canal)}</li>
        <li>Si le marché avait déjà anticipé, il peut faire l'inverse.</li>
        ${us ? "<li>Le BTC réagit souvent plus fort et plus longtemps que l'or ; l'or fait souvent une mèche dans les deux sens avant de choisir.</li>" : ""}
        ${outSession ? "" : `<li>Le <b>range pré-annonce</b>, c'est la liquidité que le spike va probablement aller chercher. Regarde aussi l'Asie et le PDH / PDL.</li>
        <li>Le stop va derrière l'extrême du spike, avec une marge pour le spread élargi. S'il rend le risque trop large pour ton plan : <b>pas de trade</b>.</li>
        <li>Si tu perds l'essai, c'est terminé pour ce marché aujourd'hui. Et l'annonce n'est jamais une obligation.</li>`}
      </ul></details>
  </div>`;
}

/* ═════════ page : deux semaines d'un coup d'œil, puis le jour choisi ═════════ */
const CJ = ["lun", "mar", "mer", "jeu", "ven", "sam", "dim"];
/* le verdict d'un jour, avec TON plan : mardi à jeudi, synthétiques le samedi */
function dayVerdict(d) {
  const q = dayQuality(d), wd = weekdayOf(d);
  if (wd === 0 || wd === 6) {
    const mine = q.reasons.filter((r) => r.mine), k = mine.some((r) => r.k === "bad") ? "bad" : mine.length ? "warn" : "off";
    return { k, court: k === "bad" ? "Éviter" : k === "warn" ? "Prudence" : wd === 6 ? "Synthét." : "Repos", t: k === "bad" ? "Pas de trade" : k === "warn" ? "Prudence" : wd === 6 ? "Synthétiques" : "Repos", s: wd === 6 ? "Seulement les Volatility, si tu trades" : "Le bon moment pour préparer ta semaine", R: mine };
  }
  if (q.k === "bad") return { k: "bad", court: "Éviter", t: "Pas de trade", s: "Marché vide ou facile à manipuler", R: q.reasons };
  if (wd === 1 || wd === 5) return { k: "off", court: "Hors plan", t: "Hors plan", s: "Tes jours : mardi, mercredi, jeudi", R: q.reasons };
  if (q.k === "warn") return { k: "warn", court: "Prudence", t: "Prudence", s: "Plan réduit, règles d'annonce", R: q.reasons };
  return { k: "ok", court: "Bon jour", t: "Feu vert", s: "Conditions normales : ta checklist décide", R: [] };
}
const VI = { bad: "✕", warn: "!", ok: "✓", off: "–" };
const visEvents = (d) => getEvents().filter((e) => e.date === d && (e.prem !== false || CAL.showSecond)).sort((a, b) => (a.time || "").localeCompare(b.time || ""));

function calGrid(from, sel) {
  const today = isoToday();
  const cell = (d, i) => {
    const v = dayVerdict(d), n = eventsOn(d).length;
    return `<button class="cd cd-${v.k} ${d === sel ? "sel" : ""} ${d === today ? "now" : ""} ${d < today ? "old" : ""}" data-day="${d}" aria-pressed="${d === sel}" aria-label="${esc(dateFr(d))} : ${v.t}${n ? `, ${n} annonce${n > 1 ? "s" : ""}` : ""}">
      <small>${CJ[i % 7]}</small><b>${+d.slice(8)}</b><span class="cd-v"><i>${VI[v.k]}</i><em>${v.court}</em></span><span class="cd-e">${"<u></u>".repeat(Math.min(n, 4))}</span></button>`;
  };
  const m1 = dateFr(from).split(" ").slice(2).join(" "), m2 = dateFr(addDays(from, 13)).split(" ").slice(2).join(" ");
  return `<section class="card calg">
    <div class="calg-h"><button class="icon-btn" data-wk="-1" aria-label="Semaine précédente">‹</button><b>${m1 === m2 ? m1 : `${m1} – ${m2}`}</b><button class="icon-btn" data-wk="1" aria-label="Semaine suivante">›</button>${CAL.off || sel !== today ? '<button class="btn ghost" data-wk="0">Aujourd\'hui</button>' : ""}</div>
    <div class="cds">${Array.from({ length: 14 }, (_, i) => cell(addDays(from, i), i)).join("")}</div>
    <div class="calg-l"><span class="k-ok">✓ bon jour</span><span class="k-warn">! prudence</span><span class="k-bad">✕ à éviter</span><span>– hors plan</span><span><u></u> annonce</span></div>
  </section>`;
}
/* la journée en une ligne : tes sessions, les annonces, l'heure qu'il est */
function dayLine(d, evs) {
  const pc = (m) => ((m / 1440) * 100).toFixed(2), groups = {};
  evs.filter((e) => e.time).forEach((e) => (groups[e.time] = groups[e.time] || []).push(e));
  const last = [-999, -999, -999], wd = weekdayOf(d);
  const pins = Object.entries(groups).map(([t, l]) => {
    const m = toMin(t); let r = last.findIndex((x) => m - x >= 190); if (r < 0) r = 2; last[r] = m;
    return `<span class="pin ${l.some((e) => e.prem !== false) ? "" : "sec"}" style="left:${pc(m)}%;--r:${r}" title="${esc(l.map((e) => e.title).join(", "))}"><i>${t}</i></span>`;
  }).join("");
  return `<div class="dl" style="--rows:${Math.max(0, ...last.map((x, i) => (x >= 0 ? i + 1 : 0)))}"><div class="dl-t">
    ${wd >= 1 && wd <= 5 ? SESSIONS.map((s) => `<div class="dl-s" style="left:${pc(s.a)}%;width:${pc(s.b - s.a)}%"><span>${s.court}</span></div>`).join("") : ""}
    ${pins}${d === isoToday() ? `<div class="dl-n" style="left:${pc(torontoNow().mins)}%"></div>` : ""}</div>
    <div class="dl-h">${[0, 6, 12, 18, 24].map((h) => `<span>${String(h).padStart(2, "0")}h</span>`).join("")}</div></div>`;
}
function evRow(e) {
  const f = sessionFlag(e.time), m = minutesUntil(e), prem = e.prem !== false, open = prem && CAL.open[e.id];
  const flag = f.in ? ["red", "Pendant " + f.s.court] : f.end ? ["gold", "Fin de " + f.s.court] : f.before && f.gap <= 60 ? ["gold", "Juste avant " + f.s.court] : ["dim", e.time ? "Hors session" : "Heure inconnue"];
  const when = m > 0 && m < 1440 ? `dans ${fmtDur(m)}` : m <= 0 && m > -90 ? "en cours" : "";
  const num = (l, v, c = "") => `<div class="${c}"><small>${l}</small><b>${esc(v || "—")}</b></div>`;
  return `<article class="er ${prem ? "" : "sec"} ${open ? "open" : ""}">
    <div class="er-t">${esc(e.time || "--:--")}</div>
    <div class="er-b"><b>${esc(e.title)}</b><div class="chips"><span class="chip ${flag[0]}">${flag[1]}</span><span class="chip dim" title="Marchés : ${esc(evMarkets(e).join(", "))}">${evCur(e)}</span>${prem ? "" : '<span class="chip dim">secondaire</span>'}${when ? `<span class="chip">${when}</span>` : ""}</div></div>
    <div class="er-n">${num("Précédent", e.previous)}${num("Attendu", e.forecast)}${num("Réel", e.actual, e.actual ? "real" : "")}</div>
    <div class="er-a">${prem ? `<button class="btn ${open ? "" : "ghost"}" data-plan="${esc(e.id)}" aria-expanded="${!!open}">${open ? "Fermer" : "Mon plan"}</button>` : ""}${e.source === "manuel" ? `<button class="icon-btn" data-del="${esc(e.id)}" title="Retirer cette annonce" aria-label="Retirer cette annonce">✕</button>` : ""}</div>
    ${open ? planHtml(e) : ""}</article>`;
}
function calDay(sel) {
  const v = dayVerdict(sel), evs = visEvents(sel), today = isoToday(), [jour, , ...mois] = dateFr(sel).split(" ");
  const nSec = getEvents().filter((e) => e.date === sel && e.prem === false).length;
  // les annonces sont déjà listées dessous : une seule étiquette pour toutes
  const nEv = v.R.filter((r) => r.ev).length, tags = [...v.R.filter((r) => !r.ev), ...(nEv ? [{ k: "warn", s: `${nEv} annonce${nEv > 1 ? "s" : ""} en session` }] : [])];
  const feedEnd = addDays(mondayOf(today), 6);
  const none = sel > feedEnd ? "Annonces pas encore publiées : le calendrier suit une semaine à la fois." : nSec && !CAL.showSecond ? "Aucune annonce importante ce jour-là." : "Aucune annonce ce jour-là.";
  return `<section class="card cday v-${v.k}">
    <div class="cday-h"><div class="cday-d"><small>${sel === today ? "aujourd'hui" : esc(jour)}</small><b>${+sel.slice(8)}</b><small>${esc(mois.join(" "))}</small></div>
      <div class="cday-v"><strong>${v.t}</strong><p>${v.s}</p>
      ${v.R.length ? `<div class="chips">${tags.map((r) => `<span class="chip ${r.k === "bad" ? "red" : "gold"}">${esc(r.s || r.t)}</span>`).join("")}</div>` : ""}</div></div>
    ${v.R.length ? `<details class="more"><summary>Pourquoi ?</summary><ul class="clean">${v.R.map((r) => `<li>${esc(r.t)}</li>`).join("")}</ul></details>` : ""}
    ${dayLine(sel, evs)}
    <div class="cday-e"><h2>Annonces</h2>${nSec ? `<label class="chip-ck"><input type="checkbox" id="calSecond" ${CAL.showSecond ? "checked" : ""}><span>Secondaires (${nSec})</span></label>` : ""}</div>
    ${evs.length ? evs.map(evRow).join("") : `<p class="cday-0">${none}</p>`}
  </section>`;
}
function alertCard() {
  const on = DB.get("notifOn", false), p = notifPerm(), n = agendaEvents().length;
  const etat = p === "denied" ? `<b class="k-bad">Bloquées par ce navigateur.</b> Autorise-les : clique sur l'icône à gauche de l'adresse du site → Notifications → Autoriser, puis recharge la page.`
    : p === "none" ? `<b class="k-bad">Pas possibles ici.</b> Sur iPhone, ajoute d'abord l'application à l'écran d'accueil et ouvre-la de là.`
    : on && p === "granted" ? `<b class="k-ok">Actives sur cet appareil</b>, tant que l'application est ouverte.`
    : `Pas encore activées sur cet appareil.`;
  return `<details class="card" id="alertCard" ${CAL.alert ? "open" : ""}><summary>Mes alertes 30 min avant</summary>
    <h3>Application fermée : ton agenda</h3>
    <p class="note">Le plus sûr : ton agenda te prévient, même application fermée. Vérifie sur la première annonce que le rappel de 30 min est bien là. À refaire chaque semaine.</p>
    <div class="actions"><button class="btn red" id="calIcs" ${n ? "" : "disabled"}>${n ? `Ajouter ${n} annonce${n > 1 ? "s" : ""} à mon agenda` : "Aucune annonce à venir"}</button></div>
    <h3>Application ouverte : notification</h3>
    <p class="note">${etat}</p>
    <div class="actions"><button class="btn ghost" id="notifTest">Tester maintenant</button></div></details>`;
}
function pageCal() {
  const today = isoToday(), sync = DB.get("calSync", {}), fileMode = !/^https?:/.test(location.protocol), notif = DB.get("notifOn", false), blocked = notif && notifPerm() !== "granted";
  const sel = CAL.sel || today, from = addDays(mondayOf(today), 7 * (CAL.off || 0));
  const next = getEvents().filter((e) => e.prem !== false && minutesUntil(e) > -15).sort((a, b) => minutesUntil(a) - minutesUntil(b))[0];
  const syncTxt = fileMode ? "Suivi automatique : seulement en ligne ou avec le lanceur"
    : sync.ok ? `À jour, ${new Date(sync.at).toLocaleTimeString("fr-CA", { hour: "2-digit", minute: "2-digit" })}`
    : sync.error ? `Suivi en erreur (${esc(sync.error)}), nouvel essai dans 30 min` : "Mise à jour…";
  return `
  ${pageHead("Calendrier", "Je trade ou pas ?", "Choisis un jour. Heures de Toronto.",
    `<div class="actions"><button class="btn ${notif && !blocked ? "red" : "ghost"}" id="calNotif" aria-pressed="${notif}">${blocked ? "Alerte bloquée" : notif ? "Alerte 30 min activée" : "M'alerter 30 min avant"}</button><button class="btn ghost" id="calRefresh" ${fileMode ? "disabled" : ""}>${svg("refresh")}<span>Actualiser</span></button></div>`)}
  <p class="note cal-s"><span class="dot ${sync.ok && !fileMode ? "on" : ""}"></span>${syncTxt}</p>
  ${next ? `<button class="nx" data-day="${next.date}"><span><small>Prochaine annonce</small><b>${esc(next.title)}</b><em>${esc(dateFr(next.date))} · ${esc(next.time)}</em></span><strong>${minutesUntil(next) > 0 ? fmtDur(minutesUntil(next)) : "maintenant"}</strong></button>` : ""}
  ${pointHtml()}
  <div class="calw">${calGrid(from, sel)}${calDay(sel)}</div>
  <div class="grid calt">
    ${alertCard()}
    ${dayRiskTool(sel)}
    <details class="card"><summary>Ajouter une annonce</summary>
      <form id="evForm" class="fields" autocomplete="off">
        <label class="field"><span>Annonce</span><select name="kind">${KINDS.map((x) => `<option value="${x.k}">${x.nom}</option>`).join("")}</select></label>
        <label class="field"><span>Date</span><input type="date" name="date" value="${sel}" required></label>
        <label class="field"><span>Heure (Toronto)</span><input type="time" name="time" value="08:30"></label>
        <label class="field"><span>Attendu</span><input name="forecast" placeholder="ex. 0,3 %"></label>
        <label class="field"><span>Précédent</span><input name="previous" placeholder="ex. 0,2 %"></label>
        <button class="btn" type="submit">Ajouter</button>
      </form>
      ${fileMode ? `<p class="note" style="margin-top:10px">Ou <a href="${FF_URL}" target="_blank" rel="noopener noreferrer" class="lnk">ouvre le fichier de la semaine</a>, enregistre-le (Ctrl+S) et importe-le : <label class="lnk" style="cursor:pointer">importer<input type="file" accept=".json,application/json" id="ffFile" hidden></label>.</p>` : ""}
    </details>
    <details class="card"><summary>Ce qui est suivi</summary>
      <ul class="clean">
        <li><b>Dollar :</b> toutes les annonces à fort impact (FOMC, NFP, CPI, PPI, PCE, PIB, ventes au détail, ISM…) et les discours du président de la Fed.</li>
        <li><b>EUR, GBP, AUD, CAD :</b> fort impact seulement, pour EURUSD, GBPUSD et AUDCAD.</li>
        <li><b>Secondaires :</b> impact moyen, masquées par défaut.</li>
        <li>Source : Forex Factory, semaine en cours. Jamais de prédiction.</li>
      </ul></details>
  </div>`;
}

BINDS.calendrier = (view) => {
  if (typeof bindDayRisk === "function") bindDayRisk(view);
  bindPoint(view);
  const keep = () => { const y = window.scrollY; render(); window.scrollTo(0, y); };
  view.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => {
    const d = b.dataset.day, wk = Math.round((Date.parse(mondayOf(d)) - Date.parse(mondayOf(isoToday()))) / 6048e5);
    CAL.sel = d === isoToday() ? null : d;
    if (wk < CAL.off || wk > CAL.off + 1) CAL.off = wk;
    keep();
    const c = document.querySelector(".cday"); // sur téléphone, le détail est sous la grille
    if (c && c.getBoundingClientRect().top > window.innerHeight * 0.6) c.scrollIntoView({ behavior: "smooth", block: "center" });
  }));
  view.querySelectorAll("[data-wk]").forEach((b) => b.addEventListener("click", () => { const n = +b.dataset.wk; if (n) CAL.off += n; else { CAL.off = 0; CAL.sel = null; } keep(); }));
  view.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => { setEvents(getEvents().filter((e) => e.id !== b.dataset.del)); render(); }));
  view.querySelectorAll("[data-plan]").forEach((b) => b.addEventListener("click", () => { CAL.open[b.dataset.plan] = !CAL.open[b.dataset.plan]; const y = window.scrollY; render(); window.scrollTo(0, y); }));
  const sc = view.querySelector("#calSecond"); sc && sc.addEventListener("change", () => { CAL.showSecond = sc.checked; keep(); });
  const rf = view.querySelector("#calRefresh");
  rf && rf.addEventListener("click", async () => { rf.disabled = true; const s = await calSync(true); toast(s.ok ? `Calendrier à jour : ${s.n} annonce(s) premium cette semaine.` : "Calendrier indisponible : " + (s.error || "erreur")); render(); });
  view.querySelector("#calNotif").addEventListener("click", async () => {
    const on = !DB.get("notifOn", false);
    if (on) { await tryNotif(); return; }
    DB.set("notifOn", false); toast("Alerte désactivée."); keep();
  });
  /* on ne dit « activée » que si une vraie notification est partie */
  async function tryNotif() {
    if (notifPerm() === "default") { try { await Notification.requestPermission(); } catch (e) { /* refusé */ } }
    const ok = await showNotif("Juv Trading : alerte de test", "Si tu vois ce message, tes alertes marchent sur cet appareil.", "test");
    if (ok) DB.set("notifOn", true);
    CAL.alert = true;
    toast(ok ? "Notification de test envoyée. Tu ne la vois pas ? Vérifie les notifications de ton appareil et le mode Ne pas déranger." : "Ce navigateur bloque les notifications : regarde « Mes alertes » en bas.", 7000);
    keep();
  }
  view.querySelector("#notifTest").addEventListener("click", tryNotif);
  view.querySelector("#alertCard").addEventListener("toggle", (e) => { CAL.alert = e.target.open; });
  view.querySelector("#calIcs").addEventListener("click", () => {
    download(`juv-annonces-${isoToday()}.ics`, toICS(agendaEvents()), "text/calendar");
    toast("Ouvre le fichier et accepte l'ajout à ton agenda.", 6000);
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
    CAL.sel = fd.get("date"); toast("Annonce ajoutée."); render();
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
