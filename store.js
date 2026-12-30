/* Stockage : données en localStorage, captures d'écran en IndexedDB. Rien n'est envoyé ailleurs, sauf vers TON dépôt
   GitHub privé si tu actives la synchronisation (sync.js). */
"use strict";

/* Avec le serveur local (Lancer Juv Trading.bat) : les données vivent dans le dossier du projet (donnees/),
   le navigateur n'en garde qu'une copie. Sans serveur (index.html ouvert directement) : tout reste dans le navigateur. */
/* SERVED = la page vient du serveur de l'ordinateur ; sinon (GitHub Pages) tout vit dans le navigateur. Vérifié au démarrage. */
let SERVED = /^https?:/.test(location.protocol) && !/\.github\.io$/.test(location.hostname);
const SYNC = { timers: {}, n: {}, ok: null, pending: 0 };
function pushKey(k) {
  clearTimeout(SYNC.timers[k]); SYNC.n[k] = (SYNC.n[k] || 0) + 1;
  const tm = (SYNC.timers[k] = setTimeout(async () => {
    try {
      const r = await fetch("/api/store/" + encodeURIComponent(k), { method: "PUT", headers: { "Content-Type": "application/json" }, body: localStorage.getItem(NS + k) || "null" });
      SYNC.ok = r.ok;
    } catch (e) { SYNC.ok = false; }
    if (SYNC.ok && SYNC.timers[k] === tm) delete SYNC.timers[k]; // tant qu'il est là, le dossier n'a pas ma dernière version
  }, 600));
}
const DB = {
  get(k, def) { try { const v = JSON.parse(localStorage.getItem(NS + k)); return v == null ? def : v; } catch (e) { return def; } },
  set(k, v) {
    try { localStorage.setItem(NS + k, JSON.stringify(v)); }
    catch (e) { if (!SERVED) { toast("Sauvegarde impossible : stockage du navigateur plein ou bloqué."); return false; } }
    if (SERVED) pushKey(k);
    if (typeof syncTouch === "function") syncTouch(k);
    return true;
  },
  /* au démarrage : le dossier du projet fait foi ; ce qui n'existe que dans ce navigateur y est envoyé (migration) */
  async boot() {
    if (!SERVED) return;
    try {
      const r = await fetch("/api/store", { cache: "no-store" });
      if (r.status === 404) { SERVED = false; return; } // hébergement en ligne : pas de serveur local
      if (!r.ok) throw new Error();
      const srv = await r.json();
      SYNC.ok = true;
      // modifié depuis un autre navigateur (téléphone en Wi-Fi) : la synchronisation doit le savoir
      Object.entries(srv).forEach(([k, v]) => { const l = DB.get(k, null); if (l != null && JSON.stringify(l) !== JSON.stringify(v) && typeof syncTouch === "function") syncTouch(k); });
      Object.entries(srv).forEach(([k, v]) => { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { /* copie locale impossible */ } });
      for (let i = 0; i < localStorage.length; i++) {
        const full = localStorage.key(i);
        if (full && full.startsWith("juv.") && !(full.slice(4) in srv)) pushKey(full.slice(4));
      }
    } catch (e) { SYNC.ok = false; }
  },
  /* un autre navigateur du même ordinateur a écrit dans le dossier : on reprend ses changements. Renvoie les clés changées. */
  async pull(keys) {
    if (!SERVED) return [];
    const n = { ...SYNC.n }, out = [];
    try {
      const r = await fetch("/api/store", { cache: "no-store" }); if (!r.ok) return [];
      const srv = await r.json();
      for (const k of keys) {
        if (!(k in srv) || SYNC.timers[k] || SYNC.n[k] !== n[k]) continue; // modifié ici entre-temps : ma version part d'abord
        const v = JSON.stringify(srv[k]); if (srv[k] == null || v === localStorage.getItem(NS + k)) continue;
        localStorage.setItem(NS + k, v); out.push(k);
      }
    } catch (e) { /* serveur fermé ou stockage plein : on garde ce qu'on a */ }
    return out;
  },
};

/* ── captures (IndexedDB) ── */
const IMG = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open("juvTrading" + NSDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("images");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction("images", mode), s = t.objectStore("images");
      const r = fn(s);
      t.oncomplete = () => res(r && r.result);
      t.onerror = () => rej(t.error);
    });
  };
  const local = {
    put: (id, data) => tx("readwrite", (s) => s.put(data, id)),
    get: (id) => tx("readonly", (s) => s.get(id)),
    del: (id) => tx("readwrite", (s) => s.delete(id)),
  };
  return {
    // avec le serveur, la capture est aussi enregistrée en .jpg dans donnees/captures/ (visible depuis le téléphone)
    put: async (id, data) => {
      await local.put(id, data).catch(() => {});
      if (SERVED) { const r = await fetch("/api/img/" + id, { method: "PUT", body: data }); if (!r.ok) throw new Error("capture non enregistrée"); }
      if (typeof syncImgPut === "function") syncImgPut(id, data);
    },
    get: async (id) => {
      const v = await local.get(id).catch(() => null);
      if (v) return v;
      if (SERVED) { try { const r = await fetch("/api/img/" + id); if (r.ok) { const t = await r.text(); local.put(id, t).catch(() => {}); return t; } } catch (e) { /* on essaie le dépôt privé */ } }
      const g = typeof syncImgGet === "function" ? await syncImgGet(id) : null;
      if (g) { local.put(id, g).catch(() => {}); if (SERVED) fetch("/api/img/" + id, { method: "PUT", body: g }).catch(() => {}); } // capture d'un autre appareil : rangée aussi dans le dossier
      return g;
    },
    del: async (id) => { await local.del(id).catch(() => {}); if (mbIs()) mbDel("donnees", MB.s.uid, "images", id).catch(() => {}); if (SERVED) await fetch("/api/img/" + id, { method: "DELETE" }).catch(() => {}); },
    all: async () => {
      if (SERVED) { try { const r = await fetch("/api/img-all"); if (r.ok) return await r.json(); } catch (e) { /* on retombe sur le navigateur */ } }
      const db = await open();
      return new Promise((res, rej) => {
        const out = {}, t = db.transaction("images"), s = t.objectStore("images");
        const c = s.openCursor();
        c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } };
        t.oncomplete = () => res(out);
        t.onerror = () => rej(t.error);
      });
    },
  };
})();

/* image → JPEG compressé (max 1600 px) pour garder la base légère */
function fileToImage(file, max = 1600, q = 0.82) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height));
        const cv = document.createElement("canvas");
        cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
        cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
        res(cv.toDataURL("image/jpeg", q));
      };
      im.onerror = () => rej(new Error("image illisible"));
      im.src = fr.result;
    };
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(file);
  });
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtR = (r) => (r > 0 ? "+" : "") + (Math.round(r * 100) / 100).toString().replace(".", ",") + "R";
const fmtUSD = (v) => (v < 0 ? "−" : "") + "$" + Math.abs(v).toFixed(2).replace(".", ",");
const fmtNum = (v, d = 2) => (v == null || isNaN(v) ? "—" : Number(v).toLocaleString("fr-CA", { maximumFractionDigits: d, minimumFractionDigits: 0 }));

/* date locale de Toronto au format AAAA-MM-JJ */
function isoToday(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
function dateFr(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("fr-CA", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
}
function weekdayOf(iso) { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); }
function mondayOf(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const wd = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - wd);
  return dt.toISOString().slice(0, 10);
}
function addDays(iso, n) { const [y, m, d] = iso.split("-").map(Number); const dt = new Date(Date.UTC(y, m - 1, d, 12)); dt.setUTCDate(dt.getUTCDate() + n); return dt.toISOString().slice(0, 10); }

/* petit message en bas d'écran */
function toast(msg, ms = 2600) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), ms);
}

/* téléchargement d'un fichier généré (export) */
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ═════════ MES SESSIONS : une seule liste, heure de Toronto, en minutes ═════════ */
const SESSIONS = [
  { id: "Londres", court: "Londres", a: 2 * 60, b: 6 * 60 },
  { id: "New York matin", court: "New York", a: 7 * 60, b: 11 * 60 },
  { id: "New York après-midi", court: "NY 13h", a: 13 * 60, b: 16 * 60 },
];
const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}h`;
const sesHours = (s) => `${hh(s.a)}–${hh(s.b)}`;
let SES_TXT = SESSIONS.map((s) => `${s.id} ${sesHours(s)}`).join(", ");
const sessionAt = (mins) => SESSIONS.find((s) => mins >= s.a && mins < s.b) || null;
/* choix radio : une ancienne valeur absente de la liste reste affichée, pour ne pas la perdre en enregistrant */
const withCur = (opts, cur) => (cur && !opts.includes(cur) ? [...opts, cur] : opts);

/* ═════════ LES MARCHÉS : une seule liste, utilisée partout ═════════
   days : jours de trading · cur : devises dont les annonces comptent · tv : graphique · auto : lecture automatique possible
   dxy : -1 = va normalement à l'inverse du dollar · ref : sert de boussole, ne se trade pas · prio : marché prioritaire · u : devise du résultat */
/* h4 : heure de New York où commencent les bougies H4 sur TradingView (vérifié le 24/12/2026) ; sans h4, découpage UTC (BTC) */
const SYN_AIDE = "1 lot = 1 $ par point en général ; vérifie dans MT5 : clic droit sur l'indice, puis Spécification";
const MK = [
  { id: "DXY", nom: "Dollar", days: [], cur: ["USD"], tv: "CAPITALCOM:DXY", auto: "calc:DXY", h4: 16, ref: true },
  { id: "XAUUSD", prio: true, nom: "Or", days: [2, 3, 4], cur: ["USD"], tv: "OANDA:XAUUSD", auto: "deriv:frxXAUUSD", alt: "hl:xyz:GOLD", h4: 17, dxy: -1, lot: 100, aide: "1 lot = 100 onces : 0,01 lot = 1 $ par dollar de mouvement" },
  { id: "BTC", prio: true, nom: "Bitcoin", days: [2, 3, 4], cur: ["USD"], tv: "DERIV:BTCUSD", auto: "deriv:cryBTCUSD", h4: 17, lot: 1, aide: "1 lot = 1 BTC chez la plupart des courtiers" },
  { id: "NASDAQ", prio: true, nom: "Nasdaq 100", days: [2, 3, 4], cur: ["USD"], tv: "OANDA:NAS100USD", auto: "hl:xyz:XYZ100", h4: 17, lot: 1, aide: "dépend du courtier (souvent 1 $ ou 20 $ par point pour 1 lot)" },
  { id: "EURUSD", nom: "Euro / Dollar", days: [2, 3, 4], cur: ["EUR", "USD"], tv: "OANDA:EURUSD", auto: "deriv:frxEURUSD", alt: "kraken:EURUSD", h4: 17, dxy: -1, lot: 100000, aide: "1 lot = 100 000 € : 0,01 lot = 0,10 $ par pip", pip: 0.0001 },
  { id: "GBPUSD", nom: "Livre / Dollar", days: [2, 3, 4], cur: ["GBP", "USD"], tv: "OANDA:GBPUSD", auto: "deriv:frxGBPUSD", alt: "kraken:GBPUSD", h4: 17, dxy: -1, lot: 100000, aide: "1 lot = 100 000 £ : 0,01 lot = 0,10 $ par pip", pip: 0.0001 },
  { id: "AUDCAD", nom: "Dollar australien / canadien", days: [2, 3, 4], cur: ["AUD", "CAD"], tv: "OANDA:AUDCAD", auto: "deriv:frxAUDCAD", alt: "calc:AUDCAD", h4: 17, lot: 100000, aide: "1 lot = 100 000 AUD : 0,01 lot = 0,10 $ CAD par pip", pip: 0.0001, u: "CAD" },
  { id: "US30", nom: "Dow Jones", days: [2, 3, 4], cur: ["USD"], tv: "OANDA:US30USD", lot: 1, aide: "dépend du courtier (souvent 1 $ ou 10 $ par point pour 1 lot)" },
  // indices synthétiques Deriv : ouverts 24 h sur 24, prix publics de Deriv ; dec = décimales
  { id: "V10 (2s)", nom: "Volatility 10", days: [6], cur: [], tv: "DERIV:VOLATILITY_10_INDEX", auto: "deriv:R_10", h4: 17, dec: 3, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V25 (2s)", nom: "Volatility 25", days: [6], cur: [], tv: "DERIV:VOLATILITY_25_INDEX", auto: "deriv:R_25", h4: 17, dec: 3, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V25 (1s)", nom: "Volatility 25 (1s)", days: [6], cur: [], tv: "DERIV:VOLATILITY_25_1S_INDEX", auto: "deriv:1HZ25V", h4: 17, dec: 2, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V50 (2s)", nom: "Volatility 50", days: [6], cur: [], tv: "DERIV:VOLATILITY_50_INDEX", auto: "deriv:R_50", h4: 17, dec: 4, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V50 (1s)", nom: "Volatility 50 (1s)", days: [6], cur: [], tv: "DERIV:VOLATILITY_50_1S_INDEX", auto: "deriv:1HZ50V", h4: 17, dec: 2, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V75 (2s)", nom: "Volatility 75", days: [6], cur: [], tv: "DERIV:VOLATILITY_75_INDEX", auto: "deriv:R_75", h4: 17, dec: 2, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V75 (1s)", nom: "Volatility 75 (1s)", days: [6], cur: [], tv: "DERIV:VOLATILITY_75_1S_INDEX", auto: "deriv:1HZ75V", h4: 17, dec: 2, lot: 1, aide: SYN_AIDE, synth: true },
  { id: "V100 (2s)", nom: "Volatility 100", days: [6], cur: [], tv: "DERIV:VOLATILITY_100_INDEX", auto: "deriv:R_100", h4: 17, dec: 2, lot: 1, aide: SYN_AIDE, synth: true },
];
const mkOf = (id) => MK.find((m) => m.id === id) || { id, nom: id, days: [], cur: ["USD"], lot: 1 };
const MARKETS = MK.filter((m) => !m.ref).map((m) => m.id);          // ceux qui se tradent
const SYNTHS = MK.filter((m) => m.synth).map((m) => m.id);
const SYN_COURT = "V10 · V25 · V50 · V75 · V100";
const WEEK_MARKETS = MK.filter((m) => !m.synth).map((m) => m.id);   // ceux de la préparation de la semaine
/* graphique TradingView intégré (officiel, gratuit) : interval = "W", "D", "240", "60", "15", "5" */
const tvChart = (id, interval, h = 420) => `<iframe class="tvc" style="height:${h}px" title="Graphique ${esc(id)}" src="https://s.tradingview.com/widgetembed/?symbol=${encodeURIComponent(mkOf(id).tv)}&interval=${interval}&theme=dark&style=1&hideideas=1&timezone=America%2FToronto&locale=fr"></iframe>`;
