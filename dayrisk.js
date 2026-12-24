/* Qualité du jour : repère les journées où le marché est vide ou facile à manipuler.
   Niveau « À éviter » (pas de trade), « Prudence » (plan réduit, suivre le plan d'annonce) ou « Bon ».
   Sources : calendrier NYSE 2026-2027, jours fériés britanniques, annonces du calendrier, et les jours que tu marques toi-même. */
"use strict";

const US_HOLIDAYS = {
  "2026-01-01": "Jour de l'An", "2026-01-19": "Martin Luther King Day", "2026-02-16": "Presidents' Day", "2026-04-03": "Vendredi saint",
  "2026-05-25": "Memorial Day", "2026-06-19": "Juneteenth", "2026-07-03": "Fête de l'Indépendance (observée)", "2026-09-07": "Labor Day",
  "2026-11-26": "Thanksgiving", "2026-12-25": "Noël",
  "2027-01-01": "Jour de l'An", "2027-01-18": "Martin Luther King Day", "2027-02-15": "Presidents' Day", "2027-03-26": "Vendredi saint",
  "2027-05-31": "Memorial Day", "2027-06-18": "Juneteenth (observé)", "2027-07-05": "Fête de l'Indépendance (observée)", "2027-09-06": "Labor Day",
  "2027-11-25": "Thanksgiving", "2027-12-24": "Noël (observé)",
};
const US_EARLY = { "2026-11-27": "lendemain de Thanksgiving", "2026-12-24": "veille de Noël", "2027-11-26": "lendemain de Thanksgiving" };
const UK_HOLIDAYS = {
  "2026-01-01": "Jour de l'An", "2026-04-03": "Vendredi saint", "2026-04-06": "Lundi de Pâques", "2026-05-04": "Early May bank holiday",
  "2026-05-25": "Spring bank holiday", "2026-08-31": "Summer bank holiday", "2026-12-25": "Noël", "2026-12-28": "Boxing Day (observé)",
  "2027-01-01": "Jour de l'An", "2027-03-26": "Vendredi saint", "2027-03-29": "Lundi de Pâques", "2027-05-03": "Early May bank holiday",
  "2027-05-31": "Spring bank holiday", "2027-08-30": "Summer bank holiday", "2027-12-27": "Noël (observé)", "2027-12-28": "Boxing Day (observé)",
};
const LEVELS = { bad: { t: "Jour à éviter", s: "pas de trade" }, warn: { t: "Prudence", s: "plan réduit" }, ok: { t: "Bon jour", s: "conditions normales" } };

/* n-ième dimanche d'un mois (n = -1 : le dernier) */
function sundayOf(y, m, n) {
  if (n > 0) { const d = new Date(Date.UTC(y, m - 1, 1, 12)); d.setUTCDate(1 + ((7 - d.getUTCDay()) % 7) + (n - 1) * 7); return d.toISOString().slice(0, 10); }
  const d = new Date(Date.UTC(y, m, 0, 12)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d.toISOString().slice(0, 10);
}
const isWeekday = (iso) => { const w = weekdayOf(iso); return w >= 1 && w <= 5; };
function lastWeekdayOfMonth(iso) { let d = addDays(iso.slice(0, 8) + "01", 32); d = addDays(d.slice(0, 8) + "01", -1); while (!isWeekday(d)) d = addDays(d, -1); return d; }

/* la journée vue par le trader : niveau + raisons */
function dayQuality(date, market) {
  const R = [];
  const add = (k, t) => R.push({ k, t });
  const y = +date.slice(0, 4), md = date.slice(5);
  const ffH = DB.get("ffHolidays", {})[date] || [];

  // 1. jours fériés et séances courtes aux États-Unis
  if (US_HOLIDAYS[date] || ffH.some((h) => h.startsWith("USD"))) {
    add("bad", `Jour férié aux États-Unis (${US_HOLIDAYS[date] || "Bank Holiday"}) : bourse fermée. ${["US30", "NASDAQ"].includes(market) ? `${market} ne bouge presque pas.` : "Le volume manque partout : marché fin, mèches et prises de liquidité faciles."}`);
  }
  if (US_EARLY[date]) add("bad", `Séance courte aux États-Unis (${US_EARLY[date]}, fermeture à 13h) : beaucoup d'acteurs absents, mouvements sans suite.`);
  if (!US_HOLIDAYS[date] && isWeekday(date)) {
    let n = addDays(date, 1); while (!isWeekday(n)) n = addDays(n, 1);
    let p = addDays(date, -1); while (!isWeekday(p)) p = addDays(p, -1);
    if (US_HOLIDAYS[n]) add("warn", `Veille de jour férié aux États-Unis (${US_HOLIDAYS[n]}) : volume souvent en baisse, prises de liquidité faciles.`);
    if (US_HOLIDAYS[p] && !US_EARLY[date]) add("warn", `Lendemain de jour férié aux États-Unis (${US_HOLIDAYS[p]}) : reprise parfois lente, le premier mouvement peut être un piège.`);
  }
  // 2. fêtes de fin d'année
  if (md >= "12-22" || md <= "01-02") add("bad", "Période des fêtes de fin d'année : liquidité très faible, marché facile à manipuler.");
  // 3. Londres fermée
  if (UK_HOLIDAYS[date] || ffH.some((h) => h.startsWith("GBP"))) add("warn", `Jour férié au Royaume-Uni (${UK_HOLIDAYS[date] || "Bank Holiday"}) : Londres fermée, ta session de Londres est moins fiable, et l'or comme le forex ont moins de volume.`);
  // 4. annonces du jour
  const evs = (typeof eventsOn === "function" ? eventsOn(date) : []).filter((e) => (market ? mkOf(market).cur : ["USD"]).includes(e.cur || "USD"));
  if (evs.some((e) => e.kind === "fomc")) add("warn", "Jour de décision FOMC (14h) : le matin, le marché attend souvent (range, fausses cassures). La vraie volatilité arrive pendant ta session de l'après-midi : suis le plan d'annonce.");
  evs.filter((e) => e.kind !== "fomc" && e.kind !== "presser").forEach((e) => {
    const mins = toMin(e.time);
    const s = sessionAt(mins), nx = SESSIONS.find((x) => x.a > mins && x.a - mins <= 60);
    if (s || nx) add("warn", `${e.title} à ${e.time}, ${s ? "pendant" : "juste avant"} ta session ${(s || nx).id} : suis le plan d'annonce, aucune entrée sur le spike.`);
  });
  // 5. fin de mois / de trimestre
  if (isWeekday(date) && lastWeekdayOfMonth(date) === date) add("warn", ["03", "06", "09", "12"].includes(date.slice(5, 7)) ? "Dernier jour du trimestre : rééquilibrage des gros fonds, mouvements parfois sans logique technique." : "Dernier jour du mois : rééquilibrages, mouvements parfois sans logique technique.");
  // 6. semaines où l'heure d'été n'est pas alignée entre l'Amérique du Nord et l'Europe
  const usStart = sundayOf(y, 3, 2), euStart = sundayOf(y, 3, -1), euEnd = sundayOf(y, 10, -1), usEnd = sundayOf(y, 11, 1);
  if ((date >= usStart && date < euStart) || (date >= euEnd && date < usEnd)) add("warn", "Changement d'heure pas encore fait des deux côtés : Londres ouvre 1 h plus tôt ou plus tard que d'habitude par rapport à Toronto. Revérifie tes heures de session.");
  // 7. jours marqués par toi
  DB.get("riskDays", []).filter((d) => d.date === date && (!d.market || !market || d.market === market)).forEach((d) => add(d.level, `Marqué par toi${d.market ? " (" + d.market + ")" : ""} : ${d.reason}`));

  const k = R.some((r) => r.k === "bad") ? "bad" : R.some((r) => r.k === "warn") ? "warn" : "ok";
  return { k, reasons: R, label: LEVELS[k].t, sub: LEVELS[k].s };
}

/* bandeau réutilisable */
function dayBanner(date, market, compact) {
  const q = dayQuality(date, market);
  if (q.k === "ok") return "";
  return `<div class="dq dq-${q.k}" ${compact ? 'style="margin-bottom:12px"' : 'style="margin-bottom:16px"'}>
    <div class="dq-head"><span class="dq-dot"></span><b>${q.label}${q.k === "bad" ? " · pas de trade" : ""}</b><span class="note">${esc(dateFr(date))}</span></div>
    <ul class="clean">${q.reasons.map((r) => `<li>${r.k === "bad" ? "<b>" + esc(r.t) + "</b>" : esc(r.t)}</li>`).join("")}</ul>
  </div>`;
}

/* carte « qualité des 14 prochains jours » + jours marqués à la main (page Calendrier) */
function dayRiskCard() {
  const today = isoToday(), rows = [];
  for (let i = 0; i < 14; i++) { const d = addDays(today, i); if (!isWeekday(d)) continue; rows.push([d, dayQuality(d)]); }
  const mine = DB.get("riskDays", []).filter((d) => d.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  return `<section class="card" style="margin-bottom:16px">
    <h2>Qualité des jours à venir</h2>
    <p class="note" style="margin-top:-6px">Les jours où le marché est vide ou facile à manipuler. « À éviter » = pas de trade. « Prudence » = plan réduit et règles d'annonce.</p>
    <div class="dq-list">${rows.map(([d, q]) => `<details class="dq-row dq-${q.k}" ${q.k === "bad" && d <= addDays(today, 3) ? "open" : ""}><summary><span class="dq-dot"></span><b>${esc(dateFr(d))}</b><span class="chip ${q.k === "bad" ? "red" : q.k === "warn" ? "gold" : "ok"}">${q.label}</span>${q.reasons.length ? `<span class="note">${q.reasons.length} raison${q.reasons.length > 1 ? "s" : ""}</span>` : ""}</summary>${q.reasons.length ? `<ul class="clean">${q.reasons.map((r) => `<li>${esc(r.t)}</li>`).join("")}</ul>` : ""}</details>`).join("")}</div>
    <h3 style="margin-top:16px">Marquer un jour à éviter</h3>
    <form id="rdForm" class="fields" autocomplete="off">
      <div class="row3">
        <label class="field"><span>Date</span><input type="date" name="date" value="${today}" required></label>
        <label class="field"><span>Niveau</span><select name="level"><option value="bad">À éviter (pas de trade)</option><option value="warn">Prudence</option></select></label>
        <label class="field"><span>Marché</span><select name="market"><option value="">Tous</option>${MARKETS.map((m) => `<option>${m}</option>`).join("")}</select></label>
      </div>
      <label class="field"><span>Raison</span><input name="reason" placeholder="ex. élections US, discours de Trump, guerre, faille sur un exchange crypto…" required></label>
      <button class="btn" type="submit">Marquer ce jour</button>
    </form>
    ${mine.length ? `<div class="tlist" style="margin-top:12px">${mine.map((d) => `<div class="offrow" style="display:flex;justify-content:space-between;gap:10px;align-items:center"><span><b>${esc(dateFr(d.date))}</b> · ${d.level === "bad" ? "À éviter" : "Prudence"}${d.market ? " · " + esc(d.market) : ""} · ${esc(d.reason)}</span><button class="icon-btn" data-rddel="${d.id}" aria-label="Retirer">✕</button></div>`).join("")}</div>` : ""}
  </section>`;
}
function bindDayRisk(view) {
  const f = view.querySelector("#rdForm");
  f && f.addEventListener("submit", (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    DB.set("riskDays", [...DB.get("riskDays", []), { id: uid(), date: fd.get("date"), level: fd.get("level"), market: fd.get("market") || "", reason: String(fd.get("reason")).trim() }]);
    toast("Jour marqué."); render();
  });
  view.querySelectorAll("[data-rddel]").forEach((b) => b.addEventListener("click", () => { DB.set("riskDays", DB.get("riskDays", []).filter((d) => d.id !== b.dataset.rddel)); render(); }));
}
