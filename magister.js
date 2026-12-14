/* Aanwezigheid RV: gegevens uit Magister halen (via brug.js) en lokaal bewaren.
 * Alles blijft in chrome.storage.local van deze browser; er gaat niets naar een andere server. */
var ArvMagister = {
  /* ---------- één API-aanroep via de brug ---------- */
  _get(url, timeout = 25000, put = null, methode = "put") {
    return new Promise((klaar) => {
      const id = Math.random().toString(36).slice(2);
      const h = (e) => { if (e.source === window && e.data?.type === "arv:resultaat" && e.data.id === id) { window.removeEventListener("message", h); klaar(e.data); } };
      window.addEventListener("message", h);
      window.postMessage(put ? { type: `arv:${methode}`, id, url, body: put } : { type: "arv:get", id, url }, location.origin);
      setTimeout(() => { window.removeEventListener("message", h); klaar({ status: 0, fout: "time-out" }); }, timeout);
    });
  },
  /* Rustig tempo (minstens 350 ms tussen aanvragen, één student tegelijk) en bij 429/503 langer wachten: Magister
   * heeft een limiet per gebruiker, en als de extensie die opmaakt krijgt Magister zelf "Er gaat iets niet goed" en
   * verdwijnen knoppen. (Het snellere tempo van Magister-Docent liep hier vast; dit is de oude, betrouwbare stand.) */
  _volgende: 0, _tussen: 350,
  bijWachten: null,   // (seconden) => melden dat Magister om rust vroeg
  async api(url) {
    let r;
    for (let poging = 0; poging < 6; poging++) {
      const nu = Date.now(), start = Math.max(nu, this._volgende);
      this._volgende = start + this._tussen;
      if (start > nu) await new Promise((ok) => setTimeout(ok, start - nu));
      r = await this._get(url);
      if (r.status !== 429 && r.status !== 503) { this._tussen = Math.max(350, Math.round(this._tussen * 0.97)); return r; }
      this._tussen = Math.min(4000, this._tussen * 2);
      const wacht = Number(r.retryAfter) > 0 ? Math.min(60, Number(r.retryAfter)) * 1000 : 5000 * 2 ** poging;
      try { this.bijWachten?.(Math.round(wacht / 1000)); } catch {}
      await new Promise((ok) => setTimeout(ok, wacht));
    }
    return r;
  },
  /* Een lijst afwerken met n tegelijk (standaard één, zoals altijd). */
  async samen(lijst, doe, { n = 1, stop = () => false } = {}) {
    const werk = lijst.slice();
    const loop = async () => { while (werk.length && !stop()) await doe(werk.shift()); };
    await Promise.all(Array.from({ length: n }, loop));
  },
  lijst(r) { return r && r.status === 200 && r.json ? (Array.isArray(r.json) ? r.json : r.json.items || []) : null; },

  /* ---------- klassen en leerlingen ---------- */
  /* peildatum: een dag in het schooljaar waarvan je de klassen wilt (standaard vandaag). */
  async klassen(peildatum = new Date()) {
    const peil = ArvReken.ymd(peildatum);
    /* Zonder rol, dan als docent, dan als teamleider (zo vraagt Magister zelf het bij teamleiders op). */
    let r, kl = [];
    for (const rol of ["", "&rol=Docent", "&rol=Teamleider"]) {
      r = await this.api(`/api/leerlingen/zoeken/filters?q=**${rol}&peildatum=${peil}`);
      kl = (r.status === 200 && r.json?.klassen) || [];
      if (kl.length) break;
    }
    return { status: r.status, klassen: kl.filter((k) => k && k.naam).map((k) => ({ naam: String(k.naam), aantal: k.aantal || 0 })).sort((a, b) => a.naam.localeCompare(b.naam, "nl", { numeric: true })) };
  },
  async leerlingen(klas, peildatum = new Date()) {
    const peil = ArvReken.ymd(peildatum);
    const velden = ["stamnummer", "naam", "emailadres", "telefoonnummer"].map((v) => `&velden=${v}`).join("");
    const r = await this.api(`/api/leerlingen/zoeken?q=**&top=300&skip=0&peildatum=${peil}&klassen=${encodeURIComponent(klas)}${velden}`);
    const items = this.lijst(r);
    if (!items) return null;
    return items.map((x) => ({
      id: String(x.id),
      roepnaam: x.roepnaam || x.voornaam || x.voorletters || "",
      naam: [x.roepnaam || x.voornaam || x.voorletters, x.tussenvoegsel, x.achternaam].filter(Boolean).join(" ") || x.volledigeNaam || x.naam || "",
      achternaam: x.achternaam || "",
      tussenvoegsel: x.tussenvoegsel || "",
      stam: String(x.code ?? x.stamnummer ?? ""),
      email: x.emailadres || x.email || "",
      tel: x.telefoonnummer || "",
      klas,
    }));
  },
  /* Registraties en rooster van één leerling in [van, tot] -> weken { "2026-W07": { l, on, ge, tl } } of null. */
  async weken(id, van, tot, opties) {
    const bereik = `begin=${ArvReken.ymd(van)}&einde=${ArvReken.ymd(tot)}`;
    const [v, a] = await Promise.all([this.api(`/api/m6/leerlingen/${id}/verantwoordingen?${bereik}`), this.api(`/api/leerlingen/${id}/afspraken?status=actief&${bereik}`)]);
    const regs = this.lijst(v), rooster = this.lijst(a);
    if (!regs || !rooster) return null;
    return ArvReken.perWeek(regs, rooster, van, tot, opties);
  },

  /* ---------- opslag ---------- */
  async instellingen() {
    const o = (await chrome.storage.local.get("arv:instellingen"))["arv:instellingen"] || {};
    return { ...ARV_STANDAARD, ...o, templates: Array.isArray(o.templates) && o.templates.length ? o.templates : ARV_TEMPLATES, slb: Object.fromEntries([...Object.entries(ARV_STANDAARD.slb).filter(([k]) => !ArvReken.slbVan(o.slb, k)), ...Object.entries(o.slb || {})]), periodes: Array.isArray(o.periodes) ? o.periodes : ARV_STANDAARD.periodes.map((p) => ({ ...p })) };
  },
  async bewaarInstellingen(s) { await chrome.storage.local.set({ "arv:instellingen": s }); },
  async data() {
    const d = (await chrome.storage.local.get("arv:data"))["arv:data"];
    return d && d.schooljaar === ArvReken.schooljaarLabel() ? d : { schooljaar: ArvReken.schooljaarLabel(), bijgewerkt: 0, studenten: {} };
  },
  async bewaarData(d) { await chrome.storage.local.set({ "arv:data": d }); },
  /* ---------- basisgegevens (zoals op het tabblad Basisgegevens en Ouders/verzorgers) ----------
   * -> { geboortedatum, tel, telefoons: [{label, nr}], email, ouders: [{naam, type, toestemming, email, tel}], opgehaald }
   * of null. Telefoon: Mobiel eerst, dan Tel 1, Tel 2. Geheime nummers worden overgeslagen. */
  async basis(id) {
    const [p, c, o] = [await this.api(`/api/leerlingen/${id}/personalia`), await this.api(`/api/leerlingen/${id}/contactgegevens`), await this.api(`/api/leerlingen/${id}/ouders`)];
    /* Alleen bewaren als alles gelukt is: anders zou een 18- een maand lang "geen ouders" houden. */
    if (p.status !== 200 || !p.json || c.status !== 200 || o.status !== 200) return null;
    const contact = (items) => {
      const tels = (items || []).filter((i) => i.type === "telefoonnummer" && i.telefoonnummer && !i.isGeheim).map((i) => ({ label: i.label || "", nr: i.telefoonnummer }));
      tels.sort((a, b) => (/mobiel/i.test(b.label) ? 1 : 0) - (/mobiel/i.test(a.label) ? 1 : 0));
      const mails = (items || []).filter((i) => i.type === "emailadres" && i.emailadres).map((i) => ({ label: i.label || "", adres: i.emailadres }));
      return { tels, mails };
    };
    const eigen = contact(this.lijst(c));
    const ouders = [];
    for (const x of this.lijst(o) || []) {
      const or = await this.api(`/api/ouders/${x.id}/contactgegevens`);
      if (or.status !== 200) return null;
      const oc = contact(this.lijst(or));
      ouders.push({
        id: String(x.id), naam: [x.voorletters, x.tussenvoegsel, x.achternaam].filter(Boolean).join(" "), type: x.verzorgerType || "Ouder",
        toestemming: !!x.heeftToestemming, email: oc.mails[0]?.adres || "", tel: oc.tels[0]?.nr || "",
      });
    }
    return {
      geboortedatum: String(p.json.geboortedatum || "").slice(0, 10), telefoons: eigen.tels, tel: eigen.tels[0]?.nr || "",
      email: (eigen.mails.find((m) => /school/i.test(m.label)) || eigen.mails[0])?.adres || "", ouders, opgehaald: Date.now(),
    };
  },

  /* Magister heeft geen wijzigingsdatum voor basisgegevens. Daarom: wijken telefoon of e-mail in de leerlingenlijst af
   * van de vorige keer, dan is er iets bewerkt -> basisgegevens als verouderd markeren (worden opnieuw opgehaald zodra
   * nodig) en "gewijzigd" onthouden. Bij de eerste keer (oud.tel nog onbekend) is er niets te vergelijken. */
  bewaarBasis(oud, l) {
    if (!oud) return {};
    const uit = { basis: oud.basis, gewijzigd: oud.gewijzigd };
    if (oud.tel !== undefined && (oud.tel !== l.tel || (oud.email || "") !== (l.email || ""))) {
      uit.gewijzigd = { op: Date.now(), wat: [oud.tel !== l.tel ? "telefoon" : null, (oud.email || "") !== (l.email || "") ? "e-mail" : null].filter(Boolean) };
      if (uit.basis) uit.basis = { ...uit.basis, verouderd: true };
    }
    if (!uit.basis) delete uit.basis;
    if (!uit.gewijzigd) delete uit.gewijzigd;
    return uit;
  },

  /* ---------- vandaag ----------
   * Per student alleen de registraties van vandaag (één verzoek per student). -> { ziek, ongemeld } (booleans) of null. */
  /* Wie is er vandaag ongemeld afwezig of ziek gemeld, in twee verzoeken in plaats van één per student:
   *  - ON: Aanwezigheid › Registraties (ongeoorloofde registraties van vandaag); telt alleen absent, niet te laat.
   *  - ziek: Aanwezigheid › Meldingen (ziekmeldingen van vandaag, zonder wie al beter gemeld is).
   * studenten: { id: { stam } } om ziekmeldingen (op stamnummer) aan onze studenten te koppelen.
   * -> { per: { id: { ongemeld, ziek } }, fout: { on?, ziek? } } */
  async vandaagLijsten(studenten) {
    const dag = ArvReken.ymd(new Date()), per = {}, fout = {};
    const zet = (id, k) => { (per[id] || (per[id] = { ongemeld: false, ziek: false }))[k] = true; };
    const r = await this.api(`/api/m6/verantwoordingen/ongeoorloofderegistraties?datum=${dag}`);
    const on = this.lijst(r);
    if (!on) fout.on = r.status || r.fout || "?";
    for (const it of on || []) {
      const absent = (it.afspraken || []).some((a) => (a.verantwoordingen || []).some((v) => String(v.reden?.type || "").toLowerCase() === "absent" && !v.reden?.isGeoorloofd));
      if (absent && studenten[String(it.id)]) zet(String(it.id), "ongemeld");
    }
    const z = await new Promise((klaar) => {
      const id = Math.random().toString(36).slice(2);
      const h = (e) => { if (e.source === window && e.data?.type === "arv:resultaat" && e.data.id === id) { window.removeEventListener("message", h); klaar(e.data); } };
      window.addEventListener("message", h);
      window.postMessage({ type: "arv:att", id, url: `https://attendance.magister.net/api/v2/absence-notices/today?roles=Docent,Mentor,Teamleider&date=${dag}` }, location.origin);
      setTimeout(() => { window.removeEventListener("message", h); klaar({ status: 0, fout: "time-out" }); }, 25000);
    });
    if (z.status !== 200 || !Array.isArray(z.json?.items)) fout.ziek = z.status || z.fout || "?";
    else {
      const opStam = new Map(Object.entries(studenten).map(([id, s]) => [String(s.stam || ""), id]));
      const nu = Date.now();
      for (const m of z.json.items) {
        if (m.attendanceTypeCode !== "ZK") continue;
        if (m.endDateTime && new Date(m.endDateTime).getTime() < nu) continue;   // al beter gemeld
        const id = opStam.get(String(m.student?.studentNumber ?? "")) || (studenten[String(m.student?.zenId)] ? String(m.student.zenId) : null);
        if (id) zet(id, "ziek");
      }
    }
    return { per, fout };
  },


  /* ---------- logboek ----------
   * Items van dit schooljaar met P1..P4 in de titel (bijv. "Aanwezigheid P1"); `p` = het periodenummer. */
  async logboekP(id) {
    const s = ArvReken.schooljaarStart(new Date()), e = new Date(s.getFullYear() + 1, 6, 31);
    const r = await this.api(`/api/leerlingen/${id}/lvs/logboekformulieren?begin=${ArvReken.ymd(s)}&einde=${ArvReken.ymd(e)}`);
    const items = this.lijst(r);
    if (!items) return null;
    return items.filter((i) => /\bP\s?[1-9]\b/i.test(i.omschrijving || "")).map((i) => ({
      id: i.id, p: Number((i.omschrijving.match(/\bP\s?([1-9])\b/i) || [])[1]), omschrijving: i.omschrijving || "", datum: i.aangemaaktOp || "", type: i.formulierType?.omschrijving || i.formulierType?.naam || "",
      wijzigen: (i.permissies || []).includes("wijzigen"),
    }));
  },
  /* Pasfoto als data-URL, of null. */
  async foto(id) {
    const r = await this.api(`/api/leerlingen/${id}/foto?redirect_type=body`);
    return r.status === 200 && r.dataUrl ? r.dataUrl : null;
  },
  /* Alle lessen in een periode met wat er geregistreerd is (rooster + verantwoordingen), voor het weekrooster.
   * -> [{ b, e (ISO-tekst), vak, uur, cat: OK|ON|GE|VR|TL, tl, redenen }] of null. */
  async lessenPeriode(id, van, tot, opties) {
    const bereik = `begin=${ArvReken.ymd(van)}&einde=${ArvReken.ymd(tot)}`;
    const v = await this.api(`/api/m6/leerlingen/${id}/verantwoordingen?${bereik}`);
    const a = await this.api(`/api/leerlingen/${id}/afspraken?status=actief&${bereik}`);
    const regs = this.lijst(v), rooster = this.lijst(a);
    if (!regs || !rooster) return null;
    const eind = new Date(tot); eind.setHours(23, 59, 59);
    return ArvReken.lessen(regs, rooster, van, eind, opties).map((l) => ({ ...l, b: l.b.toISOString(), e: (isNaN(l.e) ? l.b : l.e).toISOString() }));
  },
  /* Bewaarde gegevens van het studentvenster (foto, logboek, lessen per periode), zodat het meteen iets toont. */
  async studentCache(id) { return (await chrome.storage.local.get(`arv:st:${id}`))[`arv:st:${id}`] || null; },
  async bewaarStudentCache(id, c) { await chrome.storage.local.set({ [`arv:st:${id}`]: c }); },
  async wisStudentCaches() { const alles = await chrome.storage.local.get(null); await chrome.storage.local.remove(Object.keys(alles).filter((k) => k.startsWith("arv:st:"))); },
  async logboekItem(itemId) {
    const r = await this.api(`/api/leerlingen/lvs/logboekformulieren/${encodeURIComponent(itemId)}`);
    return r.status === 200 && r.json ? r.json : null;
  },
  /* Opslaan precies zoals het logboek van Magister zelf (afgekeken in de browser): PUT naar het item met alleen deze
   * velden; datums en waarden ongewijzigd terug zoals Magister ze gaf. */
  /* Zoals Magisters eigen mapper: "JJJJ-MM-DD" -> lokale middernacht -> ISO-tekst. */
  isoDag(v) {
    const m = String(v || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toISOString() : null;
  },
  /* Magister geeft keuzevelden terug als object ({ id, persoon }) maar wil bij opslaan alleen het id (zoals bij aanmaken). */
  waardenTerug(w) {
    return Object.fromEntries(Object.entries(w || {}).map(([k, v]) => [k, v && typeof v === "object" && !Array.isArray(v) && "id" in v ? v.id : v]));
  },
  async logboekOpslaan(item, { omschrijving, inhoud }) {
    const body = {
      aangemaaktOp: this.isoDag(item.aangemaaktOp), bovenliggendeId: item.bovenliggendeId ?? null, heeftPrioriteit: !!item.heeftPrioriteit,
      inhoud, isAfgerond: !!item.isAfgerond, moetOpOngelezenZetten: false, omschrijving, verlooptOp: this.isoDag(item.verlooptOp), waarden: this.waardenTerug(item.waarden),
    };
    return this._get(`/api/leerlingen/lvs/logboekformulieren/${encodeURIComponent(item.id)}`, 25000, body);
  },

  /* Nieuwe Notitie aanmaken, precies zoals het logboek van Magister zelf (afgekeken in de browser): POST naar het
   * logboek van de leerling (antwoord 204 zonder id), het nieuwe item opzoeken in de lijst, en dan de zichtbaarheid
   * zetten: alle rollen aan. -> { ok, id?, status, fout? } */
  async logboekNieuw(leerlingId, { omschrijving, inhoud }) {
    const vandaag = ArvReken.ymd(new Date());
    const body = {
      aangemaaktOp: this.isoDag(vandaag), bovenliggendeId: null, formuliertypeId: 7, heeftPrioriteit: false, inhoud,
      isAfgerond: false, omschrijving, verlooptOp: null, waarden: { idVeld1: null, bstVeld1: null, bVeld1: false },
    };
    const vooraf = await this.logboekAlle(leerlingId);
    if (!vooraf) return { ok: false, status: 0, fout: "logboek kon niet worden gelezen" };
    const voor = new Set(vooraf.map((i) => i.id));
    const r = await this._get(`/api/leerlingen/${encodeURIComponent(leerlingId)}/lvs/logboekformulieren`, 25000, body, "post");
    if (r.status < 200 || r.status >= 300) return { ok: false, status: r.status, fout: r.fout };
    const na = (await this.logboekAlle(leerlingId)) || [];
    const nieuw = na.filter((i) => !voor.has(i.id) && i.omschrijving === omschrijving).sort((a, b) => b.id - a.id)[0];
    if (!nieuw) return { ok: true, status: r.status, fout: "aangemaakt, maar niet teruggevonden om de zichtbaarheid te zetten" };
    /* Zichtbaarheid: alle rollen aan die Magister voor dit item aanbiedt (de lijst van .../toegangen). */
    const aanbod = this.lijst(await this.api(`/api/leerlingen/lvs/logboekformulieren/${nieuw.id}/toegangen`)) || [];
    const rollen = [...new Set(aanbod.map((x) => x.rol?.id).filter((id) => id != null))].map((id) => ({ id }));
    const t = rollen.length ? await this._get(`/api/leerlingen/lvs/logboekformulieren/${nieuw.id}/toegangen`, 25000, { rollen }) : { status: 0 };
    const let_op = [];
    if (t.status < 200 || t.status >= 300) let_op.push(`zichtbaarheid niet gezet (status ${t.status})`);
    if (nieuw.aangemaaktOp && String(nieuw.aangemaaktOp).slice(0, 10) !== vandaag) let_op.push(`datum staat op ${String(nieuw.aangemaaktOp).slice(0, 10)} in plaats van vandaag`);
    return { ok: true, id: nieuw.id, status: r.status, fout: let_op.join("; ") || null };
  },
  async logboekAlle(id) {
    const s = ArvReken.schooljaarStart(new Date()), e = new Date(s.getFullYear() + 1, 6, 31);
    return this.lijst(await this.api(`/api/leerlingen/${id}/lvs/logboekformulieren?begin=${ArvReken.ymd(s)}&einde=${ArvReken.ymd(e)}`));
  },

  async wis() { await chrome.storage.local.remove("arv:data"); await this.wisStudentCaches(); },

  /* ---------- alles ophalen ----------
   * Eerst de leerlingen van de gekozen klassen, dan per leerling de registraties. Wie al eerder is opgehaald, krijgt
   * alleen de laatste twee weken opnieuw (registraties worden achteraf nog aangepast); met alles: true het hele
   * schooljaar. voortgang(tekst, fractie); stop() -> true om af te breken. Geeft de bijgewerkte data terug. */
  /* ---------- slim ophalen ----------
   * Per student staat bij wanneer zijn weken het laatst zijn opgehaald (weekOpgehaald). Vernieuwen haalt alleen
   * studenten op die ouder zijn dan VERS_UUR; op de achtergrond ververst de extensie rustig de oudste student als
   * er niets anders gebeurt, zodat Vernieuwen meestal bijna niets meer te doen heeft. */
  VERS_UUR: 4,
  isVers(s) { return !!s?.weekOpgehaald && Date.now() - s.weekOpgehaald < this.VERS_UUR * 3600e3; },
  _ophalen: false, _achter: false, _mislukt: {},
  /* Weken van één student bijwerken in data (vanaf twee weken vóór de vorige keer, of alles). -> true/false */
  async studentWeken(data, l, inst, alles = false) {
    const nu = new Date(), sj = ArvReken.schooljaarStart(nu);
    const oud = data.studenten[l.id];
    const herhaal = !alles && oud && oud.tot;
    /* Opnieuw vanaf de maandag twee weken vóór de vorige keer, zodat een week nooit half wordt vervangen. */
    let van = sj;
    if (herhaal) { const m = new Date(new Date(oud.tot).getTime() - 14 * 864e5); m.setHours(0, 0, 0, 0); m.setDate(m.getDate() - ((m.getDay() + 6) % 7)); van = m < sj ? sj : m; }
    const weken = await this.weken(l.id, van, nu, { teLaat: inst.teLaat });
    if (!weken) { if (oud) Object.assign(oud, this.bewaarBasis(oud, l), l); return false; }
    const vanWeek = ArvReken.isoWeek(van).sleutel;
    const basis = herhaal ? Object.fromEntries(Object.entries(oud.weken || {}).filter(([k]) => k < vanWeek)) : {};
    data.studenten[l.id] = { ...this.bewaarBasis(oud, l), ...l, weken: { ...basis, ...weken }, tot: ArvReken.ymd(nu), weekOpgehaald: Date.now() };
    return true;
  },
  async ophalen(inst, { voortgang = () => {}, stop = () => false, alles = false } = {}) {
    /* Loopt er net een stap op de achtergrond, dan die eerst afmaken. */
    while (this._achter) await new Promise((ok) => setTimeout(ok, 150));
    this._ophalen = true;
    try {
      const data = await this.data();
      const klassen = Object.keys(inst.klassen || {});
      const fouten = [];
      const lijst = [];
      for (const [i, klas] of klassen.entries()) {
        if (stop()) break;
        voortgang(`Leerlingen van ${klas} ophalen (${i + 1}/${klassen.length})`, 0);
        const ll = await this.leerlingen(klas);
        if (!ll) { fouten.push(`Leerlingen van ${klas} niet gevonden`); continue; }
        lijst.push(...ll);
      }
      const welKlas = new Set(lijst.map((l) => l.id));
      for (const id of Object.keys(data.studenten)) if (!welKlas.has(id) && !stop()) delete data.studenten[id];

      /* Wie de afgelopen uren al is opgehaald (ook op de achtergrond) wordt overgeslagen; alleen naam en klas bijwerken. */
      const nodig = lijst.filter((l) => alles || !this.isVers(data.studenten[l.id]));
      for (const l of lijst) if (!nodig.includes(l)) { const oud = data.studenten[l.id]; Object.assign(oud, this.bewaarBasis(oud, l), l); }
      let klaar = 0;
      await this.samen(nodig, async (l) => {
        const ok = await this.studentWeken(data, l, inst, alles);
        klaar++;
        voortgang(`Registraties ophalen: ${klaar}/${nodig.length}${lijst.length > nodig.length ? ` (${lijst.length - nodig.length} waren al actueel)` : ""}`, klaar / Math.max(1, nodig.length));
        if (!ok) fouten.push(`${l.naam}: registraties niet opgehaald`);
      }, { stop });
      data.bijgewerkt = Date.now();
      await this.bewaarData(data);
      return { data, fouten, afgebroken: stop(), overgeslagen: lijst.length - nodig.length, opgehaald: nodig.length };
    } finally { this._ophalen = false; }
  },
  /* Eén stap op de achtergrond: de student die het langst niet is opgehaald (en niet vers is). -> student of null */
  /*   id: juist deze student (bv. net geopend), anders de oudste. */
  async achtergrondStap(inst, id = null) {
    if (this._ophalen || this._achter || !Object.keys(inst?.klassen || {}).length) return null;
    this._achter = true;
    try {
      const data = await this.data(), nu = Date.now();
      const kandidaat = id != null ? (this.isVers(data.studenten[id]) ? null : data.studenten[id]) : Object.values(data.studenten)
        .filter((s) => !this.isVers(s) && !(nu - (this._mislukt[s.id] || 0) < 30 * 60e3))
        .sort((a, b) => (a.weekOpgehaald || 0) - (b.weekOpgehaald || 0))[0];
      if (!kandidaat) return null;
      const ok = await this.studentWeken(data, kandidaat, inst);
      if (!ok) { this._mislukt[kandidaat.id] = nu; return null; }
      /* Opnieuw lezen en alleen deze student terugzetten, zodat niets anders wordt overschreven. */
      const vers = await this.data();
      if (!vers.studenten[kandidaat.id]) return null;
      vers.studenten[kandidaat.id] = data.studenten[kandidaat.id];
      await this.bewaarData(vers);
      return vers.studenten[kandidaat.id];
    } finally { this._achter = false; }
  },
  /* ---------- lesregistratie: is de aanwezigheid van een les geregistreerd? ----------
   * Het rooster van een docent (/api/medewerkers/{id}/afspraken) heeft per les verantwoordOp: het moment van
   * registreren, leeg als dat nog niet is gebeurd. Welke docenten: uit het rooster van twee studenten per klas.
   * Alleen lessen die al voorbij zijn en waarin een van de gekozen klassen zit.
   * -> { docenten: { id: {id, code, naam} }, lessen: [{id, begin, einde, vak, klassen, docenten, geregistreerd}], fouten } */
  async lesRegistraties({ klassen, studenten, van, tot, voortgang = () => {}, stop = () => false }) {
    const bereik = `begin=${ArvReken.ymd(van)}&einde=${ArvReken.ymd(tot)}`, nu = new Date();
    const kl = klassen.map((k) => k.toLowerCase());
    const mijnKlassen = (codes) => [...new Set(codes.map((c) => String(c || "").trim()).filter((c) => c && kl.some((k) => c.toLowerCase() === k || c.toLowerCase().includes(k))))];
    const fouten = [], docenten = {};
    const steekproef = [];
    for (const k of klassen) steekproef.push(...studenten.filter((s) => s.klas === k).slice(0, 2));
    for (const [i, s] of steekproef.entries()) {
      if (stop()) break;
      voortgang(`Docenten zoeken (${i + 1}/${steekproef.length})`, (i / steekproef.length) * 0.3);
      const l = this.lijst(await this.api(`/api/leerlingen/${s.id}/afspraken?status=actief&${bereik}`));
      if (!l) { fouten.push(`rooster van ${s.naam}`); continue; }
      for (const a of l) for (const d of a.deelnames || []) if (d.type === "medewerker" && !docenten[d.id])
        docenten[d.id] = { id: d.id, code: d.code || "", naam: [d.roepnaam || d.voorletters, d.tussenvoegsel, d.achternaam].filter(Boolean).join(" ") };
    }
    const lessen = new Map(), lijstD = Object.values(docenten);
    for (const [i, d] of lijstD.entries()) {
      if (stop()) break;
      voortgang(`Lessen van ${d.naam || d.code} (${i + 1}/${lijstD.length})`, 0.3 + (i / lijstD.length) * 0.7);
      let r = await this.api(`/api/medewerkers/${d.id}/afspraken?status=actief&${bereik}`);
      if (r.status !== 200) r = await this.api(`/api/medewerkers/${d.id}/afspraken?${bereik}`);
      const l = this.lijst(r);
      if (!l) { fouten.push(`rooster van ${d.naam || d.code} (status ${r.status})`); continue; }
      for (const a of l) {
        if (a.type !== "les" || !(new Date(a.einde) < nu)) continue;
        const groepen = (a.deelnames || []).filter((x) => x.type === "groep").map((x) => x.code);
        const uitOnderwerp = String(a.onderwerp || "").split(" - ").pop().split(",");
        const k = mijnKlassen(groepen.length ? groepen : uitOnderwerp);
        if (!k.length) continue;
        const al = lessen.get(a.id);
        if (al) { if (!al.docenten.includes(d.id)) al.docenten.push(d.id); al.geregistreerd = al.geregistreerd || !!a.verantwoordOp; continue; }
        lessen.set(a.id, { id: a.id, begin: a.begin, einde: a.einde, uur: a.lesuur?.begin ?? null, uurE: a.lesuur?.einde ?? null, vak: a.vakken?.[0]?.code || String(a.onderwerp || "").split(" - ")[0], klassen: k, docenten: [d.id], geregistreerd: !!a.verantwoordOp });
      }
    }
    return { docenten, lessen: [...lessen.values()], fouten, afgebroken: stop() };
  },
  /* Hoeveel van de opgeslagen studenten zijn actueel. */
  actueel(data) { const a = Object.values(data?.studenten || {}); return { vers: a.filter((s) => this.isVers(s)).length, totaal: a.length }; },
};
