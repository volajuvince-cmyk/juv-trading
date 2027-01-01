/* Mon trade, expliqué : ce que le prix fait depuis l'entrée, pourquoi il bloque, ce que ça change (ou pas), et les prix à surveiller.
   L'application décrit et compare avec le passé. Elle ne dit jamais de couper : le plan a deux sorties, le stop et l'objectif. */
"use strict";

/* Mesuré le 26/12/2026 : 2 ans de M15 (BTC, ETH, or PAXG), 2 346 trades lus avec mes règles, toutes heures, avant frais.
   [nombre, % au stop, % à BE, % à 1,5R] une fois le signe apparu. Pour chaque signe, rester ou sortir à ce moment donnait
   le même résultat moyen, ou un peu mieux en restant : aucun ne justifie de couper. */
const SV_T = { all: [2346, 48, 16, 35], two: [1398, 49, 16, 35], block: [934, 47, 18, 35], press: [690, 43, 19, 39], worse: [396, 57, 15, 28], lost: [1095, 73, 8, 18], deep: [1150, 78, 6, 15], run: [1049, 18, 25, 57] };

/* les essais du prix dans mon sens : il avance d'au moins une demi-bougie habituelle, puis rend au moins autant en clôture.
   back = jusqu'où il est revenu contre moi avant l'essai suivant */
function svPush(B, d, a, en) {
  const out = [], min = 0.5 * a; let piv = d * en, ext = -Infinity, te = 0;
  for (const b of B) {
    const hi = d === 1 ? b.h : -b.l, lo = d === 1 ? b.l : -b.h, c = d * b.c, last = out[out.length - 1];
    if (hi > ext) { ext = hi; te = b.t; }
    if (last) last.back = d * Math.min(d * last.back, lo);
    if (ext - piv >= min && ext - c >= min) { out.push({ p: d * ext, t: te, back: d * c }); piv = c; ext = -Infinity; }
    else if (lo < piv) { piv = lo; if (last || ext - piv < min) ext = c; }
  }
  return out;
}
/* la position à expliquer : mon vrai trade s'il est noté, sinon celle que l'application a lue et qui n'est pas finie */
function svPos(r) {
  const l = tcGet(), x = r.x, now = r.past, cz = now && now.z ? { t: now.t, z: now.z } : x.n === 4 ? { t: x.at[3].t + TF_MS[x.tf], z: x.at[2].z } : null;
  if (!r.live || mkOf(r.m).ref) return null;
  if (l && l.marche === r.m) {
    const e = TC.ev, m = e ? e.m : {}, off = e && e.off ? e.off.v : 0, d = tcDir(l);
    if (l.out || m.sl || (e && e.off.far)) return null;
    return { live: l, own: l, d, en: l.en - off, sl: l.sl - off, stop: tcStop(l) - off, be: tcBe(l), r: Math.abs(l.en - l.sl), t: l.t0, off, hit: m.r15 ? "tp2" : m.r1 ? "tp1" : "open", cz: cz && r.dir === d && Math.abs(cz.t - l.t0) < 3 * 3600000 ? cz.z : null };
  }
  const z = prOpen(r.m)[0]; // une position que j'ai prise : ses vrais prix, jusqu'à ma sortie
  if (z) {
    const e = PR.ev[z.id], off = (e && e.off) || 0, be = !!(e && e.r1), en = z.en - off;
    return { mine: z.id, own: z, d: z.d, en, sl: z.sl - off, stop: be ? en : z.sl - off, be, r: prR(z), t: z.t0, off, hit: be ? "tp1" : "open", cz: cz && r.dir === z.d && Math.abs(cz.t - z.t) < 60000 ? cz.z : null };
  }
  let P = posOf(r);
  if (!P && now && now.en != null && r.dir) P = { d: r.dir, en: now.en, sl: now.sl, r: (now.en - now.sl) * r.dir, t: now.t, st: now.res };
  if (!P || !(P.r > 0) || !["open", "tp1"].includes(P.st)) return null;
  return { d: P.d, en: P.en, sl: P.sl, stop: P.st === "tp1" ? P.en : P.sl, be: P.st === "tp1", r: P.r, t: P.t, off: 0, hit: P.st, cz: cz ? cz.z : null };
}
/* le niveau qui se trouve là où le prix est repoussé, avec les bougies connues avant le premier essai */
function svLevel(r, P, lo, hi, t0, a) {
  const d = P.d, out = [], pad = 0.35 * a, f = anF(r), near = (p) => p >= lo - pad && p <= hi + pad;
  const side = d === -1 ? "haussière" : "baissière", who = d === -1 ? "des acheteurs" : "des vendeurs";
  const add = (w, n, why) => out.push({ w, n, why });
  for (const [tf, w] of [["H4", 9], ["H1", 7], ["M30", 4], ["M15", 3]]) {
    const B = (tf === "M30" ? m30From(r.data.M15) : r.data[tf]).filter((b) => b.t + TF_MS[tf] <= t0);
    const g = fvgList(B).filter((z) => z.valid && z.dir === -d && z.bot <= hi + pad && z.top >= lo - pad).pop();
    if (g) add(w, `une FVG ${side} ${tf} (${f(g.bot)} – ${f(g.top)})`, `Elle va contre ta position : ${who} peuvent y attendre le prix.`);
    if (tf === "M30") continue;
    for (let i = B.length - 2; i > Math.max(0, B.length - 120); i--) {
      const v = (b) => (d === 1 ? b.h : -b.l), p = v(B[i]);
      if (p > v(B[i - 1]) && p >= v(B[i + 1]) && near(d * p)) { add(w - 1, `un ancien ${d === -1 ? "creux" : "sommet"} ${tf} à ${f(d * p)}`, `Le prix s'y est déjà retourné ${anHr(B[i].t)}. Il y a de la liquidité à cet endroit.`); break; }
    }
  }
  if (r.leg && near(r.leg.eq)) add(6, `le 50 % de ton Fibonacci (${f(r.leg.eq)})`, "C'est le milieu du mouvement : le prix y hésite souvent.");
  const s = mkOf(r.m).pip ? 0.005 : 10 ** Math.floor(Math.log10(r.px)) / 20, q = Math.round((lo + hi) / 2 / s) * s;
  if (near(q)) add(2, `le chiffre rond ${f(q)}`, "Beaucoup d'ordres sont placés sur les chiffres ronds.");
  return out.sort((x, y) => y.w - x.w).slice(0, 2);
}
/* toute la lecture, sans texte */
function svRead(r, P) {
  const d = P.d, M = r.data.M15, B = M.filter((b) => b.t >= P.t - 60000), pre = M.filter((b) => b.t < P.t - 60000), at = atrArr(pre.length > 20 ? pre : M), a = at[at.length - 1];
  const L = svPush(B, d, a, P.en), top = L.length ? Math.max(...L.map((x) => x.p * d)) : null, N = L.filter((x) => top - x.p * d <= a), n = N.length;
  const c = B.length ? B[B.length - 1].c : null, now = ((r.px - P.en) * d) / P.r, bk = N.map((x) => x.back * d), best = Math.max(0, now, ...B.map((b) => ((d === 1 ? b.h : b.l) - P.en) * d / P.r));
  // une prise de liquidité : l'essai dépasse le dernier creux (ou sommet) M15 encore intact, puis revient
  const v = (b) => (d === 1 ? b.h : -b.l), k0 = M.length - B.length;
  const took = (x) => {
    const q = L.indexOf(x), e = q ? M.findIndex((b) => b.t === L[q - 1].t) : k0 - 1;
    for (let i = e, m = -Infinity; i > Math.max(0, e - 60); i--) { if ((q || i < e) && v(M[i]) > m && v(M[i]) >= v(M[i - 1])) return v(M[i]) < x.p * d; m = Math.max(m, v(M[i])); }
    return false;
  };
  const sw = N.filter(took).length;
  const lo = n ? Math.min(...N.map((x) => x.p)) : null, hi = n ? Math.max(...N.map((x) => x.p)) : null;
  const trend = n < 3 ? 0 : bk[n - 1] > bk[n - 2] && bk[n - 2] > bk[n - 3] ? 1 : bk[n - 1] < bk[n - 2] && bk[n - 2] < bk[n - 3] ? -1 : 0;
  const far = P.cz ? (d === 1 ? P.cz.bot : P.cz.top) : null, lost = far != null && c != null && (c - far) * d < 0;
  const ev = typeof pmEv === "function" ? pmEv(r.m, 1) : null;
  return { a, B, L, N, n, lo, hi, now, best, sw, trend, far, lost, c, ev, hrs: (Date.now() - P.t) / 3600000, why: n >= 2 ? svLevel(r, P, lo, hi, N[0].t, a) : [] };
}
/* le cas où je suis, avec la statistique qui lui correspond */
function svCase(P, S) {
  const cr = S.c == null ? S.now : ((S.c - P.en) * P.d) / P.r;
  if (P.hit === "tp2") return "tp2";
  if (P.hit === "tp1") return "tp1";
  if (S.lost) return "lost";
  if (cr >= 0.5) return "run";
  if (S.n >= 3) return S.trend === -1 ? "worse" : S.trend === 1 ? "press" : "block";
  if (cr <= -0.5) return "deep";
  if (S.n === 2) return "two";
  return S.B.length < 2 ? "new" : S.now < 0 ? "against" : "calm";
}
const SV_N = ["", "une fois", "deux fois", "trois fois", "quatre fois", "cinq fois", "six fois"];
const svN = (n) => SV_N[n] || `${n} fois`;
const svDur = (h) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 24 ? `${Math.floor(h)} h ${String(Math.floor((h % 1) * 60)).padStart(2, "0")}` : `${Math.floor(h / 24)} j ${Math.floor(h % 24)} h`);
function svText(r, P, S) {
  const f = anF(r), d = P.d, sell = d === -1, go = sell ? "descendre" : "monter", back = sell ? "remonte" : "redescend", up = sell ? "au-dessus de" : "sous", dn = sell ? "sous" : "au-dessus de", hl = sell ? "haut" : "bas";
  const k = svCase(P, S), band = S.n ? (S.hi - S.lo < 0.12 * S.a ? `vers ${f(sell ? S.lo : S.hi)}` : `entre ${f(S.lo)} et ${f(S.hi)}`) : "", st = f(P.stop);
  const H = {
    tp2: ["go", `Ton objectif ${rT(PLAN.tp)} est touché`, `Ton plan : prendre le gain${maxOn() ? `, ou viser ${rT(PLAN.max)} au maximum` : ""}.`],
    tp1: ["go", "1R est fait, le plus dur est passé", P.be ? `Ton stop est à l'entrée. Tu laisses le prix aller vers ${rT(PLAN.tp)}.` : `Ton plan demande maintenant le stop à BE, à ${f(P.en)}.`],
    lost: ["live", "Attention, ta confirmation ne tient plus", `Une bougie M15 a clôturé ${up} la zone qui t'avait donné ton entrée.`],
    run: ["go", "Le prix avance dans ton sens", "Rien à toucher avant 1R."],
    worse: ["live", `Attention, il ${back} de plus en plus ${hl}`, `Le prix bloque ${band}, et chaque rejet va plus loin contre toi.`],
    press: ["wait", "Ça bloque, mais il insiste", `Le prix est repoussé ${band}, mais il ${back} de moins en moins ${hl}.`],
    block: ["wait", "Ça bloque, mais rien n'est cassé", `Le prix est repoussé ${band}. Ton stop n'est pas menacé pour autant.`],
    two: ["wait", "Deux rejets, c'est courant", `Le prix a été repoussé ${band}. Ce n'est pas encore un blocage.`],
    deep: ["live", "Le prix va vers ton stop", `Ton stop à ${st} est là pour ça. Ne l'éloigne pas.`],
    against: ["wait", "Il part un peu contre toi", "C'est fréquent juste après l'entrée. Ton stop n'est pas touché."],
    calm: ["wait", "Trop tôt pour conclure", "Le prix n'a pas encore montré grand-chose."],
    new: ["wait", "Ton trade vient de commencer", "J'attends les premières bougies M15 clôturées."],
  }[k];
  // 1 · ce qui se passe
  let a = `Depuis l'entrée${S.hrs >= 0.3 ? `, il y a ${svDur(S.hrs)}` : ""}, le meilleur moment était <b>${tcRtxt(S.best)}</b>. `;
  if (S.n >= 2) a += `Le prix a essayé <b>${svN(S.n)}</b> de ${go}, et il a été repoussé ${band}.${S.sw ? ` ${S.sw === 1 ? "Un de ces essais a pris" : `${S.sw} de ces essais ont pris`} la liquidité ${dn} un ancien ${sell ? "creux" : "sommet"} M15 avant de revenir. C'est la mèche que tu vois.` : ""}`;
  else if (S.n === 1) a += `Il a été repoussé une fois, ${band}.`;
  else a += "Il n'y a pas encore eu de vrai rejet.";
  // 2 · pourquoi
  const w = S.n < 2 ? "Il faut au moins deux rejets au même endroit pour parler d'un niveau qui bloque."
    : S.why.length ? `À cet endroit, je trouve <b>${esc(S.why[0].n)}</b>. ${esc(S.why[0].why)}${S.why[1] ? ` Il y a aussi ${esc(S.why[1].n)}.` : ""}`
      : `Je ne trouve aucun niveau connu à cet endroit. Il y a simplement assez ${sell ? "d'acheteurs" : "de vendeurs"} pour arrêter le prix, et je ne sais pas pourquoi.`;
  // 3 · ce que ça change
  const T = SV_T[k] || SV_T.all, A = SV_T.all;
  const say = k === "tp1" || k === "tp2" ? "" : { lost: "Ce signe est sérieux : le stop est touché bien plus souvent que d'habitude. Mais le prix est déjà loin de ton entrée, et sortir à ce moment n'a pas donné un meilleur résultat moyen que laisser le stop décider.", deep: "Le stop est touché bien plus souvent que d'habitude. Pourtant, sortir à ce moment n'a pas donné un meilleur résultat moyen que laisser le stop décider.", worse: "C'est moins bon que d'habitude. Sortir à ce moment n'a pas donné un meilleur résultat moyen que rester.", press: "C'est un peu mieux que d'habitude, sans être une garantie.", run: "C'est nettement mieux que d'habitude, sans être une garantie.", block: "C'est comme d'habitude. 4 trades sur 10 se font repousser trois fois ou plus avant 1R, et ça ne dit pas s'ils vont perdre.", two: "C'est comme d'habitude : 6 trades sur 10 se font repousser au moins deux fois avant 1R." }[k] || "C'est ce qui arrive d'habitude avec tes règles.";
  // 4 · les prix à surveiller
  const wt = [], obs = posLiqs(r, d, P.en, P.t).find((o) => (o.p - (S.n ? (sell ? S.lo : S.hi) : r.px)) * d > 0), one = P.en + d * PLAN.tp1 * P.r, tp = P.en + d * PLAN.tp * P.r, edge = sell ? S.lo : S.hi;
  const good = P.hit === "tp2" ? [] : P.hit === "tp1" ? [[tp, "ok", `Objectif ${rT(PLAN.tp)} à ${f(tp)}`, "Tu prends ton gain."]]
    : S.n >= 2 && (one - edge) * d > 0 ? [[edge, "ok", `Clôture M15 ${dn} ${f(edge)}`, `Le blocage cède. Le prix peut aller vers 1R, à ${f(one)}.`]] : [[one, "ok", `1R à ${f(one)}`, beOn() ? "Tu passes ton stop à BE." : "Tu prends ton gain."]];
  if (obs && P.hit !== "tp2" && (tp - obs.p) * d > 0) good.push([obs.p, "warn", `${obs.n} à ${f(obs.p)}`, `Liquidité ${(one - obs.p) * d > 0 ? "avant 1R" : "entre 1R et ton objectif"} : le prix peut s'y retourner.`]);
  good.sort((x, y) => (x[0] - y[0]) * d).forEach((x) => wt.push(x.slice(1)));
  const bad = S.far != null && !S.lost && (S.far - P.stop) * d > 0 ? S.far : null;
  if (P.hit === "open" && bad != null) wt.push(["warn", `Clôture M15 ${up} ${f(bad)}`, "Ta confirmation ne tiendrait plus."]);
  wt.push(["bad", `Ton stop à ${st}`, P.be ? "Tu sors à BE, sans perte." : "Ton idée est fausse : tu sors, sans discuter."]);
  return { k, h: H, a, w, T, A, say, wt };
}
const svBar = (T, t) => `<div class="sv-m"><small>${t}</small><div class="sv-mb" role="img" aria-label="${T[1]} % au stop, ${T[2]} % à BE, ${T[3]} % à l'objectif"><i class="l" style="flex:${T[1]}">${T[1]} %</i><i class="b" style="flex:${T[2]}">${T[2]} %</i><i class="g" style="flex:${T[3]}">${T[3]} %</i></div></div>`;
const svPx = (r, P) => { const n = ((r.px - P.en) * P.d) / P.r; return `<div class="sv-r ${n > 0.05 ? "pos" : n < -0.05 ? "neg" : ""}"><b>${tcRtxt(n)}</b><small>${fmtNum(r.px, r.dec)}</small></div>`; };
function svHtml(r) {
  const P = svPos(r); if (!P) return "";
  const S = svRead(r, P), t = svText(r, P, S), f = anF(r), ev = S.ev && minutesUntil(S.ev) > 0 ? S.ev : null;
  const film = S.L.map((x, i) => `<li><time>${anHr(x.t)}</time><div><b>Essai ${i + 1} · ${f(x.p)}</b><small>Puis il ${P.d === -1 ? "remonte" : "redescend"} jusqu'à ${f(x.back)}.</small></div></li>`).join("");
  return `<section class="card sv n-${t.h[0]}" data-k="${svKey(P, S, t.k)}"><div class="sv-h"><div><small>${P.live || P.mine ? "Mon trade" : "Position lue par l'application"} · ${P.d === 1 ? "achat" : "vente"} à ${f(P.en)}</small><strong>${t.h[1]}</strong><p>${t.h[2]}</p></div>${svPx(r, P)}</div>
    ${ev ? `<p class="je-w">Annonce dans ${fmtDur(minutesUntil(ev))} : ${esc(ev.title)}. Le prix peut bouger d'un coup, dans les deux sens, quel que soit le graphique.</p>` : ""}
    ${r.bias ? `<p class="bj-l ${P.d === r.bias ? "ok" : "ko"}">${P.d === r.bias ? `Dans le sens du Daily, qui est ${anBT(r.bias)}.` : `<b>Contre le Daily, qui est ${anBT(r.bias)}.</b> Ta règle demande des ${anGo(r.bias)}. Garde ton stop où il est, et ne vise pas plus loin que ton objectif.`}</p>` : ""}
    <div class="pm-g">
      <div class="pm-s"><h3><i>1</i>Ce qui se passe</h3><p>${t.a}</p></div>
      <div class="pm-s"><h3><i>2</i>${S.n < 2 ? "Est-ce que ça bloque ?" : "Pourquoi ça bloque"}</h3><p>${t.w}</p></div>
      <div class="pm-s"><h3><i>3</i>Est-ce que je dois m'inquiéter ?</h3>${!rgTest() ? `<p>Mon test sur 2 ans avait un objectif à 1,5R et les règles de la 3.0. Les tiennes sont différentes : je n'ai pas de chiffres à te montrer. <b>Ton plan ne change pas : ton stop ou ton objectif.</b></p>` : t.say ? `${t.T !== t.A ? svBar(t.T, `${fmtNum(t.T[0], 0)} trades passés dans ce cas`) : ""}${svBar(t.A, `D'habitude (${fmtNum(t.A[0], 0)} trades)`)}<div class="sv-lg"><span class="l">Stop</span><span class="b">BE</span><span class="g">Objectif 1,5R</span></div><p>${t.say} <b>Ton plan ne change pas : ton stop ou ton objectif.</b></p>` : `<p>${t.k === "tp1" ? `Dans le passé, après 1R, ${Math.round((t.A[3] / (t.A[2] + t.A[3])) * 100)} % des trades sont allés jusqu'à 1,5R. Les autres sont sortis à BE.` : "Ton plan est rempli. Il ne reste qu'à sortir proprement."}</p>`}</div>
      <div class="pm-s me"><h3><i>4</i>Ce que je surveille</h3><ul class="pm-a">${t.wt.map(([k, a, b]) => `<li class="k-${k}"><b>${a}</b><span>${b}</span></li>`).join("")}</ul></div>
    </div>
    ${film ? anDet("svf", "Le film du trade, essai par essai", `<ol class="hi">${film}</ol>`).replace('class="card"', 'class="sv-d"') : ""}
    ${anDet("svw", "D'où viennent ces chiffres ?", `<p class="note">J'ai relu 2 ans de bougies M15 (BTC, ETH, or) avec tes règles, avant frais et spread. ${mkOf(r.m).id === "BTC" || r.m === "XAUUSD" ? "" : `${esc(r.m)} n'était pas dans ce test : prends ces chiffres comme un ordre de grandeur. `}J'ai comparé rester et sortir au moment de chaque signe. Aucun signe ne montre que couper rapporte plus. Le passé ne garantit rien pour ce trade, et je ne vois ni ton courtier ni les nouvelles imprévues.</p>`).replace('class="card"', 'class="sv-d"')}
    ${P.live ? `<div class="actions"><button type="button" class="btn" data-tc="open">Ouvrir mon trade</button></div>` : ""}</section>`;
}
const svKey = (P, S, k) => [k, S.L.length, P.stop, P.live ? P.live.id : P.mine || ""].join("|");
const svLive = (r) => { const l = tcGet(); return !!(l && !l.out && l.marche === r.m); };
/* toutes les 10 s : seul le résultat en R bouge ; la carte est refaite si la situation a changé */
function svTick(r) {
  const P = svPos(r), e = document.querySelector(".sv");
  if (!P) { if (e) anPaint(); return; }
  const S = svRead(r, P);
  if (!e || e.dataset.k !== svKey(P, S, svCase(P, S))) { anPaint(); return; }
  e.querySelector(".sv-r").outerHTML = svPx(r, P);
}
/* sur le graphique M15 et M30 : la bande où ça bloque, et un point par essai */
function svShapes(r, tf, B, S0) {
  const P = tf === "M15" || tf === "M30" ? svPos(r) : null; if (!P) return;
  const S = svRead(r, P); if (S.n < 2) return;
  const i = (t) => anIdx(B, t);
  S0.boxes.push({ i: i(S.N[0].t), top: S.hi, bot: S.lo, c: "#60a5fa", n: "" });
  S.N.forEach((x, k) => S0.dots.push({ i: i(x.t), p: x.p, n: k === S.n - 1 ? "Ça bloque ici" : "", c: "#60a5fa" }));
  S0.prices.push(S.lo, S.hi);
}
