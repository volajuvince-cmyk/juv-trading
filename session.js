/* Mode session : un seul écran pour mes sessions (Londres, New York matin et après-midi). Heure, règle du jour, prochaine annonce, checklist, calculateur de risque.
   S'ouvre tout seul au début de chaque session les jours de trading (si la plateforme est ouverte) et se ferme à la fin. */
"use strict";

const SES = { open: false, manual: false };

function sessionHtml() {
  const t = torontoNow(), s = sessionState(t), dr = dayRule(), v = verdict(), n = nChecked();
  const mk = MARCHES[t.wd];
  const cd = !s.trading ? "Pas un jour de trading de ton plan" : s.live ? `${s.live.id} · fin dans ${fmtDur(s.live.b - t.mins)}` : s.next ? `${s.next.id} dans ${fmtDur(s.next.a - t.mins)}` : "Sessions terminées";
  const evs = (typeof eventsOn === "function" ? eventsOn(isoToday()) : []).sort((a, b) => a.time.localeCompare(b.time));
  const nextEv = evs.find((e) => minutesUntil(e) > -30);
  const closed = dr.k === "stop";
  return `<div class="ses-in" role="dialog" aria-modal="true" aria-label="Mode session">
    <div class="ses-head">
      <div><div class="kicker">Mode session · ${mk ? MARCHES_COURT[t.wd] : "hors plan"}</div>
        <div class="ses-clock">${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}</div>
        <div class="ses-cd ${s.live ? "live" : ""}">${cd}</div></div>
      <button class="icon-btn ses-x" id="sesClose" aria-label="Fermer le mode session">✕</button>
    </div>
    ${typeof dayBanner === "function" ? dayBanner(isoToday(), null, true) : ""}
    ${closed ? `<div class="ses-closed"><div class="vt">JOURNÉE FERMÉE</div><p>${esc(dr.msg)}</p><p class="note">Ferme la plateforme de trading. Note ton dernier trade au journal et reviens demain, reposé.</p>
        <div class="actions" style="justify-content:center"><button class="btn red" id="sesLog">Noter un trade au journal</button></div></div>` : `
    <div class="ses-grid">
      <div class="grid" style="align-content:start">
        <section class="card">
          <h3>Ta règle du jour</h3>
          <div class="ses-rule"><div class="big">${dr.n}<span>/${PLAN.trades}</span></div><div><b>${dr.n} trade${dr.n > 1 ? "s" : ""} · ${dr.losses} perte${dr.losses > 1 ? "s" : ""}</b><div class="note">${esc(dr.msg)}</div></div></div>
        </section>
        <section class="card ${nextEv && minutesUntil(nextEv) <= 30 && minutesUntil(nextEv) > -15 ? "hot" : ""}">
          <h3>Annonces du jour</h3>
          ${evs.length ? evs.map((e) => { const m = minutesUntil(e); return `<div class="ses-ev"><b>${esc(e.time)}</b><span>${esc(e.title)}</span><em>${m > 0 ? "dans " + fmtDur(m) : m > -60 ? "en cours" : "passée"}</em></div>`; }).join("") + (nextEv && minutesUntil(nextEv) <= 30 && minutesUntil(nextEv) > 0 ? `<p class="note" style="color:var(--red2);margin-top:8px"><b>Moins de 30 min : plus aucune nouvelle entrée.</b></p>` : "") + `<a href="#calendrier" class="lnk" data-sesgo>Voir le plan de l'annonce</a>` : `<p class="note">Aucune annonce premium aujourd'hui.</p>`}
        </section>
        <section class="card"><h3>Calculatrice de lot et de risque</h3>${riskCalc("rkSes")}</section>
      </div>
      <section class="card">
        <div class="sec-head"><h3 style="margin:0">Checklist · trade n° ${CL.trade}</h3><span class="sec-count ${v.k === "go" ? "full" : ""}">${n}/${TOTAL}</span></div>
        <div class="verdict ${v.k}" style="margin:10px 0 12px;padding:12px 14px"><div class="vi" style="width:36px;height:36px">${svg(v.k === "go" ? "tick" : v.k === "stop" ? "stop" : "wait")}</div><div><div class="vt" style="font-size:15px">${v.t}</div><div class="vs" style="font-size:13px">${v.s}</div></div></div>
        <div class="seg" style="margin-bottom:10px">${Object.entries(CONF_BTN).map(([f, l]) => `<button data-smod="${f}" class="${CL.modele === f ? "on" : ""}">${l}</button>`).join("")}</div>
        <div class="ses-cl">${CHECK.map((sec) => `<div class="ses-sec">${esc(sec.titre)}</div>${sec.items.map((i) => `<label class="cl-item compact ${CL.checked[i.id] ? "on" : ""}" data-sid="${i.id}" tabindex="0"><span class="box">${svg("tick")}</span><span class="tx">${i.t}</span></label>`).join("")}`).join("")}</div>
        <div class="actions" style="margin-top:12px"><button class="btn ghost" id="sesBlock">${CL.blocked ? "Annuler : la case peut être cochée" : "Une case ne peut pas être cochée"}</button><button class="btn" id="sesSave" ${ficheSame() ? "disabled" : ""}>${ficheSame() ? "Checklist enregistrée" : "Enregistrer la checklist"}</button>${tcBtn()}<button class="btn red" id="sesLog">Noter le trade au journal</button></div>
      </section>
    </div>`}
  </div>`;
}

function renderSession() {
  let ov = document.getElementById("sessionOv");
  if (!SES.open) {
    if (ov) { ov.remove(); if (["checklist", "journal"].includes(current())) render(); }
    if (!TC.open) document.body.classList.remove("ses-on");
    return;
  }
  if (!ov) { ov = document.createElement("div"); ov.id = "sessionOv"; ov.className = "ses-ov"; document.body.appendChild(ov); }
  const y = ov.scrollTop;
  ov.innerHTML = sessionHtml();
  ov.scrollTop = y;
  document.body.classList.add("ses-on");
  ov.querySelector("#sesClose").addEventListener("click", () => { SES.open = false; renderSession(); });
  const log = ov.querySelector("#sesLog");
  log && log.addEventListener("click", () => { SES.open = false; renderSession(); openNewTrade(); });
  ov.querySelectorAll("[data-sesgo]").forEach((a) => a.addEventListener("click", () => { SES.open = false; renderSession(); }));
  ov.querySelectorAll("[data-sid]").forEach((el) => {
    const tg = () => { CL.checked[el.dataset.sid] = !CL.checked[el.dataset.sid]; saveCL(); renderSession(); updateMini(); const n2 = document.querySelector(`#sessionOv [data-sid="${el.dataset.sid}"]`); if (n2 && CL.checked[el.dataset.sid]) n2.classList.add("pop"); };
    el.addEventListener("click", (e) => { e.preventDefault(); tg(); });
    el.addEventListener("keydown", (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); tg(); } });
  });
  ov.querySelectorAll("[data-smod]").forEach((b) => b.addEventListener("click", () => { CL.modele = CL.modele === b.dataset.smod ? null : b.dataset.smod; saveCL(); renderSession(); updateMini(); }));
  const bl = ov.querySelector("#sesBlock"); bl && bl.addEventListener("click", () => { CL.blocked = !CL.blocked; saveCL(); renderSession(); updateMini(); });
  const sf = ov.querySelector("#sesSave"); sf && sf.addEventListener("click", () => { if (saveFiche()) renderSession(); });
  bindRisk(ov.querySelector("#rkSes"));
}
function openSession(manual) { SES.open = true; SES.manual = !!manual; renderSession(); }

/* appelé par l'horloge toutes les 15 s */
function sessionTick(t, s) {
  const today = isoToday();
  // ouverture automatique au début de chaque session les jours de trading, une fois par session
  const key = s.live && `${today}|${s.live.id}`;
  if (key && DB.get("sesAuto", "") !== key && !SES.open) { DB.set("sesAuto", key); openSession(false); toast(`Session ${s.live.id} ouverte. Mode session activé.`); return; }
  // fermeture automatique à la fin de la session (sauf si tu l'as ouvert toi-même)
  if (SES.open && !SES.manual && s.trading && !s.live) { SES.open = false; renderSession(); toast(`Session terminée : pas de nouvelle entrée${s.next ? ` avant ${s.next.id}, ${hh(s.next.a)}` : " aujourd'hui"}.`); return; }
  if (SES.open) {
    // ne pas reconstruire pendant que tu tapes dans le calculateur
    const ae = document.activeElement;
    if (!(ae && ae.closest && ae.closest("#sessionOv input, #sessionOv select"))) renderSession();
  }
}

document.addEventListener("juv:ready", () => {
  document.getElementById("btnSession").addEventListener("click", () => (SES.open ? (SES.open = false, renderSession()) : openSession(true)));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && SES.open) { SES.open = false; renderSession(); } });
});
