/* Académie : vidéos, lives et exercices choisis un par un pour les membres, à part de « Mes études ».
   Une vidéo de mes études est seulement citée ici : ses notes, ses captures, ses trades et ses moments marqués n'entrent jamais dans l'Académie. */
"use strict";

const AC = { tab: "me", id: null, th: "Tout", mem: false };
const AC_TH = ["Biais journalier", "FVG", "Liquidité", "IFVG et breaker", "Gestion du risque", "Trade complet"];
const AC_K = { video: ["Vidéo", "Vidéos", "play"], live: ["Live", "Lives", "mic"], exo: ["Exercice", "Exercices", "check"] };
/* exercices déjà présents dans mes idées, proposés ici mais jamais ajoutés tout seuls : idée → thème */
const AC_PRE = { i2: "FVG", i4: "FVG", i7: "IFVG et breaker", i9: "Gestion du risque" };

const getAcad = () => DB.get(mbIs() ? "acadM" : "acad", []); // un membre lit la liste reçue, il ne peut rien y changer
if (mbIs()) AC.mem = true;
const acGet = (id) => getAcad().find((x) => x.id === id) || null;
function acPut(x) { x._t = Date.now(); return DB.set("acad", [...getAcad().filter((y) => y.id !== x.id), x]); }
function acUpd(id, fn) { const x = acGet(id); if (!x) return null; fn(x); if (acMiss(x).length) x.on = false; acPut(x); return x; }
function acDel(id) { DB.set("acadDel", [...DB.get("acadDel", []), id].slice(-300)); DB.set("acad", getAcad().filter((x) => x.id !== id)); }
const acNew = (k, o = {}) => ({ id: uid(), at: Date.now(), k, th: "", titre: "", txt: "", link: "", vid: "", rep: "", date: "", h: "", min: 60, sol: "", but: 0, on: false, ...o });

/* seulement une vraie adresse https, sans identifiant caché dedans */
function acUrl(s) {
  s = String(s || "").trim(); if (!s) return "";
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : "https://" + s); return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password ? u.href : ""; } catch (e) { return ""; }
}
/* ── photo de couverture ── la mienne d'abord, sinon l'affiche YouTube, sinon l'image de la vidéo. Petite : elle part avec la liste chez les membres. */
const acOkCov = (s) => (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s || "") && s.length < 90000 ? s : "");
function acSmall(src) {
  return new Promise((res, rej) => {
    const im = new Image(); im.onerror = () => rej(new Error("image illisible"));
    im.onload = () => {
      const c = document.createElement("canvas"), W = 640, H = 360, k = Math.max(W / im.width, H / im.height), w = im.width * k, h = im.height * k; c.width = W; c.height = H;
      const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.fillStyle = "#08080a"; g.fillRect(0, 0, W, H); g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
      let q = 0.84, d = c.toDataURL("image/jpeg", q); while (d.length > 60000 && q > 0.3) d = c.toDataURL("image/jpeg", (q -= 0.08)); res(d);
    };
    im.src = src;
  });
}
const acYtOf = (x) => acYt(acUrl(x.k === "live" ? x.rep || x.link : x.link));
/* ce qu'il faut mettre sur la vignette : [attributs, y a-t-il une affiche ?] */
function acPic(x) {
  const c = acOkCov(x.cov), y = acYtOf(x), q = acVid(x.vid), im = q && (q.v.cov || q.v.img);
  return c ? [`style="background-image:url('${c}')"`, true] : y ? [`data-yt="${esc(y)}"`, true] : im ? [`data-thumb="${esc(im)}"`, !!q.v.cov] : ["", false];
}
/* l'affiche en grand n'existe pas toujours chez YouTube : la petite existe toujours */
function acPics(box) {
  box.querySelectorAll("[data-thumb]").forEach((el) => showThumb(el, el.dataset.thumb));
  box.querySelectorAll("[data-yt]").forEach((el) => {
    const go = (L) => { if (!L.length) return; const u = `https://i.ytimg.com/vi/${el.dataset.yt}/${L[0]}.jpg`, im = new Image(); im.onload = () => (im.naturalWidth > 120 ? (el.style.backgroundImage = `url("${u}")`) : go(L.slice(1))); im.onerror = () => go(L.slice(1)); im.src = u; };
    go(["maxresdefault", "mqdefault"]);
  });
}
function acCovHtml(x) {
  const [p, on] = acPic(x), mine = !!acOkCov(x.cov);
  return `<span>Photo de couverture</span><div class="ac-cv"><div class="et-i" ${p}>${p ? "" : `<i>${svg(AC_K[x.k][2])}</i>`}</div><div><p>${mine ? (x.covE ? "La couverture de ma vidéo." : "Ma photo.") : acYtOf(x) ? "L'affiche YouTube, prise toute seule." : on ? "La couverture de ma vidéo." : x.k === "video" ? "Sans photo, je prends l'affiche YouTube dès qu'il y a un lien." : "Facultatif."} Format conseillé : 1280 × 720.</p>
    <div class="actions"><label class="btn">${mine ? "Changer la photo" : "Choisir une photo"}<input type="file" accept="image/*" data-accov hidden></label>${mine && !x.covE ? `<button type="button" class="btn ghost" data-aca="cov0">Retirer</button>` : ""}</div></div></div>`;
}
/* la vidéo citée, avec l'étude d'où elle vient (je n'en montre que l'image et la durée) */
const acVid = (id) => { if (!id) return null; for (const e of getEtudes()) { const v = (e.vids || []).find((x) => x.id === id); if (v) return { v, e }; } return null; };
const acUses = (id) => getAcad().filter((x) => x.vid === id);
/* les heures d'un live s'écrivent à l'heure de Toronto */
function acTime(x) {
  if (!x.date || !x.h) return null;
  const g = Date.parse(`${x.date}T${x.h}:00Z`); if (!isFinite(g)) return null;
  const off = (t) => Date.parse(new Date(t).toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T") + "Z") - t;
  return g - off(g - off(g));
}
function acLive(x, now = Date.now()) { const t = acTime(x); return t == null ? "" : now < t ? "av" : now < t + (x.min || 60) * 60000 ? "on" : "fin"; }
function acWhen(x) {
  const t = acTime(x); if (t == null) return "Date à choisir";
  const f = (tz) => new Date(t).toLocaleString("fr-CA", { ...(tz ? { timeZone: tz } : {}), weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(/ 1 (?=\p{L})/u, " 1er "), a = f(TZ), b = f();
  return a === b ? a : `${b}, heure d'ici (${new Date(t).toLocaleTimeString("fr-CA", { timeZone: TZ, hour: "2-digit", minute: "2-digit" })} à Toronto)`;
}
/* ce qui manque avant de pouvoir le montrer */
function acMiss(x) {
  const m = []; if (!x.titre.trim()) m.push("un titre"); if (!AC_TH.includes(x.th)) m.push("un thème");
  if (x.k === "video" && !acVid(x.vid) && !acUrl(x.link)) m.push("une vidéo ou un lien");
  if (x.k === "live") { if (acTime(x) == null) m.push("la date et l'heure"); if (!acUrl(x.link) && !acUrl(x.rep) && !acVid(x.vid)) m.push("le lien du live"); }
  if (x.k === "exo" && !x.txt.trim()) m.push("la consigne");
  return m;
}
const acOn = (x) => x.on && !acMiss(x).length;
const acName = (x) => x.titre.trim() || `${AC_K[x.k][0]} sans titre`;
/* prêt, mais rien ne peut partir : il manque le lien */
const acNoLink = (x) => mbChef() && acOn(x) && !acShare(x);
const acSee = () => getAcad().filter((x) => !AC.mem || (acOn(x) && !acNoLink(x)));
/* mon exercice à moi reste dans Mes études */
const acMine = (x) => getEtudes().find((e) => e.idee === "a:" + x.id) || null;
const acScore = (e) => { const n = e ? e.ok + e.ko : 0; return n ? `${e.ok} sur ${n} réussis` : ""; };

/* ── liste ── */
/* un lien YouTube se regarde ici, sans ouvrir une autre page */
function acYt(u) {
  try { const x = new URL(u), h = x.hostname.replace(/^(www|m)\./, ""), id = h === "youtu.be" ? x.pathname.slice(1).split("/")[0] : h === "youtube.com" ? x.searchParams.get("v") || (x.pathname.match(/^\/(?:live|shorts|embed)\/([^/]+)/) || [])[1] : ""; return /^[\w-]{11}$/.test(id || "") ? id : ""; } catch (e) { return ""; }
}
const acFrame = (u) => { const id = acYt(u); return id ? `<div class="ac-y"><iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0" title="Vidéo" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>` : ""; };
const acTabs = () => `<div class="seg ac-t" role="group" aria-label="Partie">${[["me", "Mes études"], ["ac", "Académie"], ...(mbCfg() ? [["co", "Communauté"]] : []), ...(mbChef() ? [["mb", "Membres"]] : [])].map(([k, n]) => `<button type="button" data-act="${k}" class="${AC.tab === k ? "on" : ""}" aria-pressed="${AC.tab === k}">${n}${k === "mb" ? `<em ${(MB.dem || []).length ? "" : "hidden"}>${(MB.dem || []).length || ""}</em>` : k === "co" ? `<em ${CO.neuf ? "" : "hidden"}>${CO.neuf || ""}</em>` : ""}</button>`).join("")}</div>`;
function acCard(x, no) {
  const q = acVid(x.vid), [im, cov] = acPic(x), s = x.k === "live" ? acLive(x) : "", mine = x.k === "exo" ? acMine(x) : null;
  const d = x.k === "live" ? (s === "on" ? "En direct maintenant" : s === "fin" ? (acUrl(x.rep) || q ? "Terminé · à revoir" : "Terminé") : acWhen(x)) : x.k === "video" ? (q ? (q.v.dur ? vTime(q.v.dur) : "Vidéo") : acUrl(x.link) ? "Lien" : "") : acScore(mine) || (mine ? "Commencé" : x.but ? `Objectif ${x.but}` : "");
  return `<button type="button" class="card et-c ${no && AC.mem && pcSeen(x.id) ? "pc-vu" : ""}" data-aco="${esc(x.id)}"><span class="et-i ac-i" ${im}>${cov ? "" : im ? svg("play") : `<i>${svg(AC_K[x.k][2])}</i>`}${no ? `<em class="pc-no">${no}</em>` : ""}</span>
    <span class="et-x"><small>${esc(x.th || "Thème à choisir")}</small><b>${esc(acName(x))}</b><span>${esc(d)}${no && AC.mem && pcSeen(x.id) ? `${d ? " · " : ""}✓ Vue` : ""}</span>${AC.mem ? "" : `<span class="chip ${acNoLink(x) ? "gold" : acOn(x) ? "ok" : "dim"}">${acNoLink(x) ? "Lien manquant" : acOn(x) ? "Prêt" : "Brouillon"}</span>`}</span></button>`;
}
function acList() {
  const L = acSee(), F = L.filter((x) => AC.th === "Tout" || x.th === AC.th), i = (x) => { const n = AC_TH.indexOf(x.th); return n < 0 ? 99 : n; };
  const by = { video: pcSort, exo: (a, b) => i(a) - i(b) || a.at - b.at, live: (a, b) => { const A = acLive(a) === "fin", B = acLive(b) === "fin"; return A - B || (A ? -1 : 1) * ((acTime(a) || 0) - (acTime(b) || 0)); } };
  const next = L.filter((x) => x.k === "live" && acOn(x) && ["av", "on"].includes(acLive(x))).sort((a, b) => acTime(a) - acTime(b))[0];
  const have = new Set(getAcad().map((x) => x.src)), pre = AC.mem ? [] : ET_IDEES.filter((x) => AC_PRE[x[0]] && !have.has(x[0]));
  const ths = AC_TH.filter((t) => L.some((x) => x.th === t));
  return `${pageHead("Études", "Académie", "J'apprends avec les vidéos, les lives et les exercices.", mbIs() ? "" : `<button type="button" class="btn" data-aca="mem" aria-pressed="${AC.mem}">${AC.mem ? "Revenir à la gestion" : "Voir comme un membre"}</button>`)}${acTabs()}
  ${AC.mem ? "" : `<section class="card ac-n"><div><h2>Ajouter à l'Académie</h2><p>Je choisis chaque élément moi-même. Rien ne vient tout seul de mes études, et tout commence en brouillon.</p></div>
    <div class="actions">${Object.entries(AC_K).map(([k, n]) => `<button type="button" class="btn ${k === "video" ? "red" : ""}" data-acn="${k}">${n[0]}</button>`).join("")}</div><p class="note">${mbChef() ? "Les membres voient un élément prêt seulement quand je l'envoie." : "Pour l'instant, cette page reste chez moi. Les membres la verront quand leurs accès existeront."}</p></section>${mbBox()}`}
  ${next ? `<section class="card ac-v"><div><small>${acLive(next) === "on" ? "En direct maintenant" : "Prochain live"}</small><h2>${esc(acName(next))}</h2><p>${esc(acWhen(next))}</p></div><button type="button" class="btn ${acLive(next) === "on" ? "red" : ""}" data-aco="${esc(next.id)}">Voir le live</button></section>` : ""}
  ${ths.length > 1 ? `<div class="st-by ac-f" role="group" aria-label="Thème">${["Tout", ...ths].map((t) => `<button type="button" data-acth="${esc(t)}" class="${AC.th === t ? "on" : ""}" aria-pressed="${AC.th === t}">${esc(t)}</button>`).join("")}</div>` : ""}
  ${Object.entries(AC_K).map(([k, n]) => { const G = F.filter((x) => x.k === k).sort(by[k]); return k === "video" ? pcList(G) : G.length ? `<section class="et-s"><div class="sec-head"><h2>${n[1]}</h2></div><div class="et-g">${G.map(acCard).join("")}</div></section>` : ""; }).join("")}
  ${F.length ? "" : `<section class="card empty ac-0"><h2>${AC.mem ? "Rien à montrer pour l'instant" : "L'Académie est vide"}</h2><p>${AC.mem ? mbIs() ? "Les vidéos, les lives et les exercices arriveront ici." : "Un membre voit seulement ce qui est marqué « Prêt »." : "Commence par une vidéo de tes études, ou par un exercice proposé plus bas."}</p></section>`}
  ${pre.length ? `<section class="et-s"><div class="sec-head"><h2>Exercices proposés</h2></div><div class="et-g">${pre.map((x) => `<article class="card et-d"><small>${esc(AC_PRE[x[0]])} · objectif ${x[4]}</small><h3>${esc(x[2])}</h3><p>${esc(x[3])}</p><button type="button" class="btn" data-acp="${x[0]}">Ajouter en brouillon</button></article>`).join("")}</div></section>` : ""}`;
}

/* ── un élément, comme un membre le voit ── */
const acOut = (u, t, red) => `<a class="btn ${red ? "red" : ""}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>`;
function acMedia(x) {
  const u = acUrl(x.link), r = acUrl(x.rep), q = AC.mem && mbChef() ? null : acVid(x.vid), s = x.k === "live" ? acLive(x) : "";
  if (x.k === "live" && s !== "fin") return `<p class="ac-w">${esc(acWhen(x))}</p>${u ? `<div class="actions">${acOut(u, s === "on" ? "Rejoindre le live" : "Ouvrir le lien du live", s === "on")}</div>` : ""}`;
  const v = q ? `<div class="et-p" data-acv="${esc(q.v.id)}"><p>Je cherche la vidéo…</p></div>` : "", l = x.k === "live" ? r : u;
  return `${x.k === "live" ? `<p class="ac-w">Terminé, ${esc(acWhen(x))}</p>` : ""}${v}${l && !q ? acFrame(l) : ""}${l ? `<div class="actions">${acOut(l, x.k === "live" ? "Revoir le live" : x.k === "exo" ? "Ouvrir le lien" : acYt(l) ? "Ouvrir sur YouTube" : "Regarder la vidéo", !q && x.k !== "exo" && !acYt(l))}</div>` : ""}${x.k === "live" && !q && !r ? `<p class="note">La rediffusion n'est pas disponible.</p>` : ""}`;
}
function acShow(x) {
  const m = x.k === "exo" ? acMine(x) : null;
  return `<section class="card ac-s"><small>${AC_K[x.k][0]} · ${esc(x.th)}</small><h1>${esc(acName(x))}</h1>${acMedia(x)}${x.k === "video" ? pcFoot(x) : ""}${x.txt.trim() ? `<p class="ac-x">${esc(x.txt.trim())}</p>` : ""}
    ${x.k === "exo" ? `<div class="actions"><button type="button" class="btn red" data-aca="exo">${m ? "Reprendre mon exercice" : "Faire cet exercice"}</button></div><p class="note">${acScore(m) ? `Mon score : ${acScore(m)}. ` : ""}Mon travail reste dans « Mes études ».</p>${x.sol.trim() ? `<details><summary>Voir la correction</summary><p class="ac-x">${esc(x.sol.trim())}</p></details>` : ""}` : ""}</section>`;
}

/* ── le même, côté gestion ── */
function acState(x) {
  const m = acMiss(x), on = acOn(x);
  if (acNoLink(x)) return `<h2>Les membres ne le voient pas encore</h2><p>La vidéo est sur mon ordinateur. Il faut un lien pour qu'ils la voient.</p>
    <ol class="ac-yt"><li>Je mets la vidéo sur YouTube, en « Non répertorié ».</li><li>Je colle son lien dans la case « Ou un lien ».</li><li>Je reviens à l'Académie et je touche « Envoyer aux membres ».</li></ol>
    <div class="actions"><a class="btn red" href="https://www.youtube.com/upload" target="_blank" rel="noopener noreferrer">Ouvrir YouTube</a><button type="button" class="btn" data-aca="on">Remettre en brouillon</button></div>`;
  return `<h2>${on ? "Prêt pour les membres" : "Brouillon"}</h2><p>${on ? (acShare(x) ? "Il part chez les membres quand je touche « Envoyer aux membres », dans l'Académie." : "Il faut encore un lien : un membre ne peut pas lire une vidéo de mes études.") : m.length ? `Il manque ${m.length > 1 ? m.slice(0, -1).join(", ") + " et " + m[m.length - 1] : m[0]}.` : "Tout est rempli. Je décide quand il est prêt."}</p>
    <div class="actions"><button type="button" class="btn ${on ? "" : "red"}" data-aca="on" ${m.length ? "disabled" : ""}>${on ? "Remettre en brouillon" : "Marquer comme prêt"}</button></div>`;
}
function acEdit(x) {
  const F = (n, h, c = "") => `<label class="field ${c}"><span>${n}</span>${h}</label>`, t = (k, ph, max) => `<input type="text" data-ace="${k}" maxlength="${max}" value="${esc(x[k])}" placeholder="${esc(ph)}">`, a = (k, ph, r) => `<textarea data-ace="${k}" rows="${r}" maxlength="4000" placeholder="${esc(ph)}">${esc(x[k])}</textarea>`;
  const u = (k, ph) => `<input type="text" inputmode="url" autocapitalize="off" spellcheck="false" data-ace="${k}" maxlength="500" value="${esc(x[k])}" placeholder="${ph}"><em class="ac-e" data-acu="${k}">${x[k].trim() && !acUrl(x[k]) ? "Ce lien n'est pas valable. Il doit commencer par https://" : ""}</em>`;
  const V = getEtudes().flatMap((e) => (e.vids || []).filter((v) => v.size || !(VX.rec && VX.rec.id === v.id)).map((v, i) => [v.id, v.at || e.at, `${dateFr(e.date)} · ${etName(e)}${e.marche ? " · " + e.marche : ""}${v.dur ? " · " + vTime(v.dur) : ""}${i ? ` (${i + 1})` : ""}`])).sort((p, q) => q[1] - p[1]);
  const pick = (n) => F(n, `<select data-ace="vid"><option value="">Aucune</option>${x.vid && !acVid(x.vid) ? `<option value="${esc(x.vid)}" selected>Vidéo supprimée de mes études</option>` : ""}${V.map((v) => `<option value="${esc(v[0])}" ${x.vid === v[0] ? "selected" : ""}>${esc(v[2])}</option>`).join("")}</select>`);
  const body = x.k === "video" ? pick("Une vidéo de mes études") + F("Ou un lien (YouTube, Telegram…)", u("link", "https://"))
    : x.k === "live" ? `<div class="ac-2">${F("Date", `<input type="date" data-ace="date" value="${esc(x.date)}">`)}${F("Heure de Toronto", `<input type="time" data-ace="h" value="${esc(x.h)}">`)}${F("Durée (minutes)", `<input type="number" min="10" max="600" inputmode="numeric" data-ace="min" value="${x.min || ""}">`)}</div>${F("Lien du live", u("link", "https://"))}${F("Lien de la rediffusion, après le live", u("rep", "https://"))}${pick("Ou une vidéo de mes études, pour revoir le live")}`
    : "";
  return `<div class="et-w"><div class="et-l"><section class="card"><div class="fields">
      ${F("Titre", t("titre", { video: "ex. Lire le Daily avant tout", live: "ex. Live du mardi, session de Londres", exo: "ex. Clôture ou mèche ?" }[x.k], 100))}
      <div class="field"><span>Thème</span><div class="seg wrap" role="group" aria-label="Thème">${AC_TH.map((h) => `<button type="button" data-acs="${esc(h)}" class="${x.th === h ? "on" : ""}" aria-pressed="${x.th === h}">${esc(h)}</button>`).join("")}</div></div>
      ${body}<div class="field" id="acCov">${acCovHtml(x)}</div>${F(x.k === "exo" ? "Consigne" : "Description (facultatif)", a("txt", x.k === "exo" ? "Ce que le membre doit faire, étape par étape" : "Ce qu'on apprend ici", x.k === "exo" ? 6 : 4))}
      ${x.k === "exo" ? `${F("Correction (facultatif)", a("sol", "Le membre l'ouvre quand il a fini", 4))}<div class="ac-2">${F("Objectif (nombre)", `<input type="number" min="0" max="500" inputmode="numeric" data-ace="but" value="${x.but || ""}" placeholder="ex. 20">`)}</div>${F("Lien utile (facultatif)", u("link", "https://"))}` : ""}</div></section></div>
    <div class="et-l"><section class="card" id="acState" aria-live="polite">${acState(x)}</section>
      ${x.k !== "exo" ? `<section class="card" id="acPrev" ${acVid(x.vid) ? "" : "hidden"}>${acPrev(x)}</section>` : ""}</div></div>`;
}
const acPrev = (x) => { const q = acVid(x.vid); return q ? `<h2>La vidéo choisie</h2><div class="et-p" data-acv="${esc(q.v.id)}"><p>Je cherche la vidéo…</p></div><p class="note">Seule la vidéo est montrée. Mes notes, captures et trades de cette étude restent privés. Regarde-la en entier avant de la marquer comme prête : ce que tu montres et dis à l'écran sera visible.</p>` : ""; };
function acPage() {
  if (mbIs() && !MB.s.ac) return `${pageHead("Études", "Académie", "J'apprends avec les vidéos, les lives et les exercices.", "")}${acTabs()}${mbLock()}`;
  const x = AC.id && acGet(AC.id); if (!x || (AC.mem && (!acOn(x) || acNoLink(x)))) { AC.id = null; return acList(); }
  return `<div class="et-top"><button type="button" class="btn ghost" data-aca="back">← Académie</button>${mbIs() ? "" : AC.mem ? `<button type="button" class="btn ghost" data-aca="mem">Modifier</button>` : `<div class="actions"><button type="button" class="btn" data-aca="mem" id="acSee" ${acOn(x) && !acNoLink(x) ? "" : "hidden"}>Aperçu</button><button type="button" class="btn ghost danger" data-aca="del">Retirer</button></div>`}</div>${AC.mem ? acShow(x) : acEdit(x)}`;
}

/* ── lecteur : la vidéo seule ── */
async function acPlay(only) {
  if (syncOn()) vsFar(60000).then(vsShow, () => vsShow());
  for (const p of document.querySelectorAll(only ? `#et [data-acv="${CSS.escape(only)}"]` : "#et [data-acv]")) {
    const id = p.dataset.acv, url = await vidUrl(id); if (!p.isConnected) return;
    if (!url) { p.innerHTML = `<p data-vs="${esc(id)}" data-here="0">Vidéo introuvable sur cet appareil.</p>`; vsShow(); continue; }
    p.innerHTML = `<video controls playsinline preload="metadata" src="${esc(url)}"></video>`;
    const el = p.querySelector("video");
    el.addEventListener("loadedmetadata", () => vidFix(el), { once: true });
    el.addEventListener("error", () => { if (el.isConnected) el.outerHTML = `<p>Ce navigateur ne sait pas lire cette vidéo.</p>`; });
  }
}

function acBind(box) {
  const top = () => { render(); window.scrollTo(0, 0); }, empty = (x) => x && !["titre", "txt", "link", "vid", "rep", "date", "h", "sol", "th", "cov"].some((k) => String(x[k]).trim());
  const cov = (x) => { const c = box.querySelector("#acCov"); if (c && x) { c.innerHTML = acCovHtml(x); acPics(c); } };
  acPics(box); acPlay(); mbOpen(box);
  const paint = (x) => { const s = box.querySelector("#acState"), v = box.querySelector("#acSee"); if (s) s.innerHTML = acState(x); if (v) v.hidden = !acOn(x) || acNoLink(x); };
  const A = {
    mem: () => { AC.mem = !AC.mem; AC.th = "Tout"; top(); },
    cov0: () => { const y = acUpd(AC.id, (x) => { x.cov = ""; x.covE = false; }); cov(y); fromVid(y); const i = box.querySelector("[data-aca=back]"); if (i) i.focus({ preventScroll: true }); toast("Photo retirée."); },
    back: () => { if (empty(acGet(AC.id))) acDel(AC.id); AC.id = null; top(); },
    del: () => { const x = acGet(AC.id); if (!x || (!empty(x) && !confirm(`Retirer « ${acName(x)} » de l'Académie ?${x.vid ? " La vidéo reste dans tes études." : ""}`))) return; acDel(x.id); AC.id = null; top(); toast("Retiré de l'Académie."); },
    on: () => { paint(acUpd(AC.id, (x) => { x.on = !acOn(x); })); const b = box.querySelector('[data-aca="on"]'); if (b) b.focus({ preventScroll: true }); },
    exo: () => { const x = acGet(AC.id); let e = acMine(x); if (!e) { e = etNew({ idee: "a:" + x.id, cat: "Exercice", titre: x.titre, note: x.txt.trim() + "\n\n", but: x.but }); etPut(e); } ET.id = e.id; AC.tab = "me"; top(); },
  };
  box.addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b || b.disabled) return; const d = b.dataset;
    if (pcClick(d)) return;
    if (d.aca) A[d.aca]();
    else if (d.aco) { AC.id = d.aco; top(); }
    else if (d.acn) { const x = acNew(d.acn); acPut(x); AC.id = x.id; top(); }
    else if (d.acp) { const i = ET_IDEES.find((x) => x[0] === d.acp), x = acNew("exo", { src: i[0], th: AC_PRE[i[0]], titre: i[2], txt: i[3], but: i[4] }); acPut(x); AC.id = x.id; top(); }
    else if (d.acth) { AC.th = d.acth; etRefresh(); }
    else if (d.acs) { const x = acUpd(AC.id, (y) => { y.th = d.acs; }); b.parentElement.querySelectorAll("button").forEach((q) => { const on = q === b; q.classList.toggle("on", on); q.setAttribute("aria-pressed", on); }); paint(x); }
  });
  /* la couverture de l'étude suit la vidéo choisie, sauf si j'ai mis une photo à moi */
  const fromVid = async (x) => { if (x.cov && !x.covE) return; const q = acVid(x.vid), s = q && q.v.cov ? await IMG.get(q.v.cov).catch(() => null) : null, c = s ? await acSmall(s).catch(() => "") : ""; const y = acUpd(x.id, (z) => { z.cov = c; z.covE = !!c; }); if (AC.id === x.id) cov(y); };
  box.addEventListener("change", async (ev) => {
    if (!("accov" in ev.target.dataset) || !ev.target.files[0]) return; const id = AC.id;
    try { const c = await acSmall(await fileToImage(ev.target.files[0], 1280, 0.92)), y = acUpd(id, (x) => { x.cov = c; x.covE = false; }); if (AC.id === id) cov(y); toast("Photo ajoutée."); } catch (e) { toast("Image non ajoutée. Choisis une photo JPG ou PNG."); }
  });
  const save = (ev) => {
    const el = ev.target, k = el.dataset.ace; if (!k) return;
    const lim = { but: [0, 500, 0], min: [10, 600, 60] }[k];
    const x = acUpd(AC.id, (y) => { y[k] = lim ? Math.max(lim[0], Math.min(lim[1], Math.round(+el.value || lim[2]))) : el.value; }); if (!x) return;
    const w = box.querySelector(`[data-acu="${k}"]`); if (w) w.textContent = el.value.trim() && !acUrl(el.value) ? "Ce lien n'est pas valable. Il doit commencer par https://" : "";
    if (k === "vid" && ev.type === "change") { const p = box.querySelector("#acPrev"); if (p) { p.innerHTML = acPrev(x); p.hidden = !acVid(x.vid); acPlay(); } fromVid(x); }
    if ((k === "link" || k === "rep") && ev.type === "change") cov(x);
    paint(x);
  };
  box.addEventListener("input", save); box.addEventListener("change", save);
}
