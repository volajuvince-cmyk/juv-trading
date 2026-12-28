/* Une page restée ouverte garde les anciennes règles : elle peut dire « achats » quand la nouvelle version dit « ventes ».
   Je compare le contenu des fichiers avec celui du site ; s'il a changé, je préviens. Rien ne se recharge tout seul : une saisie en cours serait perdue. */
const MJ = { base: null, at: 0, busy: false, wait: 10 * 60000 };
async function mjSign() {
  const files = [...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map((e) => new URL(e.src || e.href)).filter((u) => u.origin === location.origin && !/lightweight/.test(u.pathname));
  const txt = await Promise.all(files.map(async (u) => { const r = await fetch(u.href, { cache: "no-cache" }); if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }));
  let h = 5381; for (const t of txt) { for (let i = 0; i < t.length; i++) h = (h * 33 + t.charCodeAt(i)) | 0; h = (h * 33 + t.length) | 0; }
  return h;
}
function mjShow() {
  if (document.getElementById("majBar")) return;
  const d = document.createElement("div"); d.id = "majBar"; d.className = "maj-bar noprint"; d.setAttribute("role", "status");
  d.innerHTML = `<div><b>Une nouvelle version est prête</b><small>Cette page utilise encore les anciennes règles. Son sens (achats ou ventes) peut être dépassé.</small></div><button type="button" class="btn red">Mettre à jour</button>`;
  d.querySelector("button").addEventListener("click", () => location.reload());
  document.body.appendChild(d);
}
async function mjCheck() {
  if (MJ.busy || document.hidden || Date.now() - MJ.at < MJ.wait) return;
  MJ.busy = true;
  try { const s = await mjSign(); MJ.at = Date.now(); if (MJ.base == null) MJ.base = s; else if (s !== MJ.base) mjShow(); } catch { /* sans réseau : on réessaie plus tard */ }
  MJ.busy = false;
}
document.addEventListener("juv:ready", () => {
  if (!/^https?:/.test(location.protocol)) return;
  setTimeout(mjCheck, 4000); setInterval(mjCheck, 60000);
  document.addEventListener("visibilitychange", mjCheck); window.addEventListener("focus", mjCheck);
});
