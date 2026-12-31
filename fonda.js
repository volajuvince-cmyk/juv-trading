/* Comprendre les annonces (Calendrier) : ce que c'est, pourquoi ça compte, la chaîne jusqu'aux marchés si le chiffre sort au-dessus ou en dessous,
   et comment le lire. Ce sont des réactions fréquentes, jamais des prédictions. Le chiffre réel n'est pas dans le calendrier gratuit : la personne l'écrit. */
"use strict";

/* s = effet d'un chiffre plus haut que prévu sur la devise (1 plus forte, -1 plus faible) ; f = force habituelle (1 à 3) ; g = famille ; ton = pas de chiffre, on lit un message */
const FD = {
  fomc: { g: "bc", f: 3, s: 1, ton: 1, n: "Décision de taux (FOMC)", qd: "8 fois par an, à 14h00", par: "La Fed, la banque centrale américaine",
    quoi: "La Fed décide combien coûte l'argent aux États-Unis : c'est le taux directeur. Elle publie aussi un texte qui explique son choix.",
    pq: "C'est l'annonce la plus importante de toutes. Le taux américain influence le dollar, et presque tout le reste se compare au dollar.",
    h: ["Message ferme", "Les taux restent élevés", "Placer en dollars rapporte plus"], b: ["Message souple", "Les taux vont baisser", "Placer en dollars rapporte moins"],
    lire: "Le taux est souvent connu d'avance. Ce qui surprend, c'est le texte : parle-t-il encore d'inflation, ou plutôt de faiblesse ?", piege: "Un premier mouvement part à 14h00, et la conférence de 14h30 peut tout renverser." },
  presser: { g: "bc", f: 3, s: 1, ton: 1, n: "Conférence de presse FOMC", qd: "Après chaque décision, à 14h30", par: "Le président de la Fed",
    quoi: "Le président de la Fed explique la décision, puis répond aux questions des journalistes.",
    pq: "Il donne des indices sur la prochaine décision. Le marché réagit à ce qui va venir, plus qu'à ce qui est déjà décidé.",
    h: ["Il insiste sur l'inflation", "Les baisses de taux s'éloignent", "Le dollar attire l'argent"], b: ["Il s'inquiète pour l'emploi", "Les baisses de taux se rapprochent", "Le dollar attire moins"],
    lire: "Il n'y a pas de chiffre. Attends la fin de la conférence avant de croire à une direction.", piege: "Une seule réponse peut relancer le prix dans l'autre sens." },
  minutes: { g: "bc", f: 2, s: 1, ton: 1, n: "Minutes du FOMC", qd: "3 semaines après chaque réunion, à 14h00", par: "La Fed",
    quoi: "Le compte rendu détaillé de la dernière réunion : qui voulait quoi, et pourquoi.",
    pq: "On y voit si les membres sont d'accord entre eux. Un désaccord peut annoncer un changement.",
    h: ["Texte plus ferme qu'attendu", "Les taux restent élevés plus longtemps", "Le dollar se renforce"], b: ["Texte plus souple qu'attendu", "Une baisse devient plus probable", "Le dollar faiblit"],
    lire: "La réunion date de trois semaines. Si des chiffres importants sont sortis depuis, ce texte compte moins.", piege: "Souvent, de petites mèches et rien d'autre." },
  fed: { g: "bc", f: 2, s: 1, ton: 1, n: "Discours de la Fed", qd: "Plusieurs fois par semaine", par: "Un membre de la Fed",
    quoi: "Une prise de parole d'un membre de la Fed. Le président compte beaucoup plus que les autres.",
    pq: "Une phrase peut changer ce que le marché attend pour la prochaine décision de taux.",
    h: ["Message ferme", "Les taux restent élevés", "Le dollar se renforce"], b: ["Message souple", "Une baisse se rapproche", "Le dollar faiblit"],
    lire: "Demande-toi si la personne dit quelque chose de nouveau. Si elle répète, le marché bouge peu.", piege: "Le mouvement peut arriver à n'importe quel moment du discours." },
  cpi: { g: "inf", f: 3, s: 1, n: "CPI (inflation)", qd: "Chaque mois, vers le milieu, à 8h30", par: "Le bureau américain des statistiques du travail",
    quoi: "Il mesure la hausse des prix que paient les ménages : nourriture, loyer, essence, vêtements.",
    pq: "La Fed vise 2 % d'inflation par an. Au-dessus, elle garde les taux élevés pour calmer les prix. C'est pourquoi ce chiffre peut bouger autant qu'une décision de la Fed.",
    h: ["Les prix montent plus vite que prévu", "La Fed garde les taux élevés", "Le dollar attire l'argent"], b: ["Les prix ralentissent", "La Fed peut baisser les taux", "Le dollar attire moins"],
    lire: "Regarde d'abord le CPI de base sur un mois : il enlève la nourriture et l'énergie, qui bougent trop. Un écart de 0,1 suffit.", piege: "Le CPI total et le CPI de base peuvent se contredire : le prix part alors dans les deux sens." },
  ppi: { g: "inf", f: 2, s: 1, n: "PPI (prix à la production)", qd: "Chaque mois, à 8h30", par: "Le bureau américain des statistiques du travail",
    quoi: "Il mesure l'évolution des prix du côté des entreprises, avant le magasin.",
    pq: "Quand les coûts montent pour les entreprises, elles augmentent souvent leurs prix ensuite. C'est un signe avancé de l'inflation.",
    h: ["Les coûts montent plus que prévu", "L'inflation peut repartir", "Les taux restent élevés"], b: ["Les coûts ralentissent", "L'inflation se calme", "Une baisse des taux se rapproche"],
    lire: "Compare-le au CPI du même mois : s'ils vont dans le même sens, le message est plus solide.", piege: "S'il sort après le CPI, une partie de l'information est déjà connue." },
  pce: { g: "inf", f: 2, s: 1, n: "PCE (inflation suivie par la Fed)", qd: "Chaque mois, vers la fin, à 8h30", par: "Le bureau américain d'analyse économique",
    quoi: "Une autre mesure de la hausse des prix, basée sur ce que les ménages dépensent vraiment.",
    pq: "C'est sur elle que porte l'objectif de 2 % de la Fed. Elle compte donc beaucoup pour les taux.",
    h: ["L'inflation résiste", "La Fed garde les taux élevés", "Le dollar attire l'argent"], b: ["L'inflation recule", "La Fed peut baisser les taux", "Le dollar attire moins"],
    lire: "Le PCE de base sur un mois est le chiffre à regarder.", piege: "Le marché l'estime déjà grâce au CPI et au PPI : sans surprise, le mouvement reste petit." },
  nfp: { g: "emp", f: 3, s: 1, n: "NFP (créations d'emplois)", qd: "Souvent le premier vendredi du mois, à 8h30", par: "Le bureau américain des statistiques du travail",
    quoi: "Le nombre d'emplois créés le mois dernier aux États-Unis, hors agriculture.",
    pq: "La Fed a deux missions : calmer les prix et soutenir l'emploi. Un emploi solide lui permet de garder les taux élevés. Un emploi faible la pousse à les baisser.",
    h: ["Plus d'emplois que prévu", "L'économie est solide", "La Fed n'est pas pressée de baisser"], b: ["Moins d'emplois que prévu", "L'économie ralentit", "La Fed peut baisser les taux"],
    lire: "Trois chiffres sortent ensemble : les emplois, le chômage et les salaires. Lis les trois, et les corrections des mois passés.", piege: "S'ils se contredisent, le prix fait souvent une mèche de chaque côté." },
  chomage: { g: "emp", f: 3, s: -1, n: "Taux de chômage", qd: "Avec le NFP, à 8h30", par: "Le bureau américain des statistiques du travail",
    quoi: "La part des personnes qui cherchent un travail et n'en trouvent pas.",
    pq: "Un chômage qui monte est un signal que la Fed surveille de près. Il peut la décider à baisser les taux.",
    h: ["Chômage plus haut que prévu", "L'économie faiblit", "La Fed peut baisser les taux"], b: ["Chômage plus bas que prévu", "L'économie est solide", "Les taux restent élevés"],
    lire: "Attention, c'est l'inverse des autres : ici, un chiffre plus haut est mauvais pour le dollar.", piege: "Le taux peut monter juste parce que plus de personnes cherchent un travail." },
  salaires: { g: "emp", f: 2, s: 1, n: "Salaires horaires moyens", qd: "Avec le NFP, à 8h30", par: "Le bureau américain des statistiques du travail",
    quoi: "La hausse moyenne du salaire à l'heure.",
    pq: "Quand les salaires montent vite, les entreprises augmentent leurs prix. L'inflation peut durer.",
    h: ["Les salaires montent plus que prévu", "L'inflation peut durer", "Les taux restent élevés"], b: ["Les salaires ralentissent", "L'inflation se calme", "Une baisse des taux se rapproche"],
    lire: "Lis-le avec le NFP : beaucoup d'emplois et des salaires calmes, c'est un message partagé.", piege: "Il peut annuler à lui seul l'effet d'un bon NFP." },
  jolts: { g: "emp", f: 2, s: 1, n: "JOLTS (offres d'emploi)", qd: "Chaque mois, à 10h00", par: "Le bureau américain des statistiques du travail",
    quoi: "Le nombre de postes que les entreprises cherchent à remplir.",
    pq: "Beaucoup d'offres veut dire que les entreprises ont confiance. C'est un signe de santé de l'emploi.",
    h: ["Plus d'offres que prévu", "L'emploi reste solide", "La Fed n'est pas pressée de baisser"], b: ["Moins d'offres que prévu", "L'emploi ralentit", "La Fed peut baisser les taux"],
    lire: "Il parle d'un mois déjà ancien : seul un gros écart compte.", piege: "Il tombe à 10h00, en pleine session de New York." },
  claims: { g: "emp", f: 1, s: -1, n: "Inscriptions au chômage", qd: "Chaque jeudi, à 8h30", par: "Le ministère américain du Travail",
    quoi: "Le nombre de personnes qui ont demandé le chômage pour la première fois cette semaine.",
    pq: "C'est l'information la plus rapide sur l'emploi : elle sort chaque semaine.",
    h: ["Plus de demandes que prévu", "L'emploi faiblit", "La Fed peut baisser les taux"], b: ["Moins de demandes que prévu", "L'emploi est solide", "Les taux restent élevés"],
    lire: "Attention, un chiffre plus haut est mauvais pour le dollar. Une semaine seule compte peu : regarde si ça dure.", piege: "Les fêtes et les tempêtes faussent souvent le chiffre." },
  gdp: { g: "cro", f: 2, s: 1, n: "PIB (croissance)", qd: "Chaque trimestre, en trois estimations, à 8h30", par: "Le bureau américain d'analyse économique",
    quoi: "La valeur de tout ce que le pays a produit sur le trimestre.",
    pq: "Il dit si l'économie avance ou recule. Une économie forte supporte des taux élevés.",
    h: ["Croissance plus forte que prévu", "L'économie supporte les taux", "Le dollar se renforce"], b: ["Croissance plus faible que prévu", "La Fed peut aider l'économie", "Le dollar faiblit"],
    lire: "La première estimation bouge le plus. Les deux suivantes corrigent.", piege: "Il parle du passé : le marché connaît déjà une bonne partie." },
  retail: { g: "cro", f: 2, s: 1, n: "Ventes au détail", qd: "Chaque mois, vers le milieu, à 8h30", par: "Le bureau américain du recensement",
    quoi: "Ce que les gens ont dépensé dans les magasins et en ligne.",
    pq: "Les dépenses des ménages font la plus grande partie de l'économie américaine.",
    h: ["Les gens dépensent plus que prévu", "L'économie est solide", "Les taux restent élevés"], b: ["Les gens dépensent moins", "L'économie ralentit", "La Fed peut baisser les taux"],
    lire: "Regarde aussi les ventes sans les automobiles : elles sont plus stables.", piege: "Le mois précédent est souvent corrigé en même temps." },
  ism: { g: "cro", f: 2, s: 1, n: "ISM (activité des entreprises)", qd: "Au début du mois, à 10h00", par: "L'institut ISM, une association de responsables d'achats",
    quoi: "Un sondage auprès des entreprises : commandes, embauches, prix. Il y en a un pour l'industrie et un pour les services.",
    pq: "Il est publié très tôt dans le mois. Il montre le changement avant les chiffres officiels.",
    h: ["Activité plus forte que prévu", "L'économie est solide", "Les taux restent élevés"], b: ["Activité plus faible que prévu", "L'économie ralentit", "La Fed peut baisser les taux"],
    lire: "Au-dessus de 50, l'activité grandit. En dessous, elle recule. L'ISM des services compte le plus.", piege: "Regarde aussi la partie « prix » : elle parle d'inflation et peut changer la réaction." },
  parole: { g: "bc", f: 1, s: 1, ton: 1, n: "Prise de parole officielle", qd: "", par: "", quoi: "Un responsable américain parle en public. Il n'y a pas de chiffre.", pq: "Une phrase inattendue sur l'économie, le commerce ou la Fed peut faire réagir les marchés.",
    h: ["Message qui soutient des taux élevés", "Placer en dollars rapporte plus"], b: ["Message qui inquiète ou qui pousse à baisser les taux", "Placer en dollars attire moins"],
    lire: "Attends de savoir ce qui a été dit. Souvent, il ne se passe rien.", piege: "Le mouvement peut arriver à n'importe quel moment." },
  autre: { g: "cro", f: 1, s: 1, n: "Autre donnée américaine", qd: "", par: "", quoi: "Une donnée sur l'économie américaine.", pq: "Elle compte si elle change l'idée que le marché se fait des taux de la Fed.",
    h: ["Chiffre plus fort que prévu", "L'économie est solide", "Le dollar se renforce"], b: ["Chiffre plus faible que prévu", "L'économie ralentit", "Le dollar faiblit"],
    lire: "Compare toujours le chiffre publié au chiffre attendu.", piege: "Sans surprise, il ne se passe souvent rien." },
};
/* hors États-Unis : même logique, avec la banque centrale et la devise du pays */
const FD_BC = { EUR: ["l'euro", "la BCE", "de la zone euro"], GBP: ["la livre", "la Banque d'Angleterre", "du Royaume-Uni"], AUD: ["le dollar australien", "la banque centrale d'Australie (RBA)", "d'Australie"], CAD: ["le dollar canadien", "la Banque du Canada", "du Canada"] };
const fdMaj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function fdOther(cur, title) {
  const [d, bc, pays] = FD_BC[cur] || [cur, "sa banque centrale", "de ce pays"], D = fdMaj(d), B = fdMaj(bc), base = { qd: "", par: "", n: title };
  const out = (o) => Object.assign(base, o);
  if (/unemployment rate|claimant|jobless/i.test(title)) return out({ g: "emp", f: 2, s: -1, quoi: `Un chiffre du chômage ${pays}.`, pq: `Un chômage qui monte pousse ${bc} à baisser ses taux.`, h: ["Chômage plus haut que prévu", `${B} peut baisser ses taux`, `${D} faiblit`], b: ["Chômage plus bas que prévu", `${B} n'est pas pressée`, `${D} se renforce`], lire: "Attention, un chiffre plus haut est mauvais pour la devise.", piege: "L'emploi sort souvent à la même minute et peut dire le contraire." });
  if (/\bcpi\b|\bppi\b|inflation|price index/i.test(title)) return out({ g: "inf", f: 3, s: 1, quoi: `La hausse des prix ${pays}.`, pq: `${B} garde des taux élevés quand les prix montent trop vite. C'est ce qui fait bouger ${d}.`, h: ["Les prix montent plus vite que prévu", `${B} garde ses taux élevés`, `${D} se renforce`], b: ["Les prix ralentissent", `${B} peut baisser ses taux`, `${D} faiblit`], lire: "Regarde d'abord l'inflation de base, sans la nourriture ni l'énergie.", piege: "Plusieurs chiffres d'inflation sortent ensemble et peuvent se contredire." });
  if (/employment|payroll|wage|earnings|jobs/i.test(title)) return out({ g: "emp", f: 2, s: 1, quoi: `Un chiffre de l'emploi ou des salaires ${pays}.`, pq: `Un emploi solide permet à ${bc} de garder ses taux élevés.`, h: ["Emploi plus fort que prévu", `${B} n'est pas pressée de baisser`, `${D} se renforce`], b: ["Emploi plus faible que prévu", `${B} peut baisser ses taux`, `${D} faiblit`], lire: "Lis-le avec le taux de chômage, qui sort souvent en même temps.", piege: "Ce chiffre change beaucoup d'un mois à l'autre." });
  if (/\brate\b|monetary|policy|press conference|refinancing|speaks|\bgov\b|president|statement|minutes|summary/i.test(title)) return out({ g: "bc", f: 3, s: 1, ton: 1, quoi: `Une décision ou un message de ${bc}.`, pq: `Ses taux décident combien rapporte l'argent placé dans cette devise. C'est ce qui fait bouger ${d} le plus fort.`, h: ["Message ferme", "Les taux restent élevés", `${D} se renforce`], b: ["Message souple", "Les taux vont baisser", `${D} faiblit`], lire: "La décision est souvent connue d'avance : c'est le message qui surprend.", piege: "La conférence qui suit peut renverser le premier mouvement." });
  return out({ g: "cro", f: 2, s: 1, quoi: `Une donnée sur l'activité ${pays}.`, pq: `Elle montre si l'économie avance ou ralentit, et donc ce que ${bc} peut faire ensuite.`, h: ["Activité plus forte que prévu", `${B} n'est pas pressée de baisser`, `${D} se renforce`], b: ["Activité plus faible que prévu", `${B} peut baisser ses taux`, `${D} faiblit`], lire: "Compare le chiffre publié au chiffre attendu : c'est l'écart qui compte.", piege: "Une annonce américaine à la même heure prend souvent toute la place." });
}
const fdOf = (e) => (evCur(e) === "USD" ? FD[e.kind] || (/speaks|testif/i.test(e.detail || e.title) ? FD.parole : FD.autre) : fdOther(evCur(e), e.title.replace(/^\w+ · /, "")));

/* ── ce que la devise pousse ── v = 1 devise plus forte, -1 plus faible ; 0 = partagé */
const FD_PQ = {
  XAUUSD: ["Dollar fort et taux élevés : l'or coûte plus cher et ne rapporte pas d'intérêts.", "Dollar faible et taux en baisse : l'or devient plus attirant."],
  BTC: ["L'argent devient plus cher : on prend moins de risque.", "L'argent devient moins cher : on reprend du risque."],
  NASDAQ: ["Les taux élevés pèsent sur la technologie.", "Des taux plus bas aident la technologie."],
};
function fdMk(cur, v, g) {
  if (cur !== "USD") return MK.filter((m) => !m.ref && m.cur.includes(cur)).map((m) => { const d = (m.id.startsWith(cur) ? 1 : -1) * v; return [m.id, d, m.id.startsWith(cur) ? "Cette devise est la première de la paire : elle la tire dans son sens." : "Cette devise est la deuxième de la paire : la paire va dans l'autre sens."]; });
  const k = v > 0 ? 0 : 1, L = [["XAUUSD", -v, FD_PQ.XAUUSD[k]], ["BTC", -v, FD_PQ.BTC[k]]];
  // une économie forte aide aussi les entreprises : pour l'emploi et la croissance, la Bourse n'a pas de sens habituel
  L.push(["NASDAQ", g === "emp" || g === "cro" ? 0 : -v, g === "emp" || g === "cro" ? "Partagé : une économie forte aide les entreprises, mais garde les taux élevés." : FD_PQ.NASDAQ[k]]);
  return [...L, ["EURUSD", -v, `Le dollar est la deuxième devise de la paire : s'il ${v > 0 ? "monte" : "baisse"}, elle ${v > 0 ? "descend" : "monte"}.`], ["GBPUSD", -v, "Même logique que l'euro."]];
}
const FD_NM = { XAUUSD: "Or", BTC: "Bitcoin", NASDAQ: "Nasdaq", EURUSD: "Euro", GBPUSD: "Livre" };
const fdForce = (n) => `<span class="fd-f" title="Force habituelle : ${n} sur 3"><i class="${n > 0 ? "on" : ""}"></i><i class="${n > 1 ? "on" : ""}"></i><i class="${n > 2 ? "on" : ""}"></i><em>${["", "Petite", "Moyenne", "Forte"][n]}</em></span>`;

/* ── chiffres ── « 0.3% », « 225K », « 1,2 M » → un nombre comparable */
function fdNum(t) { const m = String(t || "").replace(/\s/g, "").replace(",", ".").match(/^([<>+−-]?)(\d+(?:\.\d+)?)([kmbt%]?)/i); return m ? (/[−-]/.test(m[1]) ? -1 : 1) * +m[2] * ({ k: 1e3, m: 1e6, b: 1e9, t: 1e12 }[m[3].toLowerCase()] || 1) : null; }
const fdReal = (e) => e.actual || (DB.get("evReal", {})[e.id] || "");
/* ce que le marché attend, dit simplement */
function fdWait(e) {
  const a = fdNum(e.forecast), p = fdNum(e.previous); if (a === null || p === null) return "";
  return a === p ? `Le marché attend le même chiffre que la dernière fois (${esc(e.forecast)}).` : `Le marché attend un chiffre plus ${a > p ? "haut" : "bas"} que la dernière fois : ${esc(e.previous)} avant, ${esc(e.forecast)} attendu.`;
}
/* une fiche : e vide = fiche du guide. side : 1 au-dessus, -1 en dessous */
function fdHtml(F, e, side, key) {
  const cur = e ? evCur(e) : "USD", real = e ? fdReal(e) : "", r = fdNum(real), a = e ? fdNum(e.forecast) : null, out = r !== null && a !== null ? Math.sign(r - a) : null;
  const sd = side || out || 1, v = F.s * sd, ch = (sd > 0 ? F.h : F.b).filter((t) => !/^(Le dollar|L'euro|La livre) .*(renforce|faiblit)/.test(t)), // la dernière case dit déjà où va la devise
     nm = cur === "USD" ? "Dollar" : cur;
  const lab = F.ton ? ["Ton ferme", "Ton souple"] : ["Au-dessus du prévu", "En dessous du prévu"];
  return `<div class="fd">
    <div class="fd-i"><div><h4>C'est quoi ?</h4><p>${F.quoi}</p></div><div><h4>Pourquoi ça compte ?</h4><p>${F.pq}</p></div></div>
    <div class="fd-x">
      <div class="fd-xh"><h4>Et si ${F.ton ? "le message" : "le chiffre"} surprend ?</h4><div class="seg" role="group" aria-label="Choisir un cas">${[1, -1].map((k, i) => `<button type="button" data-fds="${key}|${k}" class="${sd === k ? "on" : ""}" aria-pressed="${sd === k}">${lab[i]}</button>`).join("")}</div></div>
      <ol class="fd-c">${ch.map((t) => `<li>${t}</li>`).join("")}<li class="${v > 0 ? "up" : "dn"}"><b>${nm} ${v > 0 ? "▲" : "▼"}</b></li></ol>
      <ul class="fd-m">${fdMk(cur, v, F.g).map(([m, d, w]) => `<li class="${d > 0 ? "up" : d < 0 ? "dn" : ""}"><b>${FD_NM[m] || m}</b><i>${d > 0 ? "▲ monte souvent" : d < 0 ? "▼ baisse souvent" : "– partagé"}</i><span>${w}</span></li>`).join("")}</ul>
      <p class="note">C'est la réaction la plus fréquente, pas une règle. Si le marché s'y attendait déjà, il peut faire l'inverse.</p>
    </div>
    <div class="fd-i"><div><h4>Comment le lire</h4><p>${F.lire}</p></div><div><h4>Le piège</h4><p>${F.piege}</p></div></div>
    ${e && !F.ton && e.time && minutesUntil(e) <= 0 ? `<div class="fd-r"><label class="field"><span>Le chiffre est sorti ? Écris-le</span><input type="text" data-fdr="${esc(e.id)}" value="${esc(real)}" placeholder="${esc(e.forecast ? "ex. " + e.forecast : "chiffre publié")}" autocomplete="off"></label><p>${out === null ? (a === null ? "Il n'y a pas de chiffre attendu pour comparer." : "Je le compare au chiffre attendu.") : out === 0 ? "<b>Comme prévu.</b> Pas de surprise : le mouvement peut rester petit." : `<b>${out > 0 ? "Au-dessus" : "En dessous"} du prévu.</b> D'habitude, ça ${F.s * out > 0 ? "renforce" : "affaiblit"} ${cur === "USD" ? "le dollar" : FD_BC[cur][0]}. Vérifie sur ton graphique avant de le croire.`}</p></div>` : ""}
    ${F.qd ? `<p class="fd-s">${F.qd} (heure de Toronto). Source : ${F.par}.</p>` : ""}
  </div>`;
}

/* ═════════ le guide : tout comprendre, même une semaine sans annonce ═════════ */
const FD_G = { bc: ["Banque centrale", "Elle décide des taux"], inf: ["Inflation", "Les prix montent-ils trop vite ?"], emp: ["Emploi", "Les gens ont-ils du travail ?"], cro: ["Croissance", "L'économie avance-t-elle ?"] };
const FD_UI = { k: null, s: {} };
function fdGuide() {
  const k = FD_UI.k, F = k && FD[k];
  return `<section class="card fd-w"><h2>Comment tout s'enchaîne</h2>
      <ol class="fd-l"><li><small>1</small><b>Les chiffres</b><span>Prix, emploi, croissance</span></li><li><small>2</small><b>La Fed</b><span>Elle monte ou baisse les taux</span></li><li><small>3</small><b>Le dollar</b><span>Des taux élevés l'attirent vers le haut</span></li><li><small>4</small><b>Tes marchés</b><span>Or, Bitcoin et paires réagissent</span></li></ol>
      <ul class="fd-3"><li><b>C'est la surprise qui compte</b><span>Un bon chiffre déjà attendu ne fait souvent rien bouger.</span></li><li><b>Le premier mouvement peut tromper</b><span>Il va souvent chercher la liquidité avant de choisir son sens.</span></li><li><b>L'annonce explique, ta stratégie décide</b><span>Pas de zone ni de confirmation : pas de trade.</span></li></ul></section>
    ${F ? `<section class="card fd-o" id="fdOpen"><div class="fd-oh"><button type="button" class="icon-btn" data-fdk="" aria-label="Revenir à toutes les annonces">‹</button><div><h2>${F.n}</h2>${fdForce(F.f)}</div></div>${fdHtml(F, null, FD_UI.s[k], k)}</section>`
      : `<div class="fd-gs">${Object.entries(FD_G).map(([g, [t, s]]) => `<section class="card"><h2>${t}</h2><p>${s}</p><div class="fd-ks">${Object.entries(FD).filter(([id, x]) => x.g === g && !["autre", "parole"].includes(id)).sort((a, b) => b[1].f - a[1].f).map(([id, x]) => `<button type="button" data-fdk="${id}"><b>${x.n}</b>${fdForce(x.f)}</button>`).join("")}</div></section>`).join("")}</div>`}`;
}
function bindFonda(view, keep) {
  view.querySelectorAll("[data-fds]").forEach((b) => b.addEventListener("click", () => { const [k, s] = b.dataset.fds.split("|"); FD_UI.s[k] = +s; keep(`[data-fds="${b.dataset.fds}"]`); }));
  view.querySelectorAll("[data-fdk]").forEach((b) => b.addEventListener("click", () => { const old = FD_UI.k; FD_UI.k = b.dataset.fdk || null; keep(FD_UI.k ? "[data-fdk]" : `[data-fdk="${old}"]`); const o = document.getElementById("fdOpen"); if (o) o.scrollIntoView({ block: "start" }); }));
  view.querySelectorAll("[data-fdr]").forEach((i) => i.addEventListener("change", () => { const all = DB.get("evReal", {}), v = i.value.trim().slice(0, 20); if (v) all[i.dataset.fdr] = v; else delete all[i.dataset.fdr]; DB.set("evReal", all); delete FD_UI.s[i.dataset.fdr]; keep(); }));
}
