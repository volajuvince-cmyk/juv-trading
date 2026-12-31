/* Alertes d'étape : je choisis un marché dans l'Analyse, l'application me prévient quand sa séquence avance.
   3 prix dans ma zone · 4 liquidité prise · 5 FVG contraire ou breaker · 6 clôture au-delà. Page ouverte, sur n'importe quel onglet.
   C'est une lecture des bougies, pas un signal. */
"use strict";

const SA = { busy: false, err: {} };
const SA_SEEN = "juvetapes.seen"; // chaque appareil prévient de son côté
const saList = () => DB.get("stepAlerts", []).filter((m) => MK.some((x) => x.id === m));
const saOn = (m) => saList().includes(m);
const saSeen = () => { try { return JSON.parse(localStorage.getItem(SA_SEEN)) || {}; } catch (e) { return {}; } };
const saPut = (m, v) => { const s = saSeen(); if (v) s[m] = v; else delete s[m]; try { localStorage.setItem(SA_SEEN, JSON.stringify(s)); } catch (e) { /* stockage plein */ } };
const saZone = (r) => (r.zone ? [r.zone.tf, r.zone.tEnd, r.dir].join("|") : "");

/* p = ce que je savais · r = nouvelle lecture · tick = bougie en cours. Renvoie ce que je sais, et l'étape à annoncer (0 = rien). */
function saEval(p, r, tick, now = Date.now()) {
  const z = saZone(r), touch = !!(r.zone && tick && tick.t > r.lastBar && tick.l <= r.zone.top && tick.h >= r.zone.bot);
  let n = anStage(r); if (n === 2 && touch) n = 3; // le prix arrive : sans attendre la clôture
  const at = (i) => `${z}|${i}|${(r.x.at[i - 3] || {}).t || ""}`; // la même étape ne sonne qu'une fois
  if (!p) return { s: { z, n, done: r.zone ? [3, 4, 5, 6].filter((i) => i <= n).map(at) : [], hit: n === 3 ? now : 0 }, say: 0 };
  if (p.z !== z) { // ma zone a changé ou n'est plus valable
    const s = { z, n: Math.min(n, 2), done: [], hit: 0 };
    if (n < 3) return { s, say: p.n >= 3 ? -1 : 0 };
    p = s;
  }
  if (n <= p.n && !(p.n === 6 && n > 3 && n < 6)) { // après une séquence finie, la suivante peut déjà avoir pris sa liquidité
    if (n === 2 && p.n === 3 && now - p.hit < 40 * 60000) return { s: p, say: 0 }; // zone touchée en direct, bougie pas encore clôturée
    return { s: { ...p, n }, say: 0 };
  }
  const say = n > 3 && p.done.includes(at(n)) ? 0 : n;
  return { s: { z, n, done: [...p.done, at(n)].slice(-30), hit: n === 3 ? now : p.hit }, say };
}
function saText(m, r, say, was) {
  const f = anF(r), z = r.zone, buy = r.dir === 1, x = r.x, s = anNow(r, m), P = posOf(r), off = r.against ? ` Attention : cette zone va contre le Daily ${anBT(r.bias)}.` : r.hold && say !== 6 ? ` ${pdWait(r)}` : mkOf(m).ref || say === 6 ? "" : r.dq.k === "bad" ? " Aujourd'hui est un jour à éviter : observe, sans trader." : !r.day ? " Ce n'est pas un jour de ton plan." : !r.ses ? " Tu es hors de tes sessions." : "";
  if (say === -1) return [`${m} : la zone que tu surveilles a changé`, `${hiWhy(was, r)} `.trimStart() + (z ? `${zK(z, "Nouvelle FVG", "Nouvel OB")} ${z.tf} : ${f(z.bot)} – ${f(z.top)}. J'attends que le prix y arrive.` : "Il n'y a plus de zone valable. Tu passes.")];
  return {
    3: () => r.cont ? [`${m} · continuation, étape 3 : le prix est dans ta FVG M15`, `${f(r.cont.bot)} – ${f(r.cont.top)}, et elle tient. Attends la prise de liquidité.${off}`] : [`${m} · étape 3 : le prix est dans ta zone`, `${zK(z, "FVG", "OB")} ${z.tf} ${f(z.bot)} – ${f(z.top)}. ${RULE.clot && (x.gate || !x.n) ? `Attends la clôture de la bougie ${z.tf} à ${anHm(x.gate || closeOf(r.data[z.tf], z.tf, +r.at))} : avant, elle peut encore casser ta zone.` : `Passe en ${ltfT("et")}, et attends la prise de liquidité.`}${off}`],
    4: () => [`${m} · ${r.cont ? "continuation, " : ""}étape 4 : liquidité prise`, `À ${f(x.at[1].lvl)}. ${pdzSay(r)}Trace ${suT()}. Pas encore d'entrée.${off}`],
    5: () => [`${m} · ${r.cont ? "continuation, " : ""}étape 5 : ${x.at[2].conf === "Breaker" ? "breaker tracé" : "FVG contraire tracée"}`, `Attends une clôture ${x.tf} ${buy ? "au-dessus de" : "sous"} ${f(buy ? x.at[2].z.top : x.at[2].z.bot)}. Une mèche ne compte pas.${off}`],
    6: () => [`${m} · ${r.cont ? "continuation, " : ""}étape 6 : clôture au-delà`, `${s.t}. ${s.s}${P && r.k === "aplus" ? ` Entrée ${f(P.en)}, stop ${f(P.sl)}, TP1 ${f(P.tp1)}, objectif ${f(P.tp2)}.${P.liq ? ` Prochaine liquidité ${f(P.liq.p)}.` : ""}` : ""}`],
  }[say]();
}
async function saWatch() {
  if (SA.busy) return; SA.busy = true;
  try {
    for (const m of saList()) {
      if (!isLive(m) || Date.now() - (SA.err[m] || 0) < 120000) continue;
      try {
        const r = await anGet(m); let t = null;
        if (anStage(r) === 2) t = await liveTick(m).catch(() => null); // seule l'arrivée dans la zone se lit entre deux clôtures
        if (!saOn(m)) continue;
        const was = saSeen()[m], o = saEval(was, r, t); saPut(m, o.s);
        if (o.say) { const [a, b] = saText(m, r, o.say, was && was.z); showNotif("Juv Trading · " + a, b, "etape-" + m, "./#analyse"); toast(`${a}. ${b}`, 10000); tcBeep(); }
      } catch (e) { SA.err[m] = Date.now(); }
    }
  } finally { SA.busy = false; }
}
function saHtml(m) {
  if (!isLive(m)) return `<p class="note">Ce marché n'a pas de prix en direct ici : les alertes d'étape ne sont pas possibles.</p>`;
  const on = saOn(m);
  return `<div class="sa"><button type="button" class="btn ${on ? "" : "ghost"}" data-sa="${esc(m)}" aria-pressed="${on}">${on ? "Alertes d'étape activées" : "M'alerter à chaque étape"}</button><p class="note">${on ? `Je surveille ${esc(m)} et je te préviens dès que la séquence avance. Garde l'application ouverte.${notifPerm() === "granted" ? "" : " Les notifications ne sont pas autorisées ici : tu verras seulement un message dans la page."}` : "Zone touchée, liquidité prise, FVG contraire ou breaker, clôture au-delà."}</p></div>`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest && e.target.closest("[data-sa]"); if (!b) return;
  const m = b.dataset.sa, on = !saOn(m);
  DB.set("stepAlerts", on ? [...saList(), m] : saList().filter((x) => x !== m)); saPut(m, null); delete SA.err[m];
  if (on && notifPerm() === "default") { try { await Notification.requestPermission(); } catch (x) { /* refusé */ } }
  toast(on ? `Je surveille ${m}.` : `Je ne surveille plus ${m}.`); anPaint(); if (on) saWatch();
});
document.addEventListener("juv:ready", () => { setTimeout(saWatch, 5000); setInterval(saWatch, 30000); });
