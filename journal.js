/* Module D — Journal de trading : trades, captures, émotions, checklist rattachée, revue de la semaine et du mois,
   bibliothèque de setups, export / import, impression PDF. */
"use strict";

const MOTIFS = ["Pas de FVG H4 ni H1", "FVG du mauvais côté du Fibonacci", "Prix pas arrivé dans la zone", "Pas de prise de liquidité", "Entrée avant la clôture de cassure", "Ni IFVG ni breaker", "Stop pas derrière le dernier swing", "Pas passé à BE à 1R", "Entrée forcée", "Hors session", "Revanche après une perte", "Au-delà du maximum du jour", "Jour à éviter"];
/* la session d'un trade se déduit de son heure d'entrée : rien à remplir */
const tradeSes = (t) => { if (!t.hEntree) return null; const [h, m] = t.hEntree.split(":").map(Number), s = sessionAt(h * 60 + m); return s ? s.id : "Hors session"; };
/* trades notés avec l'ancienne stratégie (1.0 / 1.1) */
const isOld = (t) => t.strat !== "3.0";
const EMOS = ["Calme", "Confiant", "Impatient", "Stressé", "Frustré", "Fatigué"];
const getTrades = () => DB.get("trades", []);
const setTrades = (t) => DB.set("trades", t);
const J = { view: "list", editId: null, pending: {}, week: mondayOf(isoToday()), month: isoToday().slice(0, 7), filter: "tous", forced: null, libSetup: "tous" };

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
  ${none ? `<div class="rule noprint" style="margin-bottom:16px">${svg("warn", "ic")}<div><b>${none} trade${none > 1 ? "s" : ""} sans compte.</b> ${none > 1 ? "Ils ont été notés" : "Il a été noté"} avant cette option et ${none > 1 ? "n'apparaissent" : "n'apparaît"} que dans « Tous ». C'était sur quel compte ?
    <div class="actions" style="margin-top:8px">${COMPTES.map((c) => `<button class="btn ghost" data-accset="${c}">${c}</button>`).join("")}</div>${none > 1 ? `<span class="note">Pour en classer un seul, ouvre-le et choisis son compte.</span>` : ""}</div></div>` : ""}`;
}
function bindAcc(view) {
  view.querySelectorAll("[data-acc]").forEach((b) => b.addEventListener("click", () => { DB.set("compte", b.dataset.acc); render(); }));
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
  const losses = t.filter((x) => x.r < 0).length;
  let k = "ok", msg;
  if (losses >= 2) { k = "stop"; msg = "2 pertes aujourd'hui : journée fermée. On revient demain."; }
  else if (t.length >= 2) { k = "stop"; msg = "2 trades pris aujourd'hui : c'est ton maximum."; }
  else if (losses === 1) { k = "warn"; msg = "1 perte aujourd'hui : il te reste 1 trade, pas de revanche."; }
  else if (t.length === 1) { k = "warn"; msg = "1 trade pris aujourd'hui : il t'en reste 1 au maximum."; }
  else msg = "Aucun trade aujourd'hui : 2 trades maximum.";
  return { k, msg: `Compte ${acc.toLowerCase()} · ${msg}`, n: t.length, losses, acc };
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
  J.view = "edit"; J.editId = null; J.pending = {};
  if (location.hash !== "#journal") location.hash = "#journal"; else render();
  window.scrollTo(0, 0);
  return true;
}

function tradeRow(t) {
  const col = t.r > 0 ? "var(--ok)" : t.r < 0 ? "var(--red2)" : "var(--txt2)";
  const ck = t.checklist ? `<span class="chip ${t.checklist.n === t.checklist.total && !t.checklist.blocked ? "ok" : "dim"}">checklist ${t.checklist.n}/${t.checklist.total}</span>` : "";
  return `<button class="card trow" data-open="${t.id}">
    <div class="trow-main">
      <div class="trow-top"><b>${esc(t.marche)}</b>${accChip(t)}<span class="chip ${t.sens === "Vente" ? "red" : ""}">${esc(t.sens || "—")}</span>${t.setup === "A+" ? '<span class="chip red">A+</span>' : '<span class="chip dim">Standard</span>'}${t.respect ? "" : '<span class="chip red">hors plan</span>'}${ck}${t.favori ? '<span class="chip gold">★ modèle</span>' : ""}</div>
      <div class="trow-sub">${dateFr(t.date)}${t.hEntree ? ` · ${esc(t.hEntree)}${t.hSortie ? "–" + esc(t.hSortie) : ""}` : ""}${tradeSes(t) ? " · " + esc(tradeSes(t)) : ""}${t.zoneTf ? " · FVG " + esc(t.zoneTf) : ""}${t.conf ? " · " + esc(t.conf) + (t.ltf ? " " + esc(t.ltf) : "") : ""}${t.modeleStrat ? " · modèle " + esc(t.modeleStrat) : ""}${t.golden ? " · golden zone" : ""}${t.fvgOte ? " · OTE" : ""}${t.emoAvant ? " · " + esc(t.emoAvant) : ""}</div>
    </div>
    <div class="trow-r" style="color:${col}">${t.r === 0 ? "BE" : fmtR(t.r)}${t.usd != null && t.usd !== "" ? `<small>${fmtUSD(+t.usd)}</small>` : ""}</div>
    <div class="trow-img" data-thumb="${t.imgAvant || t.imgApres || ""}"></div>
  </button>`;
}

const SUBS = [["list", "Trades"], ["week", "Semaine"], ["month", "Mois"], ["lib", "Bibliothèque"]];
function pageJournal() {
  const all = accTrades().sort((a, b) => (b.date + (b.hEntree || "")).localeCompare(a.date + (a.hEntree || "")));
  const dr = dayRule();
  const head = pageHead("Journal", "Journal de trading", "Chaque trade noté honnêtement, avec ses captures et ce que tu as ressenti.",
    `<div class="actions"><button class="btn red" data-act="new">+ Nouveau trade</button></div>`);
  const seg = `<div class="seg noprint" role="tablist" style="margin-bottom:16px">${SUBS.map(([k, l]) => `<button data-view="${k}" class="${(J.view === k || (k === "list" && J.view === "edit")) && J.view !== "edit" ? "on" : ""}">${l}</button>`).join("")}</div>`;
  if (J.view === "edit") return head + pageEdit();
  if (J.view === "week") return head + accBar() + seg + pageWeek();
  if (J.view === "month") return head + accBar() + seg + pageMonth();
  if (J.view === "lib") return head + accBar() + seg + pageLib();

  const rule = `<div class="rule ${dr.k === "ok" ? "soft" : ""}" style="margin-bottom:16px">${svg(dr.k === "stop" ? "stop" : dr.k === "warn" ? "warn" : "tick", "ic")}<div><b>Aujourd'hui : ${dr.n} trade${dr.n > 1 ? "s" : ""}.</b> ${dr.msg}</div></div>`;
  const filt = J.filter === "tous" ? all : all.filter((t) => t.marche === J.filter);
  const list = filt.length ? filt.map(tradeRow).join("") : `<div class="card empty"><h2>Aucun trade ${accView() === "Tous" ? "" : `en compte ${accView().toLowerCase()} `}pour l'instant</h2><p>Note ton premier trade avec le bouton « Nouveau trade ». Tes statistiques se calculeront toutes seules.</p></div>`;
  return head + accBar() + seg + rule + `
    <div class="toolbar">
      <div class="seg">${["tous", ...MARKETS].map((m) => `<button data-filter="${m}" class="${J.filter === m ? "on" : ""}">${m === "tous" ? "Tous" : m}</button>`).join("")}</div>
      <div class="actions">
        <button class="btn ghost" data-act="csv">Exporter CSV</button>
        <button class="btn ghost" data-act="json">Exporter tout (JSON)</button>
        <label class="btn ghost">Importer une sauvegarde<input type="file" accept="application/json,.json" data-act="import" hidden></label>
      </div>
    </div>
    <p class="note" id="saveInfo" style="margin:-4px 0 12px"></p>
    <div id="phoneCard"></div>
    <div class="tlist">${list}</div>`;
}

const forcedHtml = (f) => `<div class="verdict stop" style="margin-bottom:16px"><div class="vi">${svg("stop")}</div><div><div class="vt">${f.includes("Au-delà du maximum du jour") ? "Journée fermée" : "Jour à éviter"}</div><div class="vs">Ce trade est noté hors plan. Merci d'être honnête avec ton journal : c'est comme ça qu'on progresse.</div></div></div>`;
function pageEdit() {
  const t = J.editId ? getTrades().find((x) => x.id === J.editId) : null;
  const forced = !t && J.forced;
  const old = !!t && isOld(t); // un ancien trade garde ses champs d'origine
  const v = t || { compte: accView() === "Tous" ? "" : accView(), strat: "3.0", conf: CONFS.includes(CL.modele) ? CL.modele : "", ltf: "", fib: true, date: isoToday(), marche: MARKETS[0], sens: "", hEntree: "", hSortie: "", setup: "Standard", zoneTf: "", fvgOte: false, golden: false, r: null, usd: "", respect: !forced, manque: forced || [], note: "", emoAvant: "", emoApres: "", favori: false, modele: "" };
  const radios = (name, opts, cur) => `<div class="seg wrap">${withCur(opts, cur).map((o) => `<label class="seg-opt"><input type="radio" name="${name}" value="${esc(o)}" ${cur === o ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>`;
  const yn = (name, cur) => radios(name, ["Oui", "Non"], cur ? "Oui" : "Non");
  const clNow = !t ? `<div class="readout">Checklist en cours : <b>${nChecked()}/${TOTAL}</b>${CL.blocked ? " · une case ne pouvait pas être cochée" : ""}. Elle sera rattachée à ce trade, puis remise à zéro.</div>` : t.checklist ? `<div class="readout">Checklist au moment du trade : <b>${t.checklist.n}/${t.checklist.total}</b>${t.checklist.blocked ? " · une case ne pouvait pas être cochée" : ""}${t.checklist.fvg ? " · FVG " + (t.checklist.fvg === "none" ? "ni H4 ni H1" : t.checklist.fvg.toUpperCase()) : ""}</div>` : "";
  return `
  <div id="forcedBox">${forced ? forcedHtml(forced) : ""}</div>
  <form class="grid g2 jform" id="jform" autocomplete="off">
    <section class="card">
      <h2>${t ? "Modifier le trade" : "Nouveau trade"}</h2>
      <div class="fields">
        <div class="field"><span>Compte</span>${radios("compte", COMPTES, v.compte)}</div>
        <label class="field"><span>Date</span><input type="date" name="date" value="${esc(v.date)}" required></label>
        <div class="field"><span>Marché</span>${radios("marche", MARKETS, v.marche)}</div>
        <div class="field"><span>Sens</span>${radios("sens", ["Achat", "Vente"], v.sens)}</div>
        <div class="row2">
          <label class="field"><span>Heure d'entrée</span><input type="time" name="hEntree" value="${esc(v.hEntree)}"></label>
          <label class="field"><span>Heure de sortie</span><input type="time" name="hSortie" value="${esc(v.hSortie)}"></label>
        </div>
        <div class="field"><span>Setup</span>${radios("setup", ["A+", "Standard"], v.setup)}</div>
        <div class="field"><span>Zone d'attaque en</span>${radios("zoneTf", old ? ["Daily", "H4", "H1"] : ["H4", "H1"], v.zoneTf)}</div>
        ${old ? `<div class="field"><span>Modèle de stratégie (ancienne méthode)</span>${radios("modeleStrat", ["1.0", "1.1"], v.modeleStrat)}</div>
        <div class="row2">
          <div class="field"><span>FVG en OTE</span>${yn("fvgOte", v.fvgOte)}</div>
          <div class="field"><span>Golden zone</span>${yn("golden", v.golden)}</div>
        </div>` : `<div class="field"><span>FVG du bon côté du Fibonacci ?</span>${yn("fib", v.fib)}</div>
        <div class="row2">
          <div class="field"><span>Confirmation</span>${radios("conf", CONFS, v.conf)}</div>
          <div class="field"><span>Cassure en</span>${radios("ltf", ["M30", "M15"], v.ltf)}</div>
        </div>`}
      </div>
    </section>
    <section class="card">
      <h2>Résultat</h2>
      <div class="fields">
        <div class="field"><span>Résultat en R</span>
          <div class="seg rbtns">${[["-1", "−1R"], ["0", "BE"], ["1", "+1R"], ["1.5", "+1,5R"], ["2", "+2R"]].map(([val, l]) => `<button type="button" data-r="${val}" class="${v.r != null && +v.r === +val ? "on" : ""}">${l}</button>`).join("")}</div>
          <input type="number" step="0.01" name="r" value="${v.r == null ? "" : v.r}" placeholder="ou une autre valeur, ex. -0,5" required>
        </div>
        <label class="field"><span>Montant en $ (facultatif)</span><input type="number" step="0.01" name="usd" value="${v.usd == null ? "" : esc(v.usd)}" placeholder="ex. 12,40 ou -6,20"></label>
        <div class="field"><span>Séquence respectée ?</span>${yn("respect", v.respect)}</div>
        <div class="field motifs ${v.respect ? "hide" : ""}"><span>Étape manquée</span>
          <div class="chips">${[...MOTIFS, ...(v.manque || []).filter((m) => !MOTIFS.includes(m))].map((m) => `<label class="chip-ck"><input type="checkbox" name="manque" value="${esc(m)}" ${(v.manque || []).includes(m) ? "checked" : ""}><span>${esc(m)}</span></label>`).join("")}</div>
        </div>
        ${clNow}
      </div>
    </section>
    <section class="card">
      <h2>Ce que je ressentais</h2>
      <div class="fields">
        <div class="field"><span>Avant d'entrer</span>${radios("emoAvant", EMOS, v.emoAvant)}</div>
        <div class="field"><span>Après la sortie</span>${radios("emoApres", EMOS, v.emoApres)}</div>
      </div>
      <h2 style="margin-top:18px">Captures du setup</h2>
      <div class="shots">
        ${["avant", "apres"].map((k) => `<label class="shot" data-shot="${k}">
          <input type="file" accept="image/*" data-file="${k}" hidden>
          <div class="shot-img" id="shot-${k}"><span>${k === "avant" ? "Avant" : "Après"}<small>toucher pour ajouter</small></span></div>
        </label>`).join("")}
      </div>
      <p class="note">${SERVED ? "Les captures sont rangées dans le dossier du projet (donnees/captures)." : "Les images restent sur cet appareil."} Sur téléphone, tu peux prendre la photo directement.</p>
    </section>
    <section class="card">
      <h2>Note</h2>
      <div class="field"><span>Ce que j'ai vu, ce que j'ai ressenti, ce que je retiens</span>
        <textarea name="note" rows="6" placeholder="Écris ou dicte…">${esc(v.note)}</textarea></div>
      <div class="actions"><button type="button" class="btn" id="btnDict">${svg("mic")}<span>Dicter</span></button><span class="note" id="dictState"></span></div>
      <label class="chip-ck big" style="margin-top:14px"><input type="checkbox" name="favori" ${v.favori ? "checked" : ""}><span>★ Ajouter à ma bibliothèque de setups (trade modèle)</span></label>
      <label class="field modele ${v.favori ? "" : "hide"}" style="margin-top:10px"><span>Pourquoi c'est un modèle</span><textarea name="modele" rows="2" placeholder="ex. FVG H4 en premium, prise de liquidité, IFVG M15 cassée en clôture, entrée directe">${esc(v.modele)}</textarea></label>
    </section>
    <div class="span2 actions form-actions">
      <button type="submit" class="btn red">${t ? "Enregistrer" : "Ajouter au journal"}</button>
      <button type="button" class="btn ghost" data-act="cancel">Annuler</button>
      ${t ? '<button type="button" class="btn ghost danger" data-act="delete">Supprimer ce trade</button>' : ""}
    </div>
  </form>`;
}

/* ── revues ── */
function sumBlock(tw) {
  const n = tw.length, tot = tw.reduce((s, t) => s + (+t.r || 0), 0), wins = tw.filter((t) => t.r > 0).length, resp = tw.filter((t) => t.respect).length;
  return `<div class="grid g4" style="margin-bottom:16px">
    <div class="card stat"><span class="lbl">Trades</span><span class="big">${n}</span></div>
    <div class="card stat"><span class="lbl">Résultat</span><span class="big ${tot < 0 ? "red" : ""}">${fmtR(tot)}</span></div>
    <div class="card stat"><span class="lbl">Gagnants</span><span class="big">${n ? Math.round((wins / n) * 100) : 0}%</span><span class="sub">${wins} sur ${n}</span></div>
    <div class="card stat"><span class="lbl">Plan respecté</span><span class="big">${n ? Math.round((resp / n) * 100) : 0}%</span><span class="sub">${resp} sur ${n}</span></div>
  </div>`;
}
function pageWeek() {
  const ws = J.week, we = addDays(ws, 6);
  const tw = accTrades().filter((t) => t.date >= ws && t.date <= we).sort((a, b) => a.date.localeCompare(b.date));
  const rv = DB.get("reviews", {})[ws] || {};
  const [y, m, d] = ws.split("-");
  return `
  <div class="toolbar" style="margin-bottom:16px">
    <div class="actions noprint"><button class="btn ghost" data-week="-7">← Semaine d'avant</button><button class="btn ghost" data-week="7">Semaine d'après →</button><button class="btn ghost" data-act="print">Imprimer / PDF</button></div>
    <div class="kicker">Revue de la semaine du ${+d}/${+m}/${y}</div>
  </div>
  ${sumBlock(tw)}
  <div class="grid g2">
    <section class="card"><h2>Les trades de la semaine</h2>${tw.length ? `<div class="tlist">${tw.map(tradeRow).join("")}</div>` : "<p>Aucun trade noté cette semaine.</p>"}</section>
    <section class="card review">
      <h2>Ma revue</h2>
      <label class="field"><span>Ce qui a marché</span><textarea rows="3" data-rv="ok">${esc(rv.ok)}</textarea></label>
      <label class="field"><span>Ce qui doit être corrigé</span><textarea rows="3" data-rv="fix">${esc(rv.fix)}</textarea></label>
      <div class="field"><span>Le problème vient-il du setup, du risque ou de la patience ?</span>
        <div class="seg wrap">${["Setup", "Risque", "Patience", "Rien à signaler"].map((o) => `<label class="seg-opt"><input type="radio" name="cause" value="${o}" ${rv.cause === o ? "checked" : ""}><span>${o}</span></label>`).join("")}</div></div>
      <label class="field"><span>Pourquoi, en une phrase</span><textarea rows="2" data-rv="why">${esc(rv.why)}</textarea></label>
      <p class="note" id="rvSaved">Enregistré automatiquement.</p>
    </section>
  </div>`;
}
function pageMonth() {
  const mo = J.month;
  const tm = accTrades().filter((t) => t.date.startsWith(mo)).sort((a, b) => (a.date + (a.hEntree || "")).localeCompare(b.date + (b.hEntree || "")));
  const rv = DB.get("monthReviews", {})[mo] || {};
  const [y, m] = mo.split("-").map(Number);
  const label = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("fr-CA", { month: "long", year: "numeric", timeZone: "UTC" });
  let c = 0;
  const pts = tm.map((t) => (c += +t.r || 0));
  const best = tm.slice().sort((a, b) => b.r - a.r).slice(0, 3), worst = tm.filter((t) => t.r < 0).sort((a, b) => a.r - b.r).slice(0, 3);
  const mini = (t) => `<div class="mini-trade"><div class="mt-img" data-thumb="${t.imgAvant || t.imgApres || ""}"></div><div><b>${esc(t.marche)}</b> · ${t.r === 0 ? "BE" : fmtR(t.r)}<div class="note">${dateFr(t.date)}${t.respect ? "" : " · hors plan"}</div></div></div>`;
  return `
  <div class="toolbar" style="margin-bottom:16px">
    <div class="actions noprint"><button class="btn ghost" data-month="-1">← Mois d'avant</button><button class="btn ghost" data-month="1">Mois d'après →</button><button class="btn ghost" data-act="print">Imprimer / PDF</button></div>
    <div class="kicker">Revue du mois · ${label}</div>
  </div>
  ${sumBlock(tm)}
  <div class="grid g3" style="margin-bottom:16px">
    <section class="card span2"><h2>Courbe du mois en R</h2>${typeof curve === "function" ? curve(pts, "R") : ""}</section>
    <section class="card"><h2>Meilleurs trades</h2>${best.length ? best.map(mini).join("") : "<p>Aucun trade.</p>"}<h2 style="margin-top:14px">Pires trades</h2>${worst.length ? worst.map(mini).join("") : "<p>Aucune perte ce mois-ci.</p>"}</section>
  </div>
  <section class="card review">
    <h2>Ma revue du mois</h2>
    <div class="grid g2">
      <label class="field"><span>Ce que je retiens du mois</span><textarea rows="4" data-mv="retiens">${esc(rv.retiens)}</textarea></label>
      <label class="field"><span>Ce que je change le mois prochain</span><textarea rows="4" data-mv="change">${esc(rv.change)}</textarea></label>
    </div>
    <p class="note" id="mvSaved">Enregistré automatiquement.</p>
  </section>`;
}
function pageLib() {
  let lib = accTrades().filter((t) => t.favori).sort((a, b) => b.date.localeCompare(a.date));
  if (J.libSetup !== "tous") lib = lib.filter((t) => (J.libSetup === "A+" ? t.setup === "A+" : CONFS.includes(J.libSetup) ? t.conf === J.libSetup : t.zoneTf === J.libSetup));
  const card = (t) => `<section class="card lib">
    <div class="lib-imgs"><div class="lib-img" data-thumb="${t.imgAvant || ""}"><span>Avant</span></div><div class="lib-img" data-thumb="${t.imgApres || ""}"><span>Après</span></div></div>
    <div class="trow-top" style="margin-top:12px"><b>${esc(t.marche)}</b>${accChip(t)}<span class="chip ${t.sens === "Vente" ? "red" : ""}">${esc(t.sens || "—")}</span>${t.setup === "A+" ? '<span class="chip red">A+</span>' : ""}${t.zoneTf ? `<span class="chip">FVG ${esc(t.zoneTf)}</span>` : ""}${t.conf ? `<span class="chip">${esc(t.conf)}</span>` : ""}${t.golden ? '<span class="chip gold">golden zone</span>' : ""}${t.fvgOte ? '<span class="chip">OTE</span>' : ""}<span class="chip ${t.r > 0 ? "ok" : t.r < 0 ? "red" : "dim"}">${t.r === 0 ? "BE" : fmtR(t.r)}</span></div>
    <p style="margin-top:8px"><b style="color:var(--txt)">Pourquoi c'est un modèle :</b> ${esc(t.modele || "—")}</p>
    <p class="note">${dateFr(t.date)}${t.hEntree ? " · " + esc(t.hEntree) : ""}</p>
    <button class="btn ghost" data-open="${t.id}" style="padding:7px 12px;font-size:13px">Ouvrir le trade</button>
  </section>`;
  return `
  <p class="lead" style="margin-bottom:14px">Tes trades modèles, avec leurs captures : ta référence visuelle de ce qu'est un vrai setup. Pour en ajouter un, coche « ★ Ajouter à ma bibliothèque » dans le trade.</p>
  <div class="seg" style="margin-bottom:16px">${[["tous", "Tous"], ["A+", "A+"], ["H4", "FVG H4"], ["H1", "FVG H1"], ["IFVG", "IFVG"], ["Breaker", "Breaker"]].map(([k, l]) => `<button data-lib="${k}" class="${J.libSetup === k ? "on" : ""}">${l}</button>`).join("")}</div>
  ${lib.length ? `<div class="grid g3">${lib.map(card).join("")}</div>` : `<div class="card empty"><p>Ta bibliothèque est vide pour l'instant.</p></div>`}`;
}

/* ── export / import ── */
function toCSV() {
  const cols = ["Date", "Marché", "Sens", "Heure entrée", "Heure sortie", "Setup", "Zone", "FVG en OTE", "Golden zone", "Résultat R", "Montant $", "Séquence respectée", "Étapes manquées", "Checklist", "Émotion avant", "Émotion après", "Modèle", "Note", "Stratégie", "Session", "Confirmation", "Unité de cassure", "Bon côté du Fibonacci", "Compte"];
  const q = (s) => `"${String(s == null ? "" : s).replace(/"/g, '""')}"`;
  const rows = getTrades().sort((a, b) => a.date.localeCompare(b.date)).map((t) => [t.date, t.marche, t.sens, t.hEntree, t.hSortie, t.setup, t.zoneTf, t.fvgOte ? "oui" : "non", t.golden ? "oui" : "non", String(t.r).replace(".", ","), t.usd === "" || t.usd == null ? "" : String(t.usd).replace(".", ","), t.respect ? "oui" : "non", (t.manque || []).join(" / "), t.checklist ? `${t.checklist.n}/${t.checklist.total}` : "", t.emoAvant, t.emoApres, t.favori ? "oui" : "non", t.note, isOld(t) ? t.modeleStrat || "ancienne" : t.strat, tradeSes(t), t.conf, t.ltf, isOld(t) ? "" : t.fib ? "oui" : "non", t.compte].map(q).join(";"));
  return "﻿" + [cols.map(q).join(";"), ...rows].join("\r\n");
}
async function exportAll() {
  const keys = ["trades", "reviews", "monthReviews", "weeks", "prep", "events", "csv", "valid", "contracts", "riskDays", "checklists", "etudes"];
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
    el.innerHTML = on ? `Synchronisation : ${syncLabel()}.` : `Tes données restent dans ce navigateur. ${d == null ? "<b style='color:var(--warn)'>Aucune sauvegarde exportée pour l'instant.</b>" : d > 7 ? `<b style='color:var(--warn)'>Dernière sauvegarde il y a ${d} jours.</b>` : `Dernière sauvegarde il y a ${d} jour${d > 1 ? "s" : ""}.`}`;
    if (box && typeof syncCard === "function") { box.innerHTML = syncCard(); bindSync(box); }
    return;
  }
  try {
    const i = await (await fetch("/api/info")).json();
    el.innerHTML = `${SYNC.ok === false ? "<b style='color:var(--red2)'>Serveur local injoignable : les dernières modifications restent dans ce navigateur.</b> " : ""}Version ordinateur : données dans le dossier du projet (donnees/). Copie hebdomadaire : ${i.backup ? "dernière le " + i.backup : "la première sera faite à ta prochaine modification"}.${i.lan && i.urls.length ? ` <b>Sur ton téléphone (même Wi-Fi) :</b> ${i.urls.map((u) => `<span class="chip">${esc(u)}</span>`).join(" ")}` : ""}`;
    if (syncOn()) el.innerHTML += ` Synchronisation : <span id="syncState">${syncLabel()}</span>.`;
    if (box) { box.innerHTML = syncable() ? syncCard() : ""; if (syncable()) bindSync(box); }
  } catch (e) { el.textContent = ""; }
}

BINDS.journal = (view) => {
  bindAcc(view);
  view.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { J.view = b.dataset.view; render(); }));
  view.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => { J.filter = b.dataset.filter; render(); }));
  view.querySelectorAll("[data-lib]").forEach((b) => b.addEventListener("click", () => { J.libSetup = b.dataset.lib; render(); }));
  view.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => { J.view = "edit"; J.editId = b.dataset.open; J.pending = {}; J.forced = null; render(); window.scrollTo(0, 0); }));
  view.querySelectorAll("[data-thumb]").forEach((el) => showThumb(el, el.dataset.thumb));
  const act = (a) => view.querySelector(`[data-act="${a}"]`);
  act("new") && act("new").addEventListener("click", openNewTrade);
  act("csv") && act("csv").addEventListener("click", () => { download(`juv-journal-${isoToday()}.csv`, toCSV(), "text/csv"); });
  act("json") && act("json").addEventListener("click", exportAll);
  act("import") && act("import").addEventListener("change", (e) => { if (e.target.files[0]) importAll(e.target.files[0]); });
  act("print") && act("print").addEventListener("click", () => window.print());
  view.querySelectorAll("[data-week]").forEach((b) => b.addEventListener("click", () => { J.week = addDays(J.week, +b.dataset.week); render(); }));
  view.querySelectorAll("[data-month]").forEach((b) => b.addEventListener("click", () => {
    const [y, m] = J.month.split("-").map(Number), d = new Date(Date.UTC(y, m - 1 + +b.dataset.month, 1));
    J.month = d.toISOString().slice(0, 7); render();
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
    if (J.pending[k]) { box.style.backgroundImage = `url("${J.pending[k]}")`; box.classList.add("has"); }
    else if (t && t[key]) showThumb(box, t[key]);
  });
  form.querySelectorAll("[data-file]").forEach((inp) => inp.addEventListener("change", async () => {
    const f = inp.files[0]; if (!f) return;
    try {
      const k = inp.dataset.file;
      J.pending[k] = await fileToImage(f);
      const box = view.querySelector(`#shot-${k}`);
      box.style.backgroundImage = `url("${J.pending[k]}")`; box.classList.add("has");
    } catch (e) { toast("Image illisible."); }
  }));
  form.querySelectorAll("[data-r]").forEach((b) => b.addEventListener("click", () => {
    form.r.value = b.dataset.r;
    form.querySelectorAll("[data-r]").forEach((x) => x.classList.toggle("on", x === b));
  }));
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
  act("cancel").addEventListener("click", () => { if (REC) REC.stop(); J.view = "list"; J.forced = null; render(); });
  act("delete") && act("delete").addEventListener("click", async () => {
    if (!confirm("Supprimer définitivement ce trade et ses captures ? Ce n'est pas réversible.")) return;
    setTrades(getTrades().filter((x) => x.id !== t.id));
    DB.set("tradesDel", [...DB.get("tradesDel", []), t.id].slice(-300)); // pour que la synchronisation l'efface aussi ailleurs
    if (t.imgAvant) await IMG.del(t.imgAvant).catch(() => {});
    if (t.imgApres) await IMG.del(t.imgApres).catch(() => {});
    J.view = "list"; toast("Trade supprimé."); render();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (REC) REC.stop();
    const fd = new FormData(form);
    const r = parseFloat(String(fd.get("r")).replace(",", "."));
    if (!fd.get("compte")) { toast("Choisis le compte : réel ou démo."); form.querySelector('input[name="compte"]').closest(".field").scrollIntoView({ block: "center" }); return; }
    if (!fd.get("marche")) { toast("Choisis le marché."); return; }
    if (isNaN(r)) { toast("Indique le résultat en R."); return; }
    const respect = fd.get("respect") === "Oui";
    const usdRaw = String(fd.get("usd") || "").replace(",", ".");
    const rec = Object.assign({}, t || { id: uid(), createdAt: new Date().toISOString() }, { _t: Date.now(),
      date: fd.get("date") || isoToday(), compte: fd.get("compte"), marche: fd.get("marche"), sens: fd.get("sens") || "",
      hEntree: fd.get("hEntree") || "", hSortie: fd.get("hSortie") || "", setup: fd.get("setup") || "Standard", zoneTf: fd.get("zoneTf") || "",
      ...(old ? { modeleStrat: fd.get("modeleStrat") || "", fvgOte: fd.get("fvgOte") === "Oui", golden: fd.get("golden") === "Oui" } : { strat: "3.0", fib: fd.get("fib") === "Oui", conf: fd.get("conf") || "", ltf: fd.get("ltf") || "" }), r,
      usd: usdRaw === "" ? null : parseFloat(usdRaw), respect, manque: respect ? [] : fd.getAll("manque"), note: fd.get("note") || "",
      emoAvant: fd.get("emoAvant") || "", emoApres: fd.get("emoApres") || "", favori: !!fd.get("favori"), modele: fd.get("modele") || "",
    });
    if (!respect && !rec.manque.length) { toast("Séquence pas respectée : coche l'étape qui a manqué."); return; }
    // la checklist en cours est rattachée au nouveau trade, puis remise à zéro pour le suivant
    if (!t) rec.checklist = { n: nChecked(), total: TOTAL, modele: CL.modele, blocked: !!CL.blocked, ids: ALL_IDS.filter((id) => CL.checked[id]), trade: CL.trade };
    for (const k of ["avant", "apres"]) if (J.pending[k]) {
      const key = "img" + (k === "avant" ? "Avant" : "Apres");
      const id = rec[key] || uid();
      try { await IMG.put(id, J.pending[k]); rec[key] = id; } catch (err) { toast("Capture non enregistrée."); }
    }
    const list = getTrades().filter((x) => x.id !== rec.id); list.push(rec);
    if (setTrades(list)) {
      if (accView() !== "Tous" && accView() !== rec.compte) DB.set("compte", rec.compte); // le trade doit être visible dans la liste
      if (!t) { linkFiche(rec.id); resetCL(); }
      toast(t ? "Trade mis à jour." : "Trade ajouté au journal. Checklist remise à zéro pour le prochain.");
      J.view = "list"; J.pending = {}; J.forced = null; render(); window.scrollTo(0, 0);
    }
  });
};
PAGES.journal = pageJournal;
