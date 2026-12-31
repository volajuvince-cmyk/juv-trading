/* Ce qui s'est passé depuis 24 h : l'Analyse est rejouée à chaque clôture M15, avec seulement les bougies connues à ce moment.
   Une séquence ou une zone qui disparaît a donc toujours une explication, même si l'application était fermée. */
"use strict";

const HI = { res: {}, busy: {} };
/* pourquoi une zone n'est plus suivie (k = sa clé) */
function hiWhy(k, r) {
  if (!k) return "";
  const [tf, tEnd] = k.split("|"), B = r.data[tf]; if (!B) return "";
  const ob = k.endsWith("|OB"), dir = +k.split("|")[2], z = (ob ? obList(B) : fvgList(B)).find((f) => B[f.iEnd].t + TF_MS[tf] === +tEnd && f.dir === dir);
  if (!z) return "";
  if (!z.valid) return ob ? `Une bougie ${tf} a clôturé au-delà de l'OB : il est cassé, le scénario est invalidé.` : `Une bougie ${tf} a clôturé au-delà de la FVG : c'est maintenant une IFVG, le scénario est invalidé.`;
  if (!RULE.poi.includes(ob ? "OB" : "FVG")) return `Je ne trade pas les ${ob ? "OB" : "FVG"} aujourd'hui.`;
  if (r.bias && dir !== r.bias) return `Le Daily est ${r.bias === 1 ? "haussier" : "baissier"} : je ne suis plus les zones ${dir === 1 ? "d'achat" : "de vente"}.`;
  if (![...r.a.all, ...r.b.all].some((q) => zKey(q) === k)) return RULE.fib ? "Le Fibonacci a bougé avec un nouveau swing : ma zone n'est plus du bon côté." : "Un nouveau swing a changé mes zones.";
  return r.zone && r.zone.tf === "H4" && tf === "H1" ? "Une zone H4 valable passe avant le H1." : "L'ancienne zone reste valable, mais celle-ci est plus proche ou plus avancée.";
}
async function hiRun(m) {
  const r = AN.res[m]; if (!r || HI.busy[m] || (HI.res[m] && HI.res[m].r === r)) return;
  HI.busy[m] = true;
  const out = [], M = r.data.M15, pick = zPick(m), f = anF(r); let was = null;
  try {
    for (let i = Math.max(120, M.length - 97); i < M.length; i++) {
      const t = M[i].t + TF_MS.M15, cut = (B, tf) => { let n = B.length; while (n && barEnd(B[n - 1], tf) > t) n--; return B.slice(0, n); };
      const q = analyse({ D: r.data.D ? cut(r.data.D, "D") : null, H4: cut(r.data.H4, "H4"), H1: cut(r.data.H1, "H1"), M15: M.slice(0, i + 1), px: M[i].c, live: true }, m, t + 5000, pick);
      const say = (k, s, d = "") => out.push({ t, k, s, d }), z = q.zone, k = zKey(z), n = anStage(q);
      if (was) {
        if (k !== was.k) say(z ? "" : "bad", z ? `Je suis ${z.dir === 1 ? "les achats" : "les ventes"} ${z.tf} ${f(z.bot)} – ${f(z.top)}` : "Plus de zone valable : je passe", hiWhy(was.k, q));
        const same = k === was.k, up = same ? n > was.n : n > 2, next = same && was.n === 6 && n < 6;
        if (n === 6 && !q.held && (up || q.x.at[3].t !== was.brk)) say("ok", `6/6 · clôture ${q.x.tf} au-delà (${q.x.conf})`, "Ma confirmation. Deux bougies plus tard, il est trop tard pour entrer.");
        else if (n < 6 && (up || (next && n > 3))) say("", `${n}/6 · ${anSteps()[n - 1]}`, n > 3 ? pdzSay(q).trim() : "");
        else if (same && n < was.n && was.n < 6) say("", `Retour à ${n}/6`, q.x.restart ? "La cassure précédente a échoué : nouvelle séquence." : "La FVG contraire ou le contact lu avant ne compte plus.");
        if (q.held && !was.held && same) say("", "Trop tard pour entrer", `La cassure date de ${anHm(q.past.t)}. Je garde la séquence à l'écran et j'attends la suivante.`);
        if (q.past && q.past.res && q.past.res !== "open" && same && (was.past !== q.past.t || was.res !== q.past.res)) say(q.past.res === "sl" ? "bad" : "ok", { tp1: "TP1 (1R) touché", tp2: `Objectif ${rT(PLAN.tp)} touché`, be: "Retour à l'entrée : BE", sl: "Stop touché" }[q.past.res], `Pour la cassure de ${anHm(q.past.t)}.`);
      }
      was = { k, n, held: q.held, brk: q.x.n === 4 ? q.x.at[3].t : was && was.brk, past: q.past && q.past.t, res: q.past && q.past.res };
      if (i % 8 === 0) await new Promise((ok) => setTimeout(ok, 0)); // la page reste fluide
    }
    HI.res[m] = { r, out: out.reverse() };
  } catch (e) { HI.res[m] = { r, out: [], err: true }; }
  HI.busy[m] = false;
  const box = document.getElementById("anHist"); if (box && A.market === m) box.innerHTML = hiHtml(m);
  if (AN.res[m] !== r && A.market === m && AN.open.hist) hiRun(m); // une bougie a clôturé pendant le calcul
}
function hiHtml(m) {
  const h = HI.res[m];
  if (!h) return `<p class="note">Je relis les 24 dernières heures…</p>`;
  if (h.err) return `<p class="note k-bad">Relecture impossible pour ce marché.</p>`;
  return h.out.length ? `<p class="note">Chaque ligne est ce que l'application voyait à cette heure-là, avec ses règles d'aujourd'hui. Heure de Toronto.</p><ol class="hi">${h.out.map((e) => `<li class="${e.k}"><time>${anHr(e.t)}</time><div><b>${esc(e.s)}</b>${e.d ? `<small>${esc(e.d)}</small>` : ""}</div></li>`).join("")}</ol>` : `<p class="note">Rien n'a changé depuis 24 heures.</p>`;
}
