/* Aanwezigheid RV: de rekenkern. Tekent niets en haalt niets op, zodat het ook in Node te testen is.
 *
 * Zelfde afspraken als rubenkoops.nl/aanwezigheid:
 *   ON  = ongeoorloofd verzuim, norm max 5%
 *   GE  = geoorloofd verzuim,   norm max 15%
 *   Tot = ON + GE,              norm max 20% (= minstens 80% aanwezig)
 *   kleur: geel vanaf de norm, rood vanaf 2x de norm.
 * Verschil: hier rekenen we per student met de echte lessen uit het Magister-rooster, dus de noemer is het aantal
 * lessen dat de studenten die week hadden (geen vast rooster-maximum) en een % komt nooit boven de 100. */
var ArvReken = {
  NORMEN: { on: 5, ge: 15, tot: 20 },
  METRIEKEN: { on: "ON", ge: "GE", tot: "Totaal" },

  /* "neutraal" onder de norm, "midden" vanaf de norm, "hoog" vanaf 2x de norm. */
  klasse(pct, metriek) {
    const n = this.NORMEN[metriek];
    if (pct == null || !n) return "";
    return pct >= 2 * n ? "hoog" : pct >= n ? "midden" : "ok";
  },

  /* ---------- datums ---------- */
  ymd(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; },
  /* 1 augustus van het schooljaar waarin `nu` valt. */
  schooljaarStart(nu = new Date()) { return new Date(nu.getFullYear() - (nu.getMonth() < 7 ? 1 : 0), 7, 1); },
  schooljaarLabel(nu = new Date()) { const y = this.schooljaarStart(nu).getFullYear(); return `${y}-${y + 1}`; },
  /* ISO-week als sleutel "2026-W07" (sorteert goed als tekst), plus het losse weeknummer. */
  isoWeek(d) {
    const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dag = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dag);
    const y = x.getUTCFullYear(), w = Math.ceil(((x - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
    return { y, w, sleutel: `${y}-W${String(w).padStart(2, "0")}` };
  },
  /* Alle ISO-weken van het schooljaar (1 augustus t/m 31 juli), gesorteerd. */
  schooljaarWeken(nu = new Date()) {
    const start = this.schooljaarStart(nu), eind = new Date(start.getFullYear() + 1, 6, 31), uit = [];
    for (const d = new Date(start); d <= eind; d.setDate(d.getDate() + 7)) uit.push(this.isoWeek(d).sleutel);
    const laatste = this.isoWeek(eind).sleutel;
    if (uit[uit.length - 1] !== laatste) uit.push(laatste);
    return uit;
  },
  weekLabel(sleutel) { return "wk " + Number(String(sleutel).split("-W")[1]); },
  /* Maandag van een weeksleutel, voor een tooltip ("wk 7 · 9 feb"). */
  maandagVan(sleutel) {
    const [y, w] = String(sleutel).split("-W").map(Number);
    const jan4 = new Date(Date.UTC(y, 0, 4)), dag = jan4.getUTCDay() || 7;
    return new Date(Date.UTC(y, 0, 4 - dag + 1 + (w - 1) * 7));
  },

  /* ---------- leerjaar ---------- */
  /* Raad het leerjaar bij een klasnaam: "RV1A", "RV-2", "rv3b" -> "RV1"/"RV2"/"RV3"; anders het eerste cijfer. */
  raadLeerjaar(klas) {
    const s = String(klas || "").toUpperCase();
    const m = s.match(/RV\D?([1-4])/) || s.match(/([1-4])/);
    return m ? `RV${m[1]}` : "";
  },

  /* ---------- registraties van één student -> per week { l, on, ge, tl } ----------
   * regs: Magisters verantwoordingen (/api/m6/leerlingen/{id}/verantwoordingen), rooster: zijn afspraken. Per les
   * telt hooguit één categorie: afwezig (absent, ziek, uitgestuurd), anders te laat. Vrijstelling telt niet mee in
   * de noemer. teLaat: of te laat ook als verzuim telt (net als in de Magister-widget "Totaal registraties"). */
  /* Elke les in [van, tot] met zijn categorie: OK, ON, GE of VR (vrijstelling), plus tl (te laat) en de redenen.
   * Lessen komen uit het rooster; een registratie zonder roosterles telt ook als les. */
  lessen(regs, rooster, van, tot, { teLaat = true } = {}) {
    const ABSENT = new Set(["AB", "ZK", "UI"]);
    const TYPE = { absent: "AB", ab: "AB", telaat: "TL", tl: "TL", ziek: "ZK", zk: "ZK", uitgestuurd: "UI", ui: "UI", vrijstelling: "VR", vr: "VR" };
    const norm = (v) => { const k = String(v ?? "").replace(/[\s_-]/g, "").toLowerCase(); return TYPE[k] || String(v ?? "").toUpperCase(); };
    const vak = (a) => a.onderwerp || a.omschrijving || a.vakken?.[0]?.omschrijving || a.vakken?.[0]?.naam || a.vak?.naam || "";
    const lessen = new Map(), opStart = new Map();
    const metOnderwijstijd = (rooster || []).some((a) => a && a.onderwijstijd != null);
    for (const a of rooster || []) {
      const b = new Date(a.start || a.begin);
      if (isNaN(b) || b < van || b > tot) continue;
      if (a.status === 5 || a.isVervallen === true || (metOnderwijstijd && a.onderwijstijd == null)) continue;
      const l = { b, e: new Date(a.einde || a.eind || b), vak: vak(a), uur: a.lesuur?.begin ?? a.lesuurVan ?? null, uurE: a.lesuur?.einde ?? a.lesuurTotMet ?? null, cat: "OK", tl: false, redenen: [] };
      if (a.id != null) lessen.set(String(a.id), l);
      opStart.set(b.getTime(), l);
    }
    const los = [];
    for (const it of regs || []) {
      const a = it.afspraak || it.appointment || it;
      const b = new Date(a.begin || a.start || a.startDateTime);
      if (isNaN(b) || b < van || b > tot) continue;
      const raw = it.verantwoordingen || it.registraties || (it.verantwoording ? [it.verantwoording] : []);
      const rs = raw.map((r) => ({ type: norm(r.reden?.verantwoordingType ?? r.verantwoordingType ?? r.reden?.code ?? r.code ?? r.type ?? ""), ok: !!(r.reden?.isGeoorloofd ?? r.isGeoorloofd ?? r.geoorloofd ?? true), tekst: r.reden?.omschrijving || r.reden?.code || "" }));
      let l = (a.id != null && lessen.get(String(a.id))) || opStart.get(b.getTime());
      if (!l) { l = { b, e: new Date(a.einde || b), vak: vak(a), uur: a.lesuur?.begin ?? null, uurE: a.lesuur?.einde ?? null, cat: "OK", tl: false, redenen: [] }; los.push(l); }
      if (!l.vak) l.vak = vak(a);
      if (l.uur == null) l.uur = a.lesuur?.begin ?? null;
      if (l.uurE == null) l.uurE = a.lesuur?.einde ?? null;
      const abs = rs.find((r) => ABSENT.has(r.type));
      const tl = rs.find((r) => r.type === "TL");
      if (abs) l.cat = abs.ok ? "GE" : "ON";
      else if (rs.some((r) => r.type === "VR")) l.cat = "VR";
      else if (tl) l.cat = teLaat ? (tl.ok ? "GE" : "ON") : "TL";
      l.tl = !!tl;
      l.redenen = rs.map((r) => r.tekst).filter(Boolean);
    }
    return [...new Set([...lessen.values(), ...opStart.values()]), ...los].sort((x, y) => x.b - y.b);
  },
  perWeek(regs, rooster, van, tot, opties = {}) {
    const weken = {};
    for (const l of this.lessen(regs, rooster, van, tot, opties)) {
      if (l.cat === "VR") continue;
      const k = this.isoWeek(l.b).sleutel, w = weken[k] || (weken[k] = { l: 0, on: 0, ge: 0, tl: 0 });
      w.l++;
      if (l.cat === "ON") w.on++;
      else if (l.cat === "GE") w.ge++;
      if (l.tl) w.tl++;
    }
    return weken;
  },

  /* ---------- optellen ---------- */
  som(lijst) {
    const s = { l: 0, on: 0, ge: 0, tl: 0 };
    for (const w of lijst) if (w) { s.l += w.l || 0; s.on += w.on || 0; s.ge += w.ge || 0; s.tl += w.tl || 0; }
    return s;
  },
  /* % ON, GE en Totaal (afgerond op 1 decimaal) bij een som; null zonder lessen. */
  pct(s) {
    if (!s || !(s.l > 0)) return { on: null, ge: null, tot: null, aanwezig: null, l: 0 };
    const r = (x) => Math.round(1000 * x / s.l) / 10;
    return { on: r(s.on), ge: r(s.ge), tot: r(s.on + s.ge), aanwezig: Math.round(1000 * (s.l - s.on - s.ge) / s.l) / 10, l: s.l };
  },
  /* Alle weken waarin minstens één student les had, gesorteerd. */
  alleWeken(studenten) {
    const set = new Set();
    for (const st of studenten) for (const [k, w] of Object.entries(st.weken || {})) if (w.l > 0) set.add(k);
    return [...set].sort();
  },
  /* Per groep (leerjaar of klas) per week de som: { groep: { week: som } }. groepVan(student) -> naam of "". */
  perGroep(studenten, groepVan) {
    const uit = {};
    for (const st of studenten) {
      const g = groepVan(st);
      if (!g) continue;
      const doel = uit[g] || (uit[g] = {});
      for (const [k, w] of Object.entries(st.weken || {})) {
        const s = doel[k] || (doel[k] = { l: 0, on: 0, ge: 0, tl: 0 });
        s.l += w.l; s.on += w.on; s.ge += w.ge; s.tl += w.tl || 0;
      }
    }
    return uit;
  },
  /* Trend: gemiddelde % van de laatste n weken tegen de n weken daarvoor, drempel ±drempel procentpunt
   * (zelfde idee als de aandachtslijst van het dashboard). "op", "af", "gelijk" of "" (te weinig weken). */
  trend(weekSommen, weken, metriek, { n = 2, drempel = 5 } = {}) {
    const met = weken.filter((k) => weekSommen[k] && weekSommen[k].l > 0);
    if (met.length < 2) return { richting: "", nu: null, voor: null };
    const k = Math.min(n, Math.floor(met.length / 2));
    const nu = this.pct(this.som(met.slice(-k).map((w) => weekSommen[w])))[metriek];
    const voor = this.pct(this.som(met.slice(-2 * k, -k).map((w) => weekSommen[w])))[metriek];
    const d = nu - voor;
    return { richting: d >= drempel ? "op" : d <= -drempel ? "af" : "gelijk", nu, voor };
  },

  /* Leeftijd in jaren op `op` bij een geboortedatum "JJJJ-MM-DD", of null. */
  leeftijd(geboortedatum, op = new Date()) {
    const m = String(geboortedatum || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    let j = op.getFullYear() - Number(m[1]);
    if (op.getMonth() + 1 < Number(m[2]) || (op.getMonth() + 1 === Number(m[2]) && op.getDate() < Number(m[3]))) j--;
    return j;
  },
  /* Welke ouders mogen mee: onder de 18 altijd, vanaf 18 alleen met toestemming van de student. */
  oudersMee(basis, op = new Date()) {
    const jaar = this.leeftijd(basis?.geboortedatum, op);
    return (basis?.ouders || []).map((o) => ({ ...o, mee: jaar != null && (jaar < 18 || o.toestemming), reden: jaar == null ? "leeftijd onbekend" : jaar < 18 ? "18-" : o.toestemming ? "18+, met toestemming" : "18+, geen toestemming" }));
  },

  /* ---------- mail ---------- */
  /* [naam], [voornaam], [klas], [aanwezig], [ondertekening] in een template invullen. */
  vulIn(tekst, w) {
    return String(tekst || "")
      .replaceAll("[naam]", w.roepnaam || w.naam || "[naam]")
      .replaceAll("[voornaam]", w.roepnaam || "")
      .replaceAll("[volledige naam]", w.naam || "")
      .replaceAll("[klas]", w.klas || "")
      .replaceAll("[aanwezig]", w.aanwezig != null ? `${String(w.aanwezig).replace(".", ",")}%` : "")
      .replaceAll("[ondertekening]", w.ondertekening || "");
  },
  /* mailto: voor de Outlook-app (of het standaard mailprogramma). Regeleinden als CRLF, dat verwacht Outlook. */
  mailto({ aan = "", cc = "", onderwerp = "", bericht = "" }) {
    const q = [];
    if (cc) q.push("cc=" + encodeURIComponent(cc));
    q.push("subject=" + encodeURIComponent(onderwerp));
    q.push("body=" + encodeURIComponent(String(bericht).replace(/\r?\n/g, "\r\n")));
    return `mailto:${String(aan).split(/[;,]\s*/).filter(Boolean).map(encodeURIComponent).join(",")}?${q.join("&")}`;
  },
  /* Nieuw bericht in Outlook op het web (Microsoft 365). */
  outlookWeb({ aan = "", cc = "", onderwerp = "", bericht = "" }) {
    const q = new URLSearchParams();
    if (aan) q.set("to", aan);
    if (cc) q.set("cc", cc);
    q.set("subject", onderwerp);
    q.set("body", bericht);
    return "https://outlook.office.com/mail/deeplink/compose?" + q.toString().replace(/\+/g, "%20");
  },
};

/* Standaardtemplates: overgenomen uit MARV (mail_templates.php). De ondertekening staat los in de instellingen. */
var ARV_TEMPLATES = [
  { id: "vandaag", label: "Mis je vandaag", onderwerp: "Ik mis je vandaag in de les",
    bericht: "Beste [naam],\n\nIk mis je vandaag in de les. Kun je mij laten weten of alles goed met je gaat?\n\nLaat je even iets van je horen?\n\nMet vriendelijke groet,\n[ondertekening]" },
  { id: "eerste", label: "Paar keer gemist", onderwerp: "Ik heb je een paar keer gemist",
    bericht: "Beste [naam],\n\nIk heb je afgelopen week een aantal keer gemist in de les. Zou je mij kunnen laten weten hoe het met je gaat?\n\nIk hoop je snel weer op school te zien.\n\nMet vriendelijke groet,\n[ondertekening]" },
  { id: "opnieuw", label: "Opnieuw afwezig", onderwerp: "Opnieuw afwezig zonder melding",
    bericht: "Beste [naam],\n\nIk zie dat je deze week opnieuw afwezig bent, zonder melding. Je aanwezigheid is heel belangrijk om goed aan te kunnen sluiten bij de opleiding. Kun je mij laten weten wat er aan de hand is?\n\nAls ik ergens mee kan helpen, hoor ik het graag.\n\nMet vriendelijke groet,\n[ondertekening]" },
  { id: "ziek", label: "Ziekmelding", onderwerp: "Beterschap gewenst",
    bericht: "Beste [naam],\n\nIk zie dat je ziek bent en wil even checken hoe het met je gaat.\n\nKun je mij laten weten wanneer je verwacht weer op school te zijn?\n\nIk wens je veel beterschap en hoop je snel weer te zien.\n\nMet vriendelijke groet,\n[ondertekening]" },
  { id: "profileer", label: "Afwezig + examen", onderwerp: "Afwezigheid en profileerexamen",
    bericht: "Beste [naam],\n\nIk zie je niet in de les, maar ook dat het profileer examen nog niet is ingeleverd. Zou je mij kunnen laten weten wat er aan de hand is?\n\nIk hoop je snel weer op school te zien.\n\nMet vriendelijke groet,\n[ondertekening]" },
];

/* SLB'er van een klas, ongeacht hoofdletters. */
ArvReken.slbVan = (slb, klas) => { const k = String(klas || "").toLowerCase(); const x = Object.keys(slb || {}).find((n) => n.toLowerCase() === k); return x ? slb[x] : ""; };
/* Schoolmail van een student: studentnummer@ma-web.nl. */
ArvReken.schoolMail = (st) => { const n = String(st?.stam || "").trim(); return /^\d+$/.test(n) ? `${n}@ma-web.nl` : ""; };
/* Aan-regel voor een student: privéadres uit Magister (als dat er is) én de schoolmail, zonder dubbele. */
ArvReken.studentMails = (st) => { const uit = []; for (const m of [st?.basis?.email, st?.email, ArvReken.schoolMail(st)]) { const v = String(m || "").trim(); if (v && !uit.some((u) => u.toLowerCase() === v.toLowerCase())) uit.push(v); } return uit; };
var ARV_STANDAARD = {
  /* SLB'er per klas: staat standaard (uit te vinken) in de CC van het mailvenster. Aan te passen bij Instellingen. */
  slb: {
    RV1a: "m.francke@ma-web.nl", RV1b: "f.verstraelen@ma-web.nl",
    RV2a: "K.Kuizenga@ma-web.nl", RV2b: "F.vanderWerf@ma-web.nl",
    RV3a: "A.Brouwer@ma-web.nl", RV4a: "A.Brouwer@ma-web.nl",
  },
  klassen: {},                 // klasnaam -> leerjaar ("RV1".."RV4"), alleen gekozen klassen
  ondertekening: "Ruben Koops\nnamens Jenar Larmonie",
  cc: "",
  mailVia: "outlook-app",      // "outlook-app" (mailto) of "outlook-web"
  teLaat: true,                // te laat telt als verzuim (zoals Magisters "Totaal registraties")
  /* Periodes als knoppen bovenin, op weeknummer zodat ze elk schooljaar terugkomen (tot < van = over de jaarwisseling). */
  periodes: [
    { naam: "Periode 1", van: 36, tot: 46 },
    { naam: "Periode 2", van: 47, tot: 5 },
    { naam: "Periode 3", van: 6, tot: 15 },
    { naam: "Periode 4", van: 16, tot: 28 },
  ],
  templates: ARV_TEMPLATES,
};

if (typeof module !== "undefined") module.exports = { ArvReken, ARV_TEMPLATES, ARV_STANDAARD };
