/* Nouvelles du marché : titre, source, heure et lien seulement. Lancé chaque heure par GitHub (publier.yml).
   node outils/infos.mjs <fichier de sortie> ; code 1 si aucune source ne répond (on garde alors les nouvelles déjà en ligne). */
import { writeFileSync } from "node:fs";

const INV = (n) => `https://fr.investing.com/rss/news_${n}.rss`;
const FEEDS = [["Investing.com", INV(1)], ["Investing.com", INV(11)], ["Investing.com", INV(95)], ["Investing.com", INV(14)], ["Investing.com", INV(25)], ["Investing.com", INV(301)], ["Cointelegraph", "https://fr.cointelegraph.com/rss"]];
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const txt = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&#(x?)([0-9a-f]+);/gi, (m, x, n) => String.fromCodePoint(parseInt(n, x ? 16 : 10))).replace(/&(\w+);/g, (m, k) => ENT[k] ?? m).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const tag = (x, k) => { const m = x.match(new RegExp(`<${k}>([\\s\\S]*?)</${k}>`)); return m ? txt(m[1]) : ""; };
const when = (s) => Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s) ? s.replace(" ", "T") + "Z" : s); // Investing écrit l'heure UTC sans le dire

async function read([src, url]) {
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${url} : HTTP ${r.status}`);
  return ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).map((x) => ({ t: tag(x, "title").slice(0, 200), u: tag(x, "link").split("?")[0], s: src, at: when(tag(x, "pubDate")) }));
}
const now = Date.now(), res = await Promise.allSettled(FEEDS.map(read)), seen = new Set();
res.forEach((r) => r.status === "rejected" && console.log("Source en panne :", r.reason.message));
const items = res.flatMap((r) => r.value || [])
  .filter((x) => x.t && /^https:\/\//.test(x.u) && x.at > now - 72 * 36e5 && x.at < now + 36e5)
  .sort((a, b) => b.at - a.at)
  .filter((x) => { const k = x.t.toLowerCase(); if (seen.has(k) || seen.has(x.u)) return false; seen.add(k); seen.add(x.u); return true; })
  .slice(0, 90);
console.log(items.length, "nouvelles");
if (!items.length) process.exit(1);
writeFileSync(process.argv[2], JSON.stringify({ ok: true, fetched: now, items }));
