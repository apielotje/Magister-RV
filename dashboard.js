/* Aanwezigheid RV: het dashboard boven op Magister (in een shadow root, zodat Magisters opmaak er niet bij kan).
 *   - aandachtslijst per leerjaar (laatste week, trend ON/GE)
 *   - grafiek van het verzuim per week, per leerjaar (of klas), met de normlijnen
 *   - studentenlijst met ✉: kies een template en open de mail in Outlook */
var ArvDash = {
  KLEUREN: { RV1: "#2563eb", RV2: "#059669", RV3: "#d97706", RV4: "#7c3aed" },
  EXTRA: ["#db2777", "#0891b2", "#65a30d", "#dc2626", "#4f46e5", "#0d9488", "#ca8a04", "#9333ea"],
  NORMKLEUR: { on: "#b91c1c", ge: "#a16207", tot: "#334155" },

  host: null, root: null, inst: null, data: null,
  ui: { metrieken: new Set(["on", "ge"]), klassen: null, perKlas: false, pagina: "overzicht", bereik: null, zoek: "", alleenBoven: false, sorteer: "tot", omlaag: true },
  bezig: false, stopVraag: false,

  esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); },
  h(tag, attrs = {}, kinderen = []) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (k === "class") n.className = v;
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(kinderen)) if (c != null) n.append(typeof c === "string" ? document.createTextNode(c) : c);
    return n;
  },
  $(sel) { return this.root.querySelector(sel); },

  /* ---------- printbare export (PDF via het printvenster van de browser) ----------
   * Kopie van de huidige pagina met de ingestelde filters, zonder knoppen en invoervelden, in een eigen venster. */
  exporteerPdf() {
    const inhoud = this.$("#inhoud");
    if (!inhoud) return;
    const kopie = inhoud.cloneNode(true);
    kopie.removeAttribute("id");
    kopie.querySelectorAll("button.mail, .mail-kol, input, .rij-knoppen > button, .kaart-kop > .schakel, [hidden]").forEach((n) => n.remove());
    kopie.querySelectorAll("button").forEach((b) => b.replaceWith(document.createTextNode(b.textContent)));
    const klassen = this.ui.klassen ? [...this.ui.klassen].sort((a, b) => a.localeCompare(b, "nl", { numeric: true })).join(", ") : "alle klassen";
    const filters = [
      `Klassen: ${klassen}`,
      this.isBellen() ? null : `Periode: ${this.$('#periode-knoppen .pil[aria-pressed="true"]')?.textContent || this.$("#bereik-tekst")?.textContent || ""}`,
      this.ui.zoek?.trim() ? `Zoekterm: "${this.ui.zoek.trim()}"` : null,
      this.ui.alleenBoven ? "Alleen studenten boven de norm" : null,
    ].filter(Boolean);
    const titel = `${this.$("#titel")?.textContent || "Aanwezigheid RV"} – ${new Date().toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" })}`;
    const w = window.open("", "_blank", "width=1100,height=800");
    if (!w) return alert("Het printvenster werd geblokkeerd. Sta pop-ups toe voor Magister en probeer opnieuw.");
    const d = w.document;
    d.open(); d.write("<!DOCTYPE html><html lang=\"nl\"><head><meta charset=\"utf-8\"></head><body></body></html>"); d.close();
    d.title = titel;
    const css = d.createElement("link");
    css.rel = "stylesheet"; css.href = chrome.runtime.getURL("dashboard.css");
    const extra = d.createElement("style");
    extra.textContent = `
      @page { size: A4 landscape; margin: 12mm; }
      html, body { height: auto !important; }
      .scherm, .scherm * { max-height: none !important; }
      .scherm .grafiek svg { max-width: 100%; height: auto; }
      @media print { .scherm .kaart { break-inside: auto; } .scherm { margin: 0 !important; } }
      body { margin: 0; }
      .scherm { position: static !important; inset: auto; overflow: visible; background: #fff; box-shadow: none; }
      .print-kop { padding: 0 0 10px; border-bottom: 1px solid #cbd5e1; margin-bottom: 12px; }
      .print-kop h1 { margin: 0 0 4px; font-size: 20px; }
      .print-kop ul { margin: 0; padding-left: 18px; color: #475569; font-size: 12px; }
      main { padding: 0 !important; }
      .kaart { break-inside: avoid; box-shadow: none !important; border: 1px solid #e2e8f0; }
      .tabel-doos { overflow: visible !important; max-height: none !important; }
      table { page-break-inside: auto; } tr { break-inside: avoid; } thead { display: table-header-group; }
      th { position: static !important; }
      .print-keuze { position: sticky; top: 0; z-index: 9; display: flex; flex-wrap: wrap; gap: 8px 18px; align-items: center; padding: 10px 16px; background: #0f172a; color: #fff; font: 14px system-ui, sans-serif; }
      .print-keuze button { margin-left: auto; padding: 6px 14px; border: 0; border-radius: 6px; background: #fff; color: #0f172a; font-weight: 700; cursor: pointer; }
      @media print { .print-keuze { display: none; } }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`;
    d.head.append(css, extra);
    const kop = d.createElement("div");
    kop.className = "print-kop";
    kop.innerHTML = "<h1></h1><ul></ul>";
    kop.querySelector("h1").textContent = titel;
    for (const f of filters) { const li = d.createElement("li"); li.textContent = f; kop.querySelector("ul").append(li); }
    const scherm = d.createElement("div");
    scherm.className = "scherm";
    scherm.append(kop, d.importNode(kopie, true));
    /* Keuzebalk (niet zichtbaar in de print): per onderdeel aan/uit, daarna zelf afdrukken. */
    const balk = d.createElement("div");
    balk.className = "print-keuze";
    const tekst = d.createElement("b"); tekst.textContent = "Wat wil je in de PDF?";
    balk.append(tekst);
    scherm.querySelectorAll("section.kaart").forEach((k, i) => {
      const label = d.createElement("label"), vink = d.createElement("input");
      vink.type = "checkbox"; vink.checked = k.id !== "studenten-kaart";
      const zet = () => { k.style.display = vink.checked ? "" : "none"; };
      vink.onchange = zet; zet();
      label.append(vink, " ", k.querySelector("h2")?.textContent || `Onderdeel ${i + 1}`);
      balk.append(label);
    });
    const knop = d.createElement("button");
    knop.textContent = "⎙ Afdrukken / opslaan als PDF";
    /* Passend maken: meet de inhoud op paginabreedte en verklein (zoom) tot alles op één A4 liggend past
     * (bruikbaar ≈ 273 × 186 mm na de marges = 1032 × 703 px). */
    const pasLabel = d.createElement("label"), pas = d.createElement("input");
    pas.type = "checkbox"; pas.checked = true;
    pasLabel.append(pas, " op 1 A4 passen");
    /* A4 liggend min 12 mm marge = 273 × 186 mm ≈ 1032 × 703 px; we mikken op 92% daarvan als veiligheidsmarge
     * (afronding, kop/voet van Chrome, lettertypen die in print net anders vallen). */
    const PB = 1032 * 0.92, PH = 703 * 0.92;
    const passend = () => {
      scherm.style.zoom = ""; scherm.style.width = "";
      if (!pas.checked) return;
      let z = 1;
      for (let i = 0; i < 4; i++) {           // breedte en hoogte beïnvloeden elkaar: een paar keer bijstellen
        scherm.style.width = `${PB / z}px`;
        const h = scherm.getBoundingClientRect().height;
        const nieuw = Math.min(1, PH / h, z);
        if (Math.abs(nieuw - z) < 0.005) break;
        z = nieuw;
      }
      scherm.style.width = `${PB / z}px`;
      scherm.style.zoom = String(Math.floor(z * 100) / 100);
    };
    w.addEventListener("beforeprint", passend);
    w.addEventListener("afterprint", () => { scherm.style.zoom = ""; scherm.style.width = ""; });
    knop.onclick = () => { passend(); w.requestAnimationFrame(() => w.requestAnimationFrame(() => { w.focus(); w.print(); })); };
    balk.append(pasLabel, knop);
    d.body.append(balk, scherm);
  },

  /* ---------- Excel-export (CSV met ; en decimale komma, opent direct in Nederlandse Excel) ---------- */
  exporteerExcel() {
    const st = this.studenten(), w = this.sjWeken();
    const pers = (this.inst.periodes || []).map((p) => ({ naam: p.naam, r: this.periodeIndex(p) })).filter((p) => p.r);
    const tot = [0, this.huidigeWeekIndex()];
    const aanw = (s, [a, b]) => ArvReken.pct(ArvReken.som(w.slice(a, b + 1).map((k) => s.weken?.[k]))).aanwezig;
    /* Tussenvoegsel: uit Magister, of anders afleiden uit de volledige naam (roepnaam … achternaam). */
    const delen = (s) => {
      const voor = s.roepnaam || "", ach = s.achternaam || "";
      let tv = s.tussenvoegsel || "";
      if (!tv && voor && ach && s.naam.startsWith(voor) && s.naam.endsWith(ach)) tv = s.naam.slice(voor.length, s.naam.length - ach.length).trim();
      return [voor || s.naam, tv, ach];
    };
    const getal = (v) => (v == null ? "" : String(v).replace(".", ","));
    const cel = (v) => { const t = String(v ?? ""); return /[;"\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
    const kop = ["Voornaam", "Tussenvoegsel", "Achternaam", "Klas", ...pers.map((p) => `Aanwezigheid % ${p.naam}`), "Aanwezigheid % Totaal gem."];
    const rijen = [...st].sort((a, b) => a.klas.localeCompare(b.klas, "nl", { numeric: true }) || (a.achternaam || a.naam).localeCompare(b.achternaam || b.naam, "nl"))
      .map((s) => [...delen(s), s.klas, ...pers.map((p) => getal(aanw(s, p.r))), getal(aanw(s, tot))]);
    const csv = "\ufeff" + [kop, ...rijen].map((r) => r.map(cel).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `Aanwezigheid RV studenten ${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },

  /* ---------- openen en sluiten ---------- */
  async open() {
    if (!this.host) {
      this.host = document.createElement("div");
      this.host.id = "arv-host";
      this.root = this.host.attachShadow({ mode: "open" });
      this.root.append(this.h("link", { rel: "stylesheet", href: chrome.runtime.getURL("dashboard.css") }));
      this.root.append(this.h("div", { class: "scherm" }, [
        this.h("header", { class: "kop" }, [
          this.h("div", { class: "kop-rij" }, [
            this.h("div", {}, [this.h("h1", { id: "titel", text: "Dashboard" }), this.h("div", { class: "sub", id: "sub" })]),
            this.h("div", { class: "knoppen" }, [
              this.h("button", { class: "knop", id: "ververs", onclick: () => this.vernieuw(), text: "↻ Vernieuwen" }),
              this.h("button", { class: "knop", onclick: () => this.exporteerExcel(), text: "⤓ Excel", title: "Studenten van de gekozen klassen naar Excel: naam, klas en aanwezigheid per periode en totaal" }),
              this.h("button", { class: "knop", onclick: () => this.exporteerPdf(), text: "⎙ PDF", title: "Printbare export van deze pagina met de huidige filters (kies 'Opslaan als PDF')" }),
              this.h("button", { class: "knop", onclick: () => this.instellingenOpenen(), text: "⚙ Instellingen" }),
            ]),
          ]),
          this.h("div", { class: "bereik", id: "bereik", hidden: true }),
        ]),
        this.h("div", { class: "voortgang", id: "voortgang", hidden: true }, [this.h("div", { class: "balk" }, [this.h("i")]), this.h("span"), this.h("button", { class: "link", text: "Stoppen", onclick: () => { this.stopVraag = true; } })]),
        this.h("main", { id: "inhoud" }),
      ]));
      this.root.append(this.h("div", { class: "modal-laag", id: "laag", hidden: true, onclick: (e) => { if (e.target.id === "laag") this.sluitModal(); } }));
      /* Tweede laag boven het studentvenster (logboek, mail), zodat de student open blijft. */
      this.root.append(this.h("div", { class: "modal-laag boven", id: "laag2", hidden: true, onclick: (e) => { if (e.target.id === "laag2") this.terugNaarStudent(); } }));
      document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape" || !this.host?.isConnected) return;
        if (!this.$("#laag2").hidden) this.terugNaarStudent(); else if (!this.$("#laag").hidden) this.sluitModal();
      });
      window.addEventListener("resize", () => { if (this.host?.isConnected) { this.plaats(); this.tekenGrafiek(); } });
    }
    this.verbergTerug();
    this.plaats();
    if (!this._ro) { this._ro = new ResizeObserver(() => this.host?.isConnected && this.plaats()); const m = document.querySelector(".menu-host"); if (m) this._ro.observe(m); }
    document.documentElement.append(this.host);
    document.documentElement.classList.add("arv-open");
    this.inst = await ArvMagister.instellingen();
    await this.laadUi();
    if (this._paginaVraag) { this.ui.pagina = this._paginaVraag; this._paginaVraag = null; this.bewaarUi(); }
    this.markeerMenu();
    /* Vraagt Magister om rust, dan dat in de voortgangsbalk zeggen in plaats van stil te staan. */
    ArvMagister.bijWachten = (sec) => {
      const vg = this.$("#voortgang");
      if (vg && !vg.hidden) vg.querySelector("span").textContent = `Even wachten (${sec} s): Magister vraagt om rustiger aan te doen…`;
    };
    this.data = await ArvMagister.data();
    chrome.storage.local.remove("arv:vorig");
    this.teken();
    if (!Object.keys(this.inst.klassen).length) this.instellingenOpenen(true);
    else if (!this.data.bijgewerkt || Date.now() - this.data.bijgewerkt > 3600e3) this.vernieuw({ auto: true });   // altijd de aanwezigheid, ook als Lessen open staat
  },
  sluit() { if (!this.host?.isConnected) return; this.stopVraag = true; this.sluitModal(); this.host.remove(); document.documentElement.classList.remove("arv-open"); this.markeerMenu(); },
  wissel() { this.host?.isConnected ? this.sluit() : this.open(); },
  /* Vanuit het menu: Aanwezigheid (overzicht) of Bellen. */
  async openPagina(pagina) {
    if (this.host?.isConnected) {
      if (this.ui.pagina === pagina) return;
      this.ui.pagina = pagina; this.bewaarUi(); this.sluitModal(); this.teken(); this.markeerMenu(); return;
    }
    this._paginaVraag = pagina;
    await this.open();
  },
  /* Het venster begint rechts van Magisters menu, zodat dat menu in beeld blijft. */
  plaats() {
    if (!this.host) return;
    const menu = document.querySelector(".menu-host") || document.querySelector("ul.main-menu")?.closest("nav, aside") || document.querySelector("ul.main-menu");
    const r = menu?.getBoundingClientRect(), links = r && r.width > 0 && r.width < window.innerWidth / 2 ? Math.round(r.right) : 0;
    this.host.style.setProperty("--arv-links", `${links}px`);
  },
  /* Ons menu-item als actief tonen zolang het venster open is. */
  markeerMenu() {
    const open = !!this.host?.isConnected;
    for (const [id, p] of [["arv-menu-aanwezigheid", "overzicht"], ["arv-menu-lessen", "lessen"], ["arv-menu-bellen", "bellen"]]) document.getElementById(id)?.classList.toggle("arv-actief", open && this.ui.pagina === p);
    document.documentElement.classList.toggle("arv-open", open);
  },

  /* ---------- op de achtergrond bijwerken ----------
   * Elke 8 seconden één student (twee verzoeken aan Magister), maar alleen als het rustig is: geen eigen ophaalactie
   * bezig en 15 seconden geen muis of toets. In een tabblad op de achtergrond remt Chrome dit zelf af. */
  achtergrondStart() {
    if (this._achterTimer) return;
    let laatsteActie = Date.now();
    for (const t of ["mousemove", "keydown", "mousedown", "wheel", "touchstart"]) window.addEventListener(t, () => { laatsteActie = Date.now(); }, { passive: true, capture: true });
    this._achterTimer = setInterval(async () => {
      if (this.bezig || Date.now() - laatsteActie < 15000) return;
      const inst = this.inst || (this.inst = await ArvMagister.instellingen());
      this.achterVerwerk(await ArvMagister.achtergrondStap(inst));
    }, 8000);
  },
  /* Een op de achtergrond bijgewerkte student in het eigen geheugen zetten. */
  achterVerwerk(st) {
      if (!st) return;
      if (this.data?.studenten && this.data.studenten[st.id]) {
        /* Eigen geheugen bijwerken (basisgegevens die hier al stonden blijven), en hooguit elke 30 s opnieuw tekenen. */
        this.data.studenten[st.id] = { ...st, basis: this.data.studenten[st.id].basis || st.basis };
        if (this.host?.isConnected && Date.now() - (this._achterGetekend || 0) > 30000) { this._achterGetekend = Date.now(); this.tekenSub(); if (!this.isBellen()) this.planInhoud(); }
        else if (this.host?.isConnected) this.tekenSub();
      }
  },

  /* ---------- naar Magister en terug ---------- */
  /* Naar de Basisgegevens van de student in Magister, met hetzelfde adres als Magister zelf gebruikt:
   *   #/contactdetails/Teamleider/leerling/{id}/naw//?innerUrl=/basisgegevens/leerling/{id}/Teamleider/344/algemeen
   * (innerUrl twee keer gecodeerd). Rol en het getal 344 komen uit jouw eigen Magister-adres. */
  MAGISTER_ROL: "Teamleider", MAGISTER_PROFIEL: "344",
  naarMagister(s) {
    const terug = { pagina: this.ui.pagina, studentId: s.id, naam: s.naam };
    const id = encodeURIComponent(s.id), rol = this.MAGISTER_ROL;
    const binnen = encodeURIComponent(encodeURIComponent(`/basisgegevens/leerling/${id}/${rol}/${this.MAGISTER_PROFIEL}/algemeen`));
    this.sluit();
    location.hash = `#/contactdetails/${rol}/leerling/${id}/naw//?innerUrl=${binnen}`;
    this.toonTerug(terug);
  },
  /* Terug naar ons venster: een extra kruimel in Magisters eigen kruimelpad (Home › Aanwezigheid › Leerlingen › …).
   * Magisters onderdelen bestaan alleen in de pagina zelf, dus brug.js zet de kruimel neer en meldt de klik.
   * Vindt brug.js geen kruimelpad, dan komt er een los balkje bovenaan. */
  toonTerug(terug) {
    this.verbergTerug();
    this._terug = terug;
    const tekst = this.paginaNaam(terug.pagina);
    if (!this._kruimelLuister) {
      this._kruimelLuister = true;
      window.addEventListener("message", (e) => {
        if (e.source !== window || !this._terug) return;
        if (e.data?.type === "arv:kruimel-klik") this.terugNaarVenster();
        else if (e.data?.type === "arv:kruimel-geen") this.losBalkje();
      });
    }
    window.postMessage({ type: "arv:kruimel", tekst }, location.origin);
  },
  async terugNaarVenster() {
    const terug = this._terug; if (!terug) return;
    this.verbergTerug();
    await this.openPagina(terug.pagina);
    const st = this.data?.studenten?.[terug.studentId];
    if (st) this.studentOpenen(st);
  },
  losBalkje() {
    const terug = this._terug; if (!terug || document.getElementById("arv-terug")) return;
    const balk = document.createElement("div");
    balk.id = "arv-terug";
    const plek = () => { const m = document.querySelector(".menu-host")?.getBoundingClientRect(); balk.style.left = `${Math.round((m && m.width < window.innerWidth / 2 ? m.right : 0) + 16)}px`; };
    const naar = document.createElement("button");
    naar.type = "button"; naar.className = "arv-kruimel";
    naar.textContent = `← ${this.paginaNaam(terug.pagina)}`;
    naar.addEventListener("click", () => this.terugNaarVenster());
    const naam = document.createElement("span");
    naam.textContent = ` › ${terug.naam}`;
    const weg = document.createElement("button");
    weg.type = "button"; weg.className = "arv-kruimel-weg"; weg.title = "Verbergen"; weg.textContent = "×";
    weg.addEventListener("click", () => this.verbergTerug());
    balk.append(naar, naam, weg);
    document.body.append(balk); plek();
    this._terugPlek = plek; window.addEventListener("resize", plek);
  },
  verbergTerug() {
    if (this._terug) window.postMessage({ type: "arv:kruimel-weg" }, location.origin);
    this._terug = null;
    document.getElementById("arv-terug")?.remove(); if (this._terugPlek) window.removeEventListener("resize", this._terugPlek); this._terugPlek = null;
  },

  /* ---------- ophalen ---------- */
  async vernieuw({ alles = false, auto = false } = {}) {
    if (this.bezig) return;
    if (this.ui.pagina === "lessen" && !alles && !auto) return this.lessenOphalen();
    if (!Object.keys(this.inst.klassen).length) return this.instellingenOpenen(true);
    this.bezig = true; this.stopVraag = false;
    const vg = this.$("#voortgang"), balk = vg.querySelector("i"), tekst = vg.querySelector("span");
    vg.hidden = false; this.$("#ververs").disabled = true;
    try {
      const r = await ArvMagister.ophalen(this.inst, { alles, stop: () => this.stopVraag, voortgang: (t, f) => { tekst.textContent = t; balk.style.width = `${Math.round(f * 100)}%`; } });
      this.data = r.data;
      if (r.fouten.length) this.melding(`${r.fouten.length} keer lukte het ophalen niet (bijv. ${r.fouten[0]}). Ben je ingelogd en heb je rechten op deze klassen?`, "fout");
      else if (r.afgebroken) this.melding("Gestopt: wat al binnen was, staat erin.");
      else if (r.overgeslagen && !r.opgehaald) this.toast("Alles was al actueel.");
      else if (r.overgeslagen) this.toast(`${r.opgehaald} studenten bijgewerkt, ${r.overgeslagen} waren al actueel.`);
    } catch (e) {
      console.error("[Aanwezigheid RV]", e);
      this.melding("Ophalen mislukt: " + e.message, "fout");
    } finally {
      this.bezig = false; vg.hidden = true; this.$("#ververs").disabled = false;
      this.teken();
    }
  },
  /* Regel voor een nieuwe logboekaantekening: "11-12 ZK" (kolom GE bij Bellen), "11-12 ON" (kolom ON), elders alleen de datum. */
  lbRegel() {
    const d = new Date(), code = this.isBellen() ? this._belCode : null;
    return `${d.getDate()}-${d.getMonth() + 1}${code ? " " + code : ""} `;
  },
  /* Cursor aan het eind van een tekstvak of opmaak-editor zetten. */
  cursorAchteraan(el) {
    setTimeout(() => {
      el.focus();
      /* Aan het eind van de laatste regel waar tekst staat (lege regels aan het eind tellen niet; een spatie na "ZK" blijft staan). */
      if (el.tagName === "TEXTAREA") { const n = el.value.replace(/(\r?\n[ \t]*)+$/, "").length; el.selectionStart = el.selectionEnd = n; el.scrollTop = el.scrollHeight; return; }
      const sel = this.root.getSelection ? this.root.getSelection() : window.getSelection(), r = document.createRange();
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let laatste = null; for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.trim()) laatste = n;
      if (laatste) { const i = laatste.nodeValue.replace(/\r?\n\s*$/, "").length; r.setStart(laatste, i); r.collapse(true); }
      else { r.selectNodeContents(el); r.collapse(false); }
      sel.removeAllRanges(); sel.addRange(r);
      el.scrollTop = el.scrollHeight;
    }, 80);
  },
  /* Korte bevestiging rechtsonder die vanzelf verdwijnt. */
  toast(tekst) {
    const t = this.h("div", { class: "toast", text: tekst });
    this.root.append(t);
    requestAnimationFrame(() => t.classList.add("zichtbaar"));
    setTimeout(() => { t.classList.remove("zichtbaar"); setTimeout(() => t.remove(), 300); }, 3000);
  },
  melding(tekst, soort = "info") {
    const m = this.h("div", { class: `melding ${soort}`, text: tekst });
    this.$("#inhoud").prepend(m);
    setTimeout(() => m.remove(), 9000);
  },

  /* ---------- afgeleide gegevens ---------- */
  alleStudenten() { return Object.values(this.data?.studenten || {}); },
  /* Alleen de studenten van de klassen die bovenin gekozen zijn (ui.klassen null = alle). */
  studenten() { const k = this.ui.klassen, a = this.alleStudenten(); return k ? a.filter((s) => k.has(s.klas)) : a; },
  alleKlassen() {
    const lj = (k) => this.inst.klassen[k] || "~";
    return [...new Set(this.alleStudenten().map((s) => s.klas))].sort((a, b) => lj(a).localeCompare(lj(b), "nl", { numeric: true }) || a.localeCompare(b, "nl", { numeric: true }));
  },
  leerjaarVan(st) { return this.inst.klassen[st.klas] || ""; },
  groepVan(st) { return this.ui.perKlas ? (this.inst.klassen[st.klas] ? st.klas : "") : this.leerjaarVan(st); },
  alleGroepen() {
    const g = new Set(this.studenten().map((s) => this.groepVan(s)).filter(Boolean));
    return [...g].sort((a, b) => a.localeCompare(b, "nl", { numeric: true }));
  },
  kleurVan(groep) {
    if (this.KLEUREN[groep]) return this.KLEUREN[groep];
    if (this.ui.perKlas) {
      /* Klassen van hetzelfde leerjaar: zelfde tint, iets lichter of donkerder per klas. */
      const lj = this.inst.klassen[groep], basis = this.KLEUREN[lj];
      const zelfde = this.alleGroepen().filter((k) => this.inst.klassen[k] === lj), i = zelfde.indexOf(groep);
      if (basis) return this.tint(basis, zelfde.length > 1 ? -0.35 + (0.7 * i) / (zelfde.length - 1) : 0);
    }
    const i = this.alleGroepen().indexOf(groep);
    return this.EXTRA[(i < 0 ? 0 : i) % this.EXTRA.length];
  },
  /* Kleur lichter (f > 0) of donkerder (f < 0). */
  tint(hex, f) {
    const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)));
    return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  },
  /* ---------- bereik (de schuif bovenin) ---------- */
  sjWeken() { return this._sj || (this._sj = ArvReken.schooljaarWeken()); },
  huidigeWeekIndex() {
    const w = this.sjWeken(), nu = ArvReken.isoWeek(new Date()).sleutel, i = w.findIndex((k) => k >= nu);
    return i < 0 ? w.length - 1 : i;
  },
  bereik() {
    if (!this.ui.bereik) this.ui.bereik = [0, this.huidigeWeekIndex()];
    return this.ui.bereik;
  },
  bereikWeken() { const [a, b] = this.bereik(); return this.sjWeken().slice(a, b + 1); },
  inBereik(weken) { const s = new Set(this.bereikWeken()); return weken.filter((k) => s.has(k)); },
  datumKort(sleutel, eind = false) {
    const d = ArvReken.maandagVan(sleutel);
    if (eind) d.setUTCDate(d.getUTCDate() + 4);
    return `${d.getUTCDate()} ${["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"][d.getUTCMonth()]}`;
  },
  /* Een periode uit de instellingen ({ van: 36, tot: 46 }, weeknummers) -> [begin, eind] in sjWeken, of null. */
  periodeIndex(p) {
    const w = this.sjWeken(), nr = (k) => Number(k.split("-W")[1]);
    const a = w.findIndex((k) => nr(k) === p.van);
    if (a < 0) return null;
    const b = w.findIndex((k, i) => i >= a && nr(k) === p.tot);
    return b < 0 ? null : [a, b];
  },
  /* Bovenin: klassen kiezen, dan periodeknoppen met een simpele schuif voor fijnafstemming. */
  tekenBereik() {
    const doos = this.$("#bereik"), n = this.sjWeken().length, [a, b] = this.bereik();
    const van = this.h("input", { type: "range", min: 0, max: n - 1, step: 1, value: a, "aria-label": "Begin van het bereik" });
    const tot = this.h("input", { type: "range", min: 0, max: n - 1, step: 1, value: b, "aria-label": "Eind van het bereik" });
    const zet = (x, y) => { van.value = x; tot.value = y; this.ui.bereik = [x, y]; this.toonBereik(); this.planInhoud(); };
    van.addEventListener("input", () => { const x = +van.value; zet(x, Math.max(x, +tot.value)); });
    tot.addEventListener("input", () => { const y = +tot.value; zet(Math.min(y, +van.value), y); });
    const knoppen = [["Tot nu", [0, this.huidigeWeekIndex()]], ["Heel jaar", [0, n - 1]], ...(this.inst.periodes || []).map((p) => [p.naam, this.periodeIndex(p)]).filter(([, r]) => r)];
    doos.replaceChildren(
      this.h("div", { class: "keuze-rij", id: "klassen-keuze" }),
      this.h("div", { class: "keuze-rij", id: "periode-rij", hidden: this.isBellen() }, [
        this.h("div", { class: "pillen", id: "periode-knoppen" }, knoppen.map(([t, [x, y]]) => this.h("button", { class: "pil", text: t, "data-van": x, "data-tot": y, onclick: () => zet(x, y) }))),
        this.h("div", { class: "schuif" }, [this.h("div", { class: "spoor" }, [this.h("i", { class: "vulling" })]), van, tot]),
        this.h("b", { class: "bereik-tekst", id: "bereik-tekst" }),
      ]),
    );
    doos.hidden = false;
    this.tekenKlassenKeuze();
    this.toonBereik();
  },
  toonBereik() {
    const doos = this.$("#bereik"), [a, b] = this.bereik(), w = this.sjWeken(), n = w.length;
    /* Staan de handvatten op elkaar: rechts in het jaar moet "van" bovenop liggen, links "tot", anders zitten ze vast. */
    const [van, tot] = doos.querySelectorAll(".schuif input");
    van.style.zIndex = a > (n - 1) / 2 ? 2 : 1;
    tot.style.zIndex = 1;
    const v = doos.querySelector(".vulling");
    v.style.left = `${(a / (n - 1)) * 100}%`;
    v.style.width = `${((b - a) / (n - 1)) * 100}%`;
    doos.querySelectorAll("#periode-knoppen .pil").forEach((p) => p.setAttribute("aria-pressed", String(+p.dataset.van === a && +p.dataset.tot === b)));
    this.$("#bereik-tekst").textContent = `${ArvReken.weekLabel(w[a])} – ${ArvReken.weekLabel(w[b])} · ${this.datumKort(w[a])} – ${this.datumKort(w[b], true)}`;
  },
  /* Klassen bovenin, gegroepeerd per leerjaar. Staat alles aan, dan kiest een klik alleen die klas (of dat leerjaar);
   * daarna zet een klik er een bij of haalt hem weg. Niets meer over = weer alles. */
  tekenKlassenKeuze() {
    const alle = this.alleKlassen(), gekozen = this.ui.klassen;
    const zet = (set) => { this.ui.klassen = !set.size || set.size === alle.length ? null : set; this.bewaarUi(); this.tekenKlassenKeuze(); this.tekenInhoud(); };
    const wissel = (klassen) => {
      if (!gekozen) return zet(new Set(klassen));
      const s = new Set(gekozen), allesAan = klassen.every((k) => s.has(k));
      klassen.forEach((k) => (allesAan ? s.delete(k) : s.add(k)));
      zet(s);
    };
    const perLj = {};
    for (const k of alle) (perLj[this.inst.klassen[k] || "Overig"] ||= []).push(k);
    this.$("#klassen-keuze").replaceChildren(
      this.h("button", { class: "pil", "aria-pressed": String(!gekozen), text: "Alle klassen", onclick: () => zet(new Set()) }),
      ...Object.entries(perLj).map(([lj, ks]) => this.h("div", { class: "klas-groep", style: `--kleur:${this.KLEUREN[lj] || "#64748b"}` }, [
        this.h("button", { class: "pil lj", "aria-pressed": String(!!gekozen && ks.every((k) => gekozen.has(k))), text: lj, onclick: () => wissel(ks) }),
        ...ks.map((k) => this.h("button", { class: "pil", "aria-pressed": String(!!gekozen && gekozen.has(k)), text: k, onclick: () => wissel([k]) })),
      ])),
    );
  },
  /* ---------- filters onthouden (chrome.storage.local, alleen in deze browser) ----------
   * Het bereik als weeksleutels, zodat het na een nieuw schooljaar vanzelf terugvalt op "tot nu". */
  async laadUi() {
    if (this._uiGeladen) return;
    this._uiGeladen = true;
    const o = (await chrome.storage.local.get("arv:ui"))["arv:ui"];
    if (!o) return;
    const w = this.sjWeken(), a = w.indexOf(o.bereik?.[0]), b = w.indexOf(o.bereik?.[1]);
    Object.assign(this.ui, {
      metrieken: new Set(Array.isArray(o.metrieken) ? o.metrieken : ["on", "ge"]),
      klassen: Array.isArray(o.klassen) && o.klassen.length ? new Set(o.klassen) : null,
      perKlas: !!o.perKlas, pagina: /^bel/.test(o.pagina || "") ? "bellen" : o.pagina === "lessen" ? "lessen" : "overzicht", alleenBoven: !!o.alleenBoven,
      sorteer: o.sorteer || "tot", omlaag: o.omlaag !== false,
      bereik: a >= 0 && b >= a ? [a, b] : null,
    });
  },
  bewaarUi() {
    clearTimeout(this._bewaarTimer);
    this._bewaarTimer = setTimeout(() => {
      const u = this.ui, w = this.sjWeken(), [a, b] = this.bereik();
      chrome.storage.local.set({ "arv:ui": { metrieken: [...u.metrieken], klassen: u.klassen ? [...u.klassen] : null, perKlas: u.perKlas, pagina: u.pagina, alleenBoven: u.alleenBoven, sorteer: u.sorteer, omlaag: u.omlaag, bereik: [w[a], w[b]] } });
    }, 400);
  },
  /* Tijdens het slepen hooguit één keer per frame opnieuw tekenen. */
  planInhoud() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.tekenInhoud(); });
  },
  tekenInhoud() {
    if (!this.studenten().length) return;
    this.$("#aandacht-kaart")?.replaceWith(this.tekenAandacht());
    this.$("#klassen-kaart")?.replaceWith(this.tekenKlassen());
    this.$("#bellen-kaart")?.replaceWith(this.tekenBellen());
    if (this.$("#lessen-kaart")) { this.$("#lessen-kaart").replaceWith(this.tekenLessen()); this.lessenAanvullen(); }
    /* Bij Bellen een klas gekozen waarvan vandaag nog niets is opgehaald: meteen ophalen. */
    if (this.isBellen() && !this.vandaagGeldig()) this.vandaagOphalen();
    this.tekenGrafiek();
    this.tekenTabel();
  },

  /* Regel onder de titel, met hoeveel studenten actueel zijn (opgehaald in de laatste uren). */
  tekenSub() {
    const sub = this.$("#sub"); if (!sub || !this.data) return;
    const st = this.alleStudenten(), a = ArvMagister.actueel(this.data);
    sub.textContent = `${this.data.schooljaar} · ${st.length} studenten` + (this.data.bijgewerkt ? ` · bijgewerkt ${new Date(this.data.bijgewerkt).toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : " · nog niet opgehaald") + (a.totaal ? ` · ${a.vers}/${a.totaal} actueel` : "");
    sub.title = `Actueel = de afgelopen ${ArvMagister.VERS_UUR} uur opgehaald. Vernieuwen haalt alleen de rest op; als het rustig is werkt de extensie op de achtergrond zelf studenten bij.`;
  },
  /* ---------- tekenen ---------- */
  teken() {
    const st = this.alleStudenten();
    if (this.ui.klassen) this.ui.klassen = new Set(this.alleKlassen().filter((k) => this.ui.klassen.has(k)));
    if (!this.ui.klassen?.size) this.ui.klassen = null;
    this.$("#titel").textContent = this.paginaNaam(this.ui.pagina);
    this.tekenSub();
    const inhoud = this.$("#inhoud");
    inhoud.querySelectorAll(":scope > :not(.melding)").forEach((n) => n.remove());
    this.$("#bereik").hidden = !st.length;
    if (!st.length) {
      inhoud.append(this.h("section", { class: "kaart leeg-kaart" }, [
        this.h("p", { text: Object.keys(this.inst.klassen).length ? "Nog geen gegevens. Klik op Vernieuwen om de registraties uit Magister op te halen." : "Kies eerst bij Instellingen welke klassen erbij horen en bij welk leerjaar." }),
        this.h("button", { class: "knop primair", text: Object.keys(this.inst.klassen).length ? "Nu ophalen" : "Klassen kiezen", onclick: () => (Object.keys(this.inst.klassen).length ? this.vernieuw() : this.instellingenOpenen(true)) }),
      ]));
      return;
    }
    this.tekenBereik();
    if (this.isBellen()) {
      inhoud.append(this.tekenBellen());
      if (!this.vandaagGeldig()) this.vandaagOphalen();
    } else if (this.ui.pagina === "lessen") {
      inhoud.append(this.tekenLessen());
      this.lessenLaden();
    } else {
      /* Overzicht: tegels, klassen, grafiek en daaronder de studentenlijst (klik een naam voor het studentvenster). */
      inhoud.append(this.tekenAandacht(), this.tekenKlassen(), this.tekenGrafiekKaart(), this.tekenStudentenKaart());
      this.tekenGrafiek();
      this.tekenTabel();
    }
  },

  /* ---------- lessen: welke lessen van de gekozen klassen hebben nog geen aanwezigheidsregistratie ----------
   * Bewaard per selectie (klassen + weken), zodat terugkomen meteen iets toont. */
  /* Opgeslagen lessen groeien aan: per klas en week staat bij of ze zijn opgehaald (gedekt: { "rv2a|2026-W47": tijd }).
   * Wissel je van periode of klas, dan worden alleen de ontbrekende weken opgehaald en bij de rest gevoegd. */
  lesKlassen() { return [...new Set(this.studenten().map((x) => x.klas))].sort(); },
  lesGedekt(d) {
    if (!d) return {};
    if (d.gedekt) return d.gedekt;
    /* Oude opslag (één selectie): omzetten. */
    const [k = "", w0 = "", w1 = ""] = String(d.sleutel || "").split("|"), g = {};
    for (const kl of k.split(",").filter(Boolean)) for (const w of this.sjWeken()) if (w >= w0 && w <= w1) g[`${kl.toLowerCase()}|${w}`] = d.tijd;
    return (d.gedekt = g);
  },
  /* Weken in de keuze bovenin (tot en met deze week) die voor een van de gekozen klassen nog niet zijn opgehaald. */
  lesOntbrekend() {
    const g = this.lesGedekt(this.lesData), nu = ArvReken.isoWeek(new Date()).sleutel, kl = this.lesKlassen().map((k) => k.toLowerCase());
    return this.bereikWeken().filter((w) => w <= nu && kl.some((k) => !g[`${k}|${w}`]));
  },
  async lessenLaden() {
    if (!this.lesData) this.lesData = (await chrome.storage.local.get("arv:lessen"))["arv:lessen"] || null;
    this.$("#lessen-kaart")?.replaceWith(this.tekenLessen());
    this.lessenAanvullen();
  },
  /* Ontbrekende weken vanzelf ophalen, even na de laatste wijziging (de schuif niet bij elke stap). */
  lessenAanvullen() {
    clearTimeout(this._lesWacht);
    this._lesWacht = setTimeout(() => { if (this.ui.pagina === "lessen" && this.host?.isConnected && this.lesOntbrekend().length) this.lessenOphalen({ alleenOntbrekend: true }); }, 1200);
  },
  async lessenOphalen({ alleenOntbrekend = false } = {}) {
    if (this.bezig) return;
    const weken = alleenOntbrekend ? this.lesOntbrekend() : this.bereikWeken().filter((w) => w <= ArvReken.isoWeek(new Date()).sleutel);
    if (!weken.length) return;
    this.bezig = true; this.stopVraag = false;
    const vg = this.$("#voortgang"), balk = vg.querySelector("i"), tekst = vg.querySelector("span");
    vg.hidden = false; this.$("#ververs").disabled = true;
    try {
      const m0 = ArvReken.maandagVan(weken[0]), m1 = ArvReken.maandagVan(weken[weken.length - 1]);
      const van = new Date(m0.getUTCFullYear(), m0.getUTCMonth(), m0.getUTCDate());
      const tot = new Date(Math.min(new Date(m1.getUTCFullYear(), m1.getUTCMonth(), m1.getUTCDate() + 6, 23, 59), new Date()));
      const st = this.studenten(), klassen = this.lesKlassen();
      const r = await ArvMagister.lesRegistraties({ klassen, studenten: st, van, tot, stop: () => this.stopVraag, voortgang: (t, f) => { tekst.textContent = t; balk.style.width = `${Math.round(f * 100)}%`; } });
      if (!r.afgebroken) {
        /* Samenvoegen: lessen van deze klassen in deze weken vervangen, de rest blijft. */
        const oud = this.lesData || { lessen: [], docenten: {} }, gedekt = { ...this.lesGedekt(oud) };
        const vanW = ArvReken.isoWeek(van).sleutel, totW = ArvReken.isoWeek(tot).sleutel, kl = klassen.map((k) => k.toLowerCase());
        const binnen = (l) => { const w = ArvReken.isoWeek(new Date(l.begin)).sleutel; return w >= vanW && w <= totW && l.klassen.some((k) => kl.some((c) => k.toLowerCase().includes(c))); };
        const nieuw = new Set(r.lessen.map((l) => l.id));
        const lessen = [...oud.lessen.filter((l) => !binnen(l) && !nieuw.has(l.id)), ...r.lessen];
        for (const k of kl) for (const w of this.sjWeken()) if (w >= vanW && w <= totW) gedekt[`${k}|${w}`] = Date.now();
        this.lesData = { tijd: Date.now(), docenten: { ...oud.docenten, ...r.docenten }, lessen, gedekt };
        await chrome.storage.local.set({ "arv:lessen": this.lesData });
      }
      if (r.fouten.length) this.melding(`${r.fouten.length} keer lukte het ophalen niet (bijv. ${r.fouten[0]}).`, "fout");
    } catch (e) {
      console.error("[Aanwezigheid RV]", e);
      this.melding("Lessen ophalen mislukt: " + e.message, "fout");
    } finally {
      this.bezig = false; vg.hidden = true; this.$("#ververs").disabled = false;
      this.$("#lessen-kaart")?.replaceWith(this.tekenLessen());
    }
  },
  tekenLessen() {
    const kaart = this.h("section", { class: "kaart", id: "lessen-kaart" });
    const alles = this.lesData;
    /* Wat bij de keuze bovenin hoort: gekozen klassen en weken. */
    const kl = [...new Set(this.studenten().map((x) => x.klas.toLowerCase()))], wk = new Set(this.bereikWeken());
    const d = alles && { ...alles, lessen: alles.lessen.filter((l) => wk.has(ArvReken.isoWeek(new Date(l.begin)).sleutel) && l.klassen.some((k) => kl.some((c) => k.toLowerCase().includes(c)))) };
    const mist = alles && this.lesOntbrekend().length > 0;
    const oud = alles && Date.now() - alles.tijd > 12 * 3600e3;
    kaart.append(this.h("div", { class: "kaart-kop" }, [
      this.h("h2", { text: "Aanwezigheidsregistratie per docent" }),
      this.h("div", { class: "rij-knoppen" }, [
        d?.tijd ? this.h("span", { class: `klein ${oud ? "fout-tekst" : "zacht"}`, text: `opgehaald ${new Date(d.tijd).toLocaleString("nl-NL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${oud ? " · verouderd" : ""}` }) : null,
        this.h("button", { class: `knop${oud || mist ? " primair" : ""}`, text: "↻ Lessen ophalen", disabled: this.bezig, onclick: () => this.lessenOphalen() }),
      ]),
    ]));
    if (!d) { kaart.append(this.h("p", { class: "zacht", text: this.bezig ? "Bezig met ophalen…" : "Nog niet opgehaald." })); return kaart; }
    if (mist) kaart.append(this.h("p", { class: "zacht klein", text: this.bezig ? "Ontbrekende weken worden opgehaald…" : "Nog niet alle gekozen weken zijn opgehaald; dat gebeurt vanzelf." }));
    const weekVan = (l) => ArvReken.isoWeek(new Date(l.begin)).sleutel;
    const weken = [...new Set(d.lessen.map(weekVan))].sort();
    if (!d.lessen.length) { kaart.append(this.h("p", { class: "zacht", text: "Geen afgelopen lessen gevonden voor deze klassen en weken." })); return kaart; }
    const pct = (ls) => ls.length ? Math.round((ls.filter((l) => l.geregistreerd).length / ls.length) * 100) : null;
    /* Met week en titel: klik opent een roostertje van die week. */
    const cel = (ls, week = null, wie = "") => {
      const p = pct(ls); if (p == null) return this.h("td", { class: "les-cel leeg", text: "·" });
      const open = ls.filter((l) => !l.geregistreerd).length;
      return this.h("td", { class: `les-cel ${p === 100 ? "goed" : p >= 80 ? "matig" : "slecht"}${week ? " klikbaar" : ""}`, title: `${ls.length - open} van ${ls.length} geregistreerd${open ? ` · ${open} open` : ""}${week ? " · klik voor het rooster" : ""}`, text: `${p}%`,
        onclick: week ? (e) => { e.stopPropagation(); this.lesWeek(wie, week, ls); } : null });
    };
    const totOpen = d.lessen.filter((l) => !l.geregistreerd).length;
    kaart.append(this.h("p", { class: "zacht klein", text: `${d.lessen.length} afgelopen lessen, waarvan ${totOpen} nog zonder registratie (${pct(d.lessen)}% geregistreerd). Klik op een docent voor de open lessen.` }));
    /* Docenten met de meeste open lessen bovenaan. */
    const rijen = Object.values(d.docenten).map((doc) => ({ doc, ls: d.lessen.filter((l) => l.docenten.includes(doc.id)) })).filter((x) => x.ls.length)
      .sort((a, b) => b.ls.filter((l) => !l.geregistreerd).length - a.ls.filter((l) => !l.geregistreerd).length || (a.doc.naam || "").localeCompare(b.doc.naam || "", "nl"));
    this._lesOpen ||= new Set();
    const body = this.h("tbody");
    for (const { doc, ls } of rijen) {
      const open = ls.filter((l) => !l.geregistreerd).sort((a, b) => a.begin.localeCompare(b.begin));
      const rij = this.h("tr", { class: `les-rij${open.length ? " klikbaar" : ""}`, onclick: () => { if (!open.length) return; this._lesOpen.has(doc.id) ? this._lesOpen.delete(doc.id) : this._lesOpen.add(doc.id); this.$("#lessen-kaart")?.replaceWith(this.tekenLessen()); } }, [
        this.h("td", {}, [this.h("b", { text: doc.naam || doc.code }), this.h("span", { class: "zacht klein", text: ` ${doc.code}` })]),
        this.h("td", { class: "les-open", text: open.length ? `${open.length} open` : "✓" }),
        ...weken.map((w) => cel(ls.filter((l) => weekVan(l) === w), w, doc.naam || doc.code)),
        cel(ls),
      ]);
      body.append(rij);
      if (this._lesOpen.has(doc.id) && open.length) body.append(this.h("tr", { class: "les-detail" }, [this.h("td", { colspan: String(weken.length + 3) }, [
        this.h("ul", { class: "les-lijst" }, open.map((l) => { const b = new Date(l.begin); return this.h("li", { text: `${b.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" })} ${b.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })} · ${l.vak} · ${l.klassen.join(", ")}` }); })),
      ])]));
    }
    body.append(this.h("tr", { class: "les-totaal" }, [this.h("td", { text: "Totaal" }), this.h("td", { class: "les-open", text: totOpen ? `${totOpen} open` : "✓" }), ...weken.map((w) => cel(d.lessen.filter((l) => weekVan(l) === w), w, "alle docenten")), cel(d.lessen)]));
    kaart.append(this.h("div", { class: "tabel-wrap" }, [this.h("table", { class: "les-tabel" }, [
      this.h("thead", {}, [this.h("tr", {}, [this.h("th", { text: "Docent" }), this.h("th", { text: "Open" }), ...weken.map((w) => this.h("th", { text: `wk ${Number(w.split("-W")[1])}`, title: this.datumKort ? `week van ${this.datumKort(w)}` : w })), this.h("th", { text: "Totaal" })])]),
      body,
    ])]));
    return kaart;
  },

  /* Roostertje van één week: per dag de lessen op hun lesuren, groen = geregistreerd, rood = nog open. */
  lesWeek(wie, week, ls) {
    const ma = ArvReken.maandagVan(week), dagVan = (l) => (new Date(l.begin).getDay() + 6) % 7;
    const dagen = [0, 1, 2, 3, 4, ...[5, 6].filter((d) => ls.some((l) => dagVan(l) === d))];
    const tijd = (x) => new Date(x).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
    /* Lessen zonder lesuur (oude gegevens): op volgorde van tijd onder elkaar. */
    const metUur = ls.filter((l) => l.uur != null), maxUur = Math.max(8, ...metUur.map((l) => l.uurE ?? l.uur));
    const extra = {};
    for (const l of [...ls].sort((a, b) => a.begin.localeCompare(b.begin))) if (l.uur == null) { const d = dagVan(l); extra[d] = (extra[d] || 0) + 1; l._rij = maxUur + extra[d]; } else l._rij = null;
    const rijen = maxUur + Math.max(0, ...Object.values(extra));
    const docNaam = (id) => { const d = this.lesData?.docenten?.[id]; return d ? (d.naam || d.code) : ""; };
    const cellen = [this.h("div", { class: "wr-hoek" })];
    dagen.forEach((d, i) => {
      const dag = new Date(ma); dag.setUTCDate(ma.getUTCDate() + d);
      cellen.push(this.h("div", { class: "dag-kop", style: `grid-column:${i + 2};grid-row:1` }, [this.h("b", { text: dag.toLocaleDateString("nl-NL", { weekday: "short", timeZone: "UTC" }) }), this.h("span", { class: "zacht klein", text: ` ${dag.getUTCDate()}/${dag.getUTCMonth() + 1}` })]));
    });
    for (let u = 1; u <= maxUur; u++) cellen.push(this.h("div", { class: "wr-uur zacht klein", style: `grid-row:${u + 1}`, text: String(u) }));
    for (const l of ls) {
      const kol = dagen.indexOf(dagVan(l)) + 2; if (kol < 2) continue;
      const van = (l._rij ?? l.uur) + 1, tot = (l._rij != null ? l._rij : Math.max(l.uur, l.uurE ?? l.uur)) + 2;
      cellen.push(this.h("div", { class: `les lr ${l.geregistreerd ? "lr-goed" : "lr-open"}`, style: `grid-column:${kol};grid-row:${van} / ${tot}`,
        title: `${tijd(l.begin)}–${tijd(l.einde)} · ${l.vak} · ${l.klassen.join(", ")}\n${l.docenten.map(docNaam).filter(Boolean).join(", ")}\n${l.geregistreerd ? "geregistreerd" : "nog niet geregistreerd"}` }, [
        this.h("span", { class: "les-vak", text: `${l.geregistreerd ? "✓" : "○"} ${l.vak} · ${l.klassen.join(",")}` }),
      ]));
    }
    const open = ls.filter((l) => !l.geregistreerd).length;
    this.modal(`${wie} · week ${Number(week.split("-W")[1])}`, [
      this.h("p", { class: "zacht klein", text: `${ls.length - open} van ${ls.length} lessen geregistreerd${open ? ` · ${open} nog open` : ""}. Beweeg over een les voor tijd en docent.` }),
      this.h("div", { class: "week-rooster lr-rooster", style: `grid-template-columns:24px repeat(${dagen.length}, minmax(0, 1fr));grid-template-rows:auto repeat(${rijen}, 22px)` }, cellen),
      this.h("div", { class: "sleutel" }, [this.h("span", {}, [this.h("i", { class: "les-stip lr-goed" }), "geregistreerd"]), this.h("span", {}, [this.h("i", { class: "les-stip lr-open" }), "nog open"])]),
    ], [this.h("button", { class: "knop", text: "Sluiten", onclick: () => this.sluitModal() })], true);
  },

  /* ---------- bellen: wie is er vandaag ongemeld afwezig of ziek ---------- */
  paginaNaam(p) { return { bellen: "Bellen", lessen: "Lessen" }[p] || "Dashboard"; },
  isBellen() { return this.ui.pagina === "bellen"; },
  /* Vandaag is opgehaald voor alle studenten van de gekozen klassen (niet alleen voor de vorige keuze). */
  vandaagGeldig() { const v = this.vandaag; return !!v && v.datum === ArvReken.ymd(new Date()) && (!v.ids || this.studenten().every((s) => v.ids.has(String(s.id)))); },
  async vandaagOphalen() {
    if (this.bezig) return;
    this.bezig = true; this.stopVraag = false;
    const st = this.studenten(), vg = this.$("#voortgang"), balk = vg.querySelector("i"), tekst = vg.querySelector("span");
    vg.hidden = false; this.$("#ververs").disabled = true;
    this.vandaag = { datum: ArvReken.ymd(new Date()), per: {}, klaar: false };
    this.logboek = {};
    try {
      /* Twee lijsten uit Magister (Registraties en Meldingen) in plaats van één verzoek per student. Telefoon,
       * leeftijd en ouders worden pas opgehaald als je een student aanklikt. */
      tekst.textContent = "Registraties en ziekmeldingen van vandaag ophalen…"; balk.style.width = "50%";
      const ids = Object.fromEntries(st.map((s) => [String(s.id), s]));
      this.vandaag.ids = new Set(Object.keys(ids));
      const r = await ArvMagister.vandaagLijsten(ids);
      this.vandaag.per = r.per;
      this.vandaag.fout = r.fout;
      this.vandaag.klaar = true;
      this.vandaag.tijd = Date.now();
      if (r.fout.on) this.melding(`Ongeoorloofde registraties konden niet worden opgehaald (status ${r.fout.on}).`, "fout");
      if (r.fout.ziek) this.melding(`Ziekmeldingen konden niet worden opgehaald (status ${r.fout.ziek})${r.fout.ziek === 401 ? ": Magister heeft je niet aangemeld bij de aanwezigheidsmodule. Open in Magister één keer Aanwezigheid › Meldingen en klik daarna op Verversen" : ""}.`, "fout");
    } catch (e) {
      console.error("[Aanwezigheid RV]", e);
      this.melding("Vandaag ophalen mislukt: " + e.message, "fout");
    } finally {
      this.bezig = false; vg.hidden = true; this.$("#ververs").disabled = false;
      this.$("#bellen-kaart")?.replaceWith(this.tekenBellen());
    }
  },
  /* Teams-belkoppeling: 06-nummer -> +316…; Teams belt via "4:" een gewoon telefoonnummer. */
  teamsLink(tel) {
    let n = String(tel || "").replace(/[^\d+]/g, "");
    if (n.startsWith("00")) n = "+" + n.slice(2);
    else if (n.startsWith("0")) n = "+31" + n.slice(1);
    return n.replace(/\D/g, "").length >= 9 ? `https://teams.microsoft.com/l/call/0/0?users=4:${encodeURIComponent(n)}` : null;
  },
  /* Basisgegevens van één student (geboortedatum, telefoons, ouders + toestemming), eenmalig opgehaald en bewaard. */
  async basisVan(s, { opnieuw = false } = {}) {
    const doel = this.data.studenten[s.id] || s;
    /* Opnieuw ophalen alleen als er iets gewijzigd lijkt, na 30 dagen (ouders/toestemming), of op verzoek. */
    if (doel.basis && !opnieuw && !doel.basis.verouderd && Date.now() - (doel.basis.opgehaald || 0) < 30 * 864e5) return doel.basis;
    const b = await ArvMagister.basis(s.id);
    if (b) { doel.basis = b; s.basis = b; clearTimeout(this._dataTimer); this._dataTimer = setTimeout(() => ArvMagister.bewaarData(this.data), 800); }
    return b;
  },
  /* ✎ bij studenten waarvan telefoon of e-mail in Magister is aangepast sinds de vorige keer (14 dagen zichtbaar). */
  gewijzigdLabel(s) {
    const g = s.gewijzigd;
    if (!g || Date.now() - g.op > 14 * 864e5) return null;
    return this.h("span", { class: "gewijzigd", title: `${g.wat.join(" en ")} gewijzigd in Magister (gezien ${new Date(g.op).toLocaleDateString("nl-NL")})${s.basis?.verouderd ? " · basisgegevens worden opnieuw opgehaald" : ""}`, text: "✎" });
  },
  telVan(s) { return s.basis?.tel || s.tel || ""; },
  /* Badge 18- / 18+ (grijs "?" als de geboortedatum nog niet is opgehaald). */
  leeftijdBadge(s) {
    const j = ArvReken.leeftijd(s.basis?.geboortedatum);
    return j == null ? this.h("span", { class: "leeftijd onbekend", title: "Basisgegevens nog niet opgehaald", text: "?" })
      : this.h("span", { class: `leeftijd ${j < 18 ? "min" : "plus"}`, title: `${j} jaar`, text: j < 18 ? "18-" : "18+" });
  },
  async basisVoorSelectie() {
    if (this.bezig) return;
    const st = this.studenten().filter((s) => !s.basis || s.basis.verouderd);
    if (!st.length) { this.melding("Van iedereen in de selectie zijn de basisgegevens al opgehaald."); return; }
    this.bezig = true; this.stopVraag = false;
    const vg = this.$("#voortgang"), balk = vg.querySelector("i"), tekst = vg.querySelector("span");
    vg.hidden = false; this.$("#ververs").disabled = true;
    try {
      let klaar = 0;
      await ArvMagister.samen(st, async (s) => {
        await this.basisVan(s);
        klaar++; tekst.textContent = `Basisgegevens: ${klaar}/${st.length}`; balk.style.width = `${Math.round((klaar / st.length) * 100)}%`;
      }, { stop: () => this.stopVraag });
      await ArvMagister.bewaarData(this.data);
    } finally {
      this.bezig = false; vg.hidden = true; this.$("#ververs").disabled = false;
      this.tekenTabel();
    }
  },
  pctBereik(s) { return ArvReken.pct(ArvReken.som(this.bereikWeken().map((k) => s.weken?.[k]))); },
  tekenBellen() {
    const kaart = this.h("section", { class: "kaart", id: "bellen-kaart" });
    const v = this.vandaagGeldig() ? this.vandaag : null;
    kaart.append(this.h("div", { class: "kaart-kop" }, [
      this.h("h2", { text: `Vandaag · ${new Date().toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}` }),
      this.h("div", { class: "rij-knoppen" }, [
        v?.tijd ? this.h("span", { class: "zacht klein", text: `opgehaald ${new Date(v.tijd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}` }) : null,
        this.h("button", { class: "knop", text: "↻ Vandaag ophalen", disabled: this.bezig, onclick: () => this.vandaagOphalen() }),
      ]),
    ]));
    if (!v) { kaart.append(this.h("p", { class: "zacht", text: "Nog niet opgehaald." })); return kaart; }
    /* Naast elkaar: ON (ongemeld afwezig) en GE (ziek gemeld), per leerjaar één lijst. */
    kaart.querySelector("h2").textContent = `Vandaag · ${new Date().toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}`;
    const kolom = (on) => {
      const soort = on ? "ongemeld" : "ziek", code = on ? "ON" : "ZK";
      const st = this.studenten().filter((s) => v.per[s.id]?.[soort]);
      const ljs = [...new Set(st.map((s) => this.leerjaarVan(s) || "Overig"))].sort((a, b) => a.localeCompare(b, "nl", { numeric: true }));
      const k = this.h("div", { class: "bel-kolom" }, [this.h("h3", { class: "bel-kolom-kop", text: `${on ? "📞 ON · ongemeld afwezig" : "📞 GE · ziek gemeld"} (${st.length})` })]);
      if (!st.length) k.append(this.h("p", { class: "zacht", text: v.klaar ? (on ? "Niemand ongemeld afwezig. 🎉" : "Niemand ziek gemeld.") : "Bezig…" }));
      for (const lj of ljs) {
        const van = st.filter((s) => (this.leerjaarVan(s) || "Overig") === lj).sort((a, b) => a.klas.localeCompare(b.klas, "nl", { numeric: true }) || (a.achternaam || a.naam).localeCompare(b.achternaam || b.naam, "nl"));
        k.append(this.h("div", { class: "lj-blok", style: `--kleur:${this.KLEUREN[lj] || "#64748b"}` }, [
          this.h("h4", { class: "lj-kop", text: `${lj} (${van.length})` }),
          ...van.map((s) => this.belRij(s, code)),
        ]));
      }
      return k;
    };
    kaart.append(this.h("div", { class: "bel-naast" }, [kolom(true), kolom(false)]));
    return kaart;
  },
  belRij(s, code) {
    const tel = this.teamsLink(this.telVan(s));
    /* Ouders/verzorgers met nummer: alleen bij 18- of als de student toestemming heeft gegeven. */
    const ouders = ArvReken.oudersMee(s.basis).filter((o) => o.mee && o.tel);
    return this.h("div", { class: "bel-rij" }, [
      this.h("div", { class: "bel-naam" }, [this.leeftijdBadge(s), " ", this.h("button", { class: "naam-knop", title: "Student openen", text: s.naam, onclick: () => { this._belCode = code; this.studentOpenen(s); } }), this.gewijzigdLabel(s), this.h("span", { class: "zacht klein", text: ` ${s.klas}` })]),
      this.h("div", { class: "bel-knoppen" }, [
        tel ? this.h("button", { class: "bel", title: `Student bellen via Teams: ${this.telVan(s)}`, text: `📞 ${this.telVan(s)}`, onclick: () => window.open(tel, "_blank", "noopener") })
          : this.h("span", { class: "zacht klein", text: s.basis ? "geen nummer" : "klik de naam voor nummers" }),
        ...ouders.map((o) => this.teamsLink(o.tel)
          ? this.h("button", { class: "bel ouder", title: `${o.type} ${o.naam} bellen via Teams (${o.reden})`, text: `📞 ${o.type.toLowerCase()} ${o.tel}`, onclick: () => window.open(this.teamsLink(o.tel), "_blank", "noopener") })
          : this.h("span", { class: "zacht klein", text: `${o.type.toLowerCase()} ${o.tel}` })),
      ]),
    ]);
  },
  /* Logboek-HTML van Magister veilig tonen: geen scripts, geen on*-attributen, geen javascript:-links. */
  schoon(html) {
    const doc = new DOMParser().parseFromString(`<div>${html || ""}</div>`, "text/html");
    doc.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach((n) => n.remove());
    doc.querySelectorAll("*").forEach((n) => { for (const a of [...n.attributes]) if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name); });
    return doc.body.firstChild.innerHTML;
  },
  logboekAanmaken(s, standaard = "Aanwezigheid P1") {
    const titel = this.h("input", { type: "text", value: standaard });
    const tekst = this.h("textarea", { class: "lb-editor", rows: 10, placeholder: "Wat is er afgesproken of besproken?" });
    tekst.value = this.lbRegel();
    const fout = this.h("p", { class: "fout-tekst" });
    const knop = this.h("button", { class: "knop primair", text: "Aanmaken in Magister", onclick: async () => {
      const t = titel.value.trim();
      if (!t) { fout.textContent = "Geef de notitie een titel."; return; }
      knop.disabled = true; knop.textContent = "Aanmaken…";
      const r = await ArvMagister.logboekNieuw(s.id, { omschrijving: t, inhoud: tekst.value });
      if (!r.ok) { knop.disabled = false; knop.textContent = "Aanmaken in Magister"; fout.textContent = `Aanmaken mislukt (status ${r.status}${r.fout ? ", " + r.fout : ""}). Er is niets aangemaakt.`; return; }
      if (r.fout) this.melding(`Notitie "${t}" aangemaakt bij ${s.naam}. Let op: ${r.fout}; controleer het item in Magister.`);
      else this.toast(`Notitie "${t}" aangemaakt bij ${s.naam}.`);
      this.terugNaarStudent();
    } });
    this.modal(`Nieuwe notitie · ${s.naam}`, [
      this.h("p", { class: "zacht klein", text: "Type Notitie, datum vandaag, zichtbaar voor alle rollen." }),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Titel" }), titel,
        this.h("div", { class: "rij-knoppen" }, ["P1", "P2"].map((p) => this.h("button", { class: "knop klein", text: p, onclick: () => { titel.value = `Aanwezigheid ${p}`; } })))]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Inhoud" }), tekst]),
      fout,
    ], [this.h("button", { class: "knop", text: "Annuleren", onclick: () => this.terugNaarStudent() }), knop], true);
    this.cursorAchteraan(tekst);
  },
  /* ---------- studentmodal ----------
   * Klik op een naam: foto, leeftijd, toestemming, bellen/mailen, en per periode (‹ ›) de totalen, een balk per week,
   * het logboekitem "Aanwezigheid P#" en de losse registraties. Basisgegevens, foto, logboek en registraties worden
   * live opgehaald bij het openen. */
  /* Bovenste venster dicht; het studentvenster blijft staan en ververst alleen het logboek. */
  async terugNaarStudent() {
    const t = this._student;
    if (!t) return this.sluitModal();
    this.sluitSub();
    const draai = this.h("span", { class: "draaier", title: "Logboek bijwerken…" });
    this.$("#laag .modal-kop h2")?.append(draai);
    try {
      const lb = await ArvMagister.logboekP(t.s.id);
      if (lb && this._student === t) { t.live.logboek = lb; t.teken?.(); ArvMagister.bewaarStudentCache(t.s.id, { foto: t.live.foto ?? null, fotoTijd: t.live.fotoTijd || 0, logboek: lb, perioden: t.live.perioden }); }
    } finally { draai.remove(); }
  },
  periodesMetBereik() {
    return (this.inst.periodes || []).map((p, i) => ({ ...p, nr: i + 1, r: this.periodeIndex(p) })).filter((p) => p.r);
  },
  async studentOpenen(s, pi = null, terug = false) {
    const pers = this.periodesMetBereik(), nu = this.huidigeWeekIndex();
    if (pi == null) {
      pi = pers.findIndex((p) => nu >= p.r[0] && nu <= p.r[1]);
      if (pi < 0) pi = Math.max(0, pers.filter((p) => p.r[0] <= nu).length - 1);
    }
    /* Eerst wat bewaard is (meteen zichtbaar), daarna op de achtergrond verversen. */
    const vorige = this._student?.s?.id === s.id ? this._student : null;
    const live = vorige?.live || { ...((await ArvMagister.studentCache(s.id)) || {}), perioden: {} };
    if (!live.perioden) live.perioden = {};
    if (!vorige) { const c = await ArvMagister.studentCache(s.id); Object.assign(live.perioden, c?.perioden || {}); }
    this._student = { s, pi, live, week: vorige?.pi === pi ? vorige.week : null };
    const st = () => this.data.studenten[s.id] || s;
    const doos = this.h("div", { class: "student" });
    const teken = () => {
      if (this._student?.s?.id !== s.id || this._student.pi !== pi) return;
      const kop = this.studentKop(st(), live);
      if (pers.length) kop.append(this.studentLogboek(st(), pers[pi], live));
      doos.replaceChildren(kop, this.studentPeriode(st(), pers, pi, live, (n) => this.studentOpenen(s, n)));
    };
    this._student.teken = teken;
    this.modal(s.naam, [doos], [this.h("button", { class: "knop", text: "Sluiten", onclick: () => this.sluitModal() })], "xl");
    const kopNaam = this.$("#laag .modal-kop h2");
    if (kopNaam) kopNaam.replaceChildren(this.h("button", { class: "naam-link", title: `${s.naam} openen in Magister`, text: s.naam, onclick: () => this.naarMagister(s) }));
    teken();
    /* Laadicoontje naast de naam zolang er op de achtergrond wordt bijgewerkt. */
    const draai = this.h("span", { class: "draaier", title: "Bijwerken uit Magister…", "aria-label": "Bijwerken" });
    this.$("#laag .modal-kop h2")?.append(draai);
    /* Weken van deze student meteen bijwerken als ze niet actueel zijn (telt mee voor Vernieuwen). */
    if (!ArvMagister.isVers(st())) ArvMagister.achtergrondStap(this.inst, s.id).then((x) => this.achterVerwerk(x));
    try {
      await this.studentBijwerken(s, pi, pers, live, st, teken);
    } finally { draai.remove(); }
  },
  async studentBijwerken(s, pi, pers, live, st, teken) {
    const bewaar = () => ArvMagister.bewaarStudentCache(s.id, { foto: live.foto ?? null, fotoTijd: live.fotoTijd || 0, logboek: live.logboek ?? null, perioden: live.perioden });
    const nog = () => this._student?.s?.id === s.id;
    const terug = live.basisLive;
    if (!terug) {
      await this.basisVan(st(), { opnieuw: true }); live.basisLive = true; if (nog()) teken();
      /* Op Bellen de rij van deze student meteen bijwerken (nummers, 18-/18+). */
      const bk = this.$("#bellen-kaart"); if (bk) bk.replaceWith(this.tekenBellen());
    }
    if (!live.foto || Date.now() - (live.fotoTijd || 0) > 30 * 864e5) {
      const f = await ArvMagister.foto(s.id);
      if (f) { live.foto = f; live.fotoTijd = Date.now(); }
      if (nog()) teken();
    }
    const lb = await ArvMagister.logboekP(s.id);
    if (lb) live.logboek = lb; else if (live.logboek === undefined) live.logboek = null;
    if (nog()) teken();
    if (pers.length) {
      const p = pers[pi], weken = this.sjWeken().slice(p.r[0], p.r[1] + 1);
      const m0 = ArvReken.maandagVan(weken[0]), m1 = ArvReken.maandagVan(weken[weken.length - 1]);
      const van = new Date(m0.getUTCFullYear(), m0.getUTCMonth(), m0.getUTCDate()), tot = new Date(m1.getUTCFullYear(), m1.getUTCMonth(), m1.getUTCDate() + 6);
      /* Lessen van deze periode: alleen tot vandaag zijn er registraties, toekomst niet ophalen. */
      if (van <= new Date()) {
        const l = await ArvMagister.lessenPeriode(s.id, van, tot < new Date() ? tot : new Date(), { teLaat: this.inst.teLaat });
        if (l) live.perioden[p.nr] = { lessen: l, tijd: Date.now() };
        if (nog()) teken();
      }
    }
    await bewaar();
  },
  /* Logboekitem van de getoonde periode (rechtsboven in het studentvenster). */
  studentLogboek(s, p, live) {
    const lb = live.logboek, hier = (lb || []).filter((it) => it.p === p.nr);
    return this.h("div", { class: "student-logboek" }, [
      this.h("h3", { text: `Logboek ${p.naam}` }),
      lb === undefined ? this.h("span", { class: "zacht klein", text: "logboek ophalen…" })
        : lb === null ? this.h("span", { class: "zacht klein", text: "logboek niet te lezen" })
        : hier.length ? this.h("div", { class: "lb-items" }, hier.map((it) => this.h("div", { class: "lb-regel" }, [
            this.h("span", { class: "lb-titel", title: `${it.type} · ${String(it.datum).slice(0, 10)}`, text: it.omschrijving }),
            it.wijzigen ? this.icoonKnop("plus", `Nieuwe melding (${this.lbRegel().trim()}) in ${it.omschrijving}`, () => this.logboekBewerken(s, it, true)) : null,
            this.icoonKnop(it.wijzigen ? "potlood" : "oog", it.wijzigen ? `${it.omschrijving} aanpassen` : `${it.omschrijving} bekijken (alleen lezen)`, () => this.logboekBewerken(s, it)),
          ])))
        : this.h("div", { class: "lb-regel" }, [this.h("span", { class: "lb-titel zacht", text: `Nog geen Aanwezigheid P${p.nr}` }), this.icoonKnop("plus", `Nieuwe notitie Aanwezigheid P${p.nr} aanmaken`, () => this.logboekAanmaken(s, `Aanwezigheid P${p.nr}`))]),
    ]);
  },
  /* Kleine knop met een strak lijnicoon (24×24, currentColor). */
  ICONEN: {
    plus: '<path d="M12 5v14M5 12h14"/>',
    potlood: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    oog: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  },
  icoonKnop(naam, titel, klik) {
    return this.h("button", { class: `icoon-knop ${naam}`, title: titel, "aria-label": titel, onclick: (e) => { e.stopPropagation(); klik(); },
      html: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.ICONEN[naam]}</svg>` });
  },
  studentKop(s, live) {
    const b = s.basis, jaar = ArvReken.leeftijd(b?.geboortedatum);
    const ouders = ArvReken.oudersMee(b);
    const toest = !b ? "basisgegevens ophalen…" : !ouders.length ? "geen ouders/verzorgers in Magister"
      : jaar != null && jaar < 18 ? "18-: ouders worden altijd meegenomen"
      : ouders.some((o) => o.toestemming) ? "18+: toestemming voor contact met ouders" : "18+: geen toestemming voor contact met ouders";
    const tel = this.teamsLink(this.telVan(s));
    const foto = live.foto ? this.h("img", { class: "pasfoto", src: live.foto, alt: "" })
      : this.h("div", { class: "pasfoto leeg", text: s.naam.split(/\s+/).map((w) => w[0]).filter((c) => c && c === c.toUpperCase()).slice(0, 2).join("") });
    return this.h("div", { class: "student-kop" }, [
      foto,
      this.h("div", { class: "student-info" }, [
        this.h("div", {}, [this.leeftijdBadge(s), " ", this.h("b", { text: s.naam }), this.gewijzigdLabel(s)]),
        this.h("div", { class: "zacht klein", text: [s.klas, s.stam, jaar != null ? `${jaar} jaar` : null].filter(Boolean).join(" · ") }),
        this.h("div", { class: `toestemming ${/geen toestemming/.test(toest) ? "nee" : /altijd|toestemming voor/.test(toest) ? "ja" : ""}`, text: toest }),
        this.h("div", { class: "bel-knoppen" }, [
          tel ? this.h("button", { class: "bel", title: "Student bellen via Teams", text: `📞 ${this.telVan(s)}`, onclick: () => window.open(tel, "_blank", "noopener") }) : this.h("span", { class: "zacht klein", text: "geen nummer" }),
          ...ouders.filter((o) => o.mee && o.tel).map((o) => this.teamsLink(o.tel)
            ? this.h("button", { class: "bel ouder", title: `${o.type} ${o.naam} bellen via Teams`, text: `📞 ${o.type.toLowerCase()} ${o.tel}`, onclick: () => window.open(this.teamsLink(o.tel), "_blank", "noopener") })
            : this.h("span", { class: "zacht klein", text: `${o.type.toLowerCase()} ${o.tel}` })),
          this.h("button", { class: "knop", text: "✉ Mailen", onclick: () => this.mailOpenen(s, this.pctBereik(s)) }),
        ]),
      ]),
    ]);
  },
  studentPeriode(s, pers, pi, live, naar) {
    if (!pers.length) return this.h("p", { class: "zacht", text: "Stel eerst periodes in bij Instellingen." });
    const p = pers[pi], weken = this.sjWeken().slice(p.r[0], p.r[1] + 1);
    const som = ArvReken.som(weken.map((k) => s.weken?.[k])), pc = ArvReken.pct(som);
    const getal = (v) => (v == null ? "–" : `${String(v).replace(".", ",")}%`);
    const nav = this.h("div", { class: "periode-nav" }, [
      this.h("button", { class: "knop rond", text: "‹", title: "Vorige periode", disabled: pi === 0, onclick: () => naar(pi - 1) }),
      this.h("div", { class: "periode-naam" }, [this.h("b", { text: p.naam }), this.h("span", { class: "zacht klein", text: ` wk ${p.van}–${p.tot}` })]),
      this.h("button", { class: "knop rond", text: "›", title: "Volgende periode", disabled: pi === pers.length - 1, onclick: () => naar(pi + 1) }),
    ]);
    const totalen = this.h("div", { class: "student-totalen" }, [
      ["aanwezig", pc.aanwezig, pc.aanwezig == null ? "" : pc.aanwezig >= 80 ? "ok" : "hoog"],
      ["ON", pc.on, ArvReken.klasse(pc.on, "on")], ["GE", pc.ge, ArvReken.klasse(pc.ge, "ge")],
    ].map(([n, v, k]) => this.h("div", { class: "st-tot" }, [this.h("span", { class: `pct ${k}`, text: getal(v) }), this.h("span", { class: "zacht klein", text: n })]))
      .concat(this.h("div", { class: "st-tot" }, [this.h("span", { class: "pct", text: String(som.tl || 0) }), this.h("span", { class: "zacht klein", text: "te laat" })]),
        this.h("div", { class: "st-tot" }, [this.h("span", { class: "pct", text: String(som.l || 0) }), this.h("span", { class: "zacht klein", text: "lessen" })])));
    const lessen = live.perioden?.[p.nr]?.lessen;
    const nuK = ArvReken.isoWeek(new Date()).sleutel;
    if (!this._student.week || !weken.includes(this._student.week)) this._student.week = weken.includes(nuK) ? nuK : [...weken].reverse().find((k) => s.weken?.[k]?.l) || weken[0];
    const gekozen = this._student.week;
    const balken = this.h("div", { class: "week-balken" }, weken.map((k) => {
      const w = s.weken?.[k], q = ArvReken.pct(w);
      return this.h("button", { class: `week-balk${k === gekozen ? " gekozen" : ""}${w?.l ? "" : " leeg"}`, onclick: () => { this._student.week = k; this._student.teken?.(); }, title: w?.l ? `${ArvReken.weekLabel(k)}: ${w.l} lessen · ${w.on} ON · ${w.ge} GE${w.tl ? ` · ${w.tl}× te laat` : ""}` : `${ArvReken.weekLabel(k)}: geen lessen` }, [
        this.h("div", { class: "staaf verticaal" }, w?.l ? [
          this.h("i", { class: "s-on", style: `height:${q.on}%` }), this.h("i", { class: "s-ge", style: `height:${q.ge}%` }), this.h("i", { class: "s-aanw", style: `height:${q.aanwezig}%` }),
        ] : []),
        this.h("span", { class: "zacht klein", text: String(Number(k.split("-W")[1])) }),
      ]);
    }));
    const rooster = this.weekRooster(gekozen, lessen, live.perioden?.[p.nr]?.tijd);
    return this.h("div", {}, [nav, totalen, balken, rooster]);
  },

  /* Eén week als rooster: kolom per dag, rij per lesuur; een les van meerdere uren is één hoog blok. Kleur = wat er
   * geregistreerd is. Lessen zonder lesuur (zeldzaam) komen onderaan in volgorde van tijd. */
  weekRooster(week, lessen, tijd) {
    const kop = this.h("h3", { text: `Week ${Number(week.split("-W")[1])}` });
    if (lessen === undefined) return this.h("div", { class: "student-week" }, [kop, this.h("span", { class: "zacht klein", text: "lessen ophalen…" })]);
    const m = ArvReken.maandagVan(week), ma = new Date(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate());
    const wd = (l) => (new Date(l.b).getDay() + 6) % 7;
    const dezeWeek = lessen.filter((l) => ArvReken.isoWeek(new Date(l.b)).sleutel === week);
    const dagen = [0, 1, 2, 3, 4, 5].filter((d) => d < 5 || dezeWeek.some((l) => wd(l) === d));
    const UITLEG = { OK: "aanwezig", ON: "ongeoorloofd afwezig", GE: "geoorloofd afwezig", VR: "vrijstelling", TL: "te laat" };
    const tijd2 = (d) => d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
    const metUur = dezeWeek.filter((l) => l.uur != null);
    const maxUur = Math.max(8, ...metUur.map((l) => l.uurE ?? l.uur));
    const zonder = dezeWeek.filter((l) => l.uur == null);
    const extraRij = {};
    for (const l of zonder) { const d = wd(l); extraRij[d] = (extraRij[d] || 0) + 1; l._rij = maxUur + 1 + (extraRij[d] - 1); }
    const rijen = maxUur + Math.max(0, ...Object.values(extraRij));
    const kort = (v) => String(v || "les").split(" - ").slice(0, 2).join(" · ");
    const cellen = [this.h("div", { class: "wr-hoek" })];
    dagen.forEach((d, i) => {
      const dag = new Date(ma); dag.setDate(ma.getDate() + d);
      cellen.push(this.h("div", { class: "dag-kop", style: `grid-column:${i + 2};grid-row:1` }, [this.h("b", { text: dag.toLocaleDateString("nl-NL", { weekday: "short" }) }), this.h("span", { class: "zacht klein", text: ` ${dag.getDate()}/${dag.getMonth() + 1}` })]));
      if (!dezeWeek.some((l) => wd(l) === d) && dag <= new Date()) cellen.push(this.h("div", { class: "zacht klein geen-les", style: `grid-column:${i + 2};grid-row:2`, text: "geen les" }));
    });
    for (let u = 1; u <= maxUur; u++) cellen.push(this.h("div", { class: "wr-uur zacht klein", style: `grid-row:${u + 1}`, text: String(u) }));
    for (const l of dezeWeek) {
      const kol = dagen.indexOf(wd(l)) + 2, b = new Date(l.b), cat = l.tl && l.cat === "OK" ? "TL" : l.cat;
      const van = (l._rij ?? l.uur) + 1, tot = (l._rij != null ? l._rij : Math.max(l.uur, l.uurE ?? l.uur)) + 2;
      const uren = l.uur != null ? (l.uurE && l.uurE !== l.uur ? `${l.uur}–${l.uurE}e uur` : `${l.uur}e uur`) : "";
      cellen.push(this.h("div", { class: `les c-${cat.toLowerCase()}${l.tl ? " tl" : ""}`, style: `grid-column:${kol};grid-row:${van} / ${tot}`, title: `${tijd2(b)}${uren ? ` (${uren})` : ""} ${l.vak || "les"}\n${UITLEG[cat]}${l.redenen?.length ? ": " + l.redenen.join(", ") : ""}` }, [
        this.h("span", { class: "les-vak", text: kort(l.vak) }),
      ]));
    }
    return this.h("div", { class: "student-week" }, [
      this.h("div", { class: "kaart-kop" }, [kop, this.h("span", { class: "zacht klein", text: tijd ? `bijgewerkt ${new Date(tijd).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}` : "" })]),
      this.h("div", { class: "week-rooster", style: `grid-template-columns:24px repeat(${dagen.length}, minmax(0, 1fr));grid-template-rows:auto repeat(${rijen}, 15px)` }, cellen),
      this.h("div", { class: "sleutel" }, [["c-ok", "aanwezig"], ["c-ge", "geoorloofd"], ["c-on", "ongeoorloofd"], ["c-tl", "te laat"], ["c-vr", "vrijstelling"]].map(([c, t]) => this.h("span", {}, [this.h("i", { class: `les-stip ${c}` }), t]))),
    ]);
  },
  /* metRegel: een nieuwe melding (+): de regel "11-12 ZK/ON" staat al klaar onder de tekst. Zonder: gewoon aanpassen. */
  async logboekBewerken(s, kort, metRegel = false) {
    this.modal(kort.omschrijving, [this.h("p", { class: "zacht", text: "Logboekitem ophalen…" })]);
    const item = await ArvMagister.logboekItem(kort.id);
    if (!item) { this.modal(kort.omschrijving, [this.h("p", { class: "fout-tekst", text: "Dit logboekitem kon niet worden opgehaald." })]); return; }
    const mag = kort.wijzigen;
    const titel = this.h("input", { type: "text", value: item.omschrijving || "", disabled: !mag });
    /* Platte tekst (zoals bij Notitie) in een tekstvak houden; alleen opgemaakte inhoud in een opmaak-editor. */
    const isHtml = /<[a-z][\s\S]*>/i.test(item.inhoud || "");
    const editor = isHtml
      ? this.h("div", { class: "lb-editor", contenteditable: mag ? "true" : "false", html: this.schoon(item.inhoud) })
      : this.h("textarea", { class: "lb-editor", rows: 10, disabled: !mag, text: item.inhoud || "" });
    if (mag && metRegel) {
      const regel = this.lbRegel();
      if (isHtml) editor.append(this.h("p", { text: regel }));
      else editor.value = (editor.value ? editor.value.replace(/\s*$/, "") + "\n" : "") + regel;
    }
    const inhoudNu = () => (isHtml ? editor.innerHTML : editor.value);
    const bewaar = async () => {
      knop.disabled = true; knop.textContent = "Opslaan…";
      const r = await ArvMagister.logboekOpslaan(item, { omschrijving: titel.value.trim() || item.omschrijving, inhoud: inhoudNu() });
      if (r.status >= 200 && r.status < 300) {
        this.toast(`Logboekitem van ${s.naam} opgeslagen in Magister.`);
        this.terugNaarStudent();
      } else {
        knop.disabled = false; knop.textContent = "Opslaan in Magister";
        fout.textContent = `Opslaan mislukt (status ${r.status}${r.fout ? ", " + r.fout : ""}). Er is niets veranderd; bewerk het item anders in Magister zelf.`;
      }
    };
    const fout = this.h("p", { class: "fout-tekst" });
    const knop = this.h("button", { class: "knop primair", text: "Opslaan in Magister", disabled: !mag, onclick: bewaar });
    this.modal(`Logboek · ${s.naam}`, [
      this.h("p", { class: "zacht klein", text: `${kort.type} · ${String(item.aangemaaktOp || "").slice(0, 10)}${mag ? "" : " · je mag dit item alleen lezen"}` }),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Titel" }), titel]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Inhoud" }), editor]),
      fout,
    ], [this.h("button", { class: "knop", text: "Annuleren", onclick: () => this.terugNaarStudent() }), knop], true);
    if (mag) this.cursorAchteraan(editor);
  },

  /* Tegels per leerjaar: % aanwezig over het bereik, ON en GE met trend (laatste 2 weken tegen de 2 ervoor). */
  tekenAandacht() {
    const st = this.studenten(), weken = this.inBereik(ArvReken.alleWeken(st));
    const per = ArvReken.perGroep(st, (s) => this.leerjaarVan(s));
    const rijen = Object.entries(per).map(([lj, sommen]) => ({
      lj, p: ArvReken.pct(ArvReken.som(weken.map((k) => sommen[k]))), on: ArvReken.trend(sommen, weken, "on"), ge: ArvReken.trend(sommen, weken, "ge"), n: st.filter((s) => this.leerjaarVan(s) === lj).length,
    })).sort((a, b) => a.lj.localeCompare(b.lj, "nl", { numeric: true }));
    /* Extra tegel: alle gekozen studenten samen (gewogen naar lessen), alleen zinvol bij meer dan één leerjaar. */
    if (rijen.length > 1) {
      const alles = ArvReken.perGroep(st, () => "x").x || {};
      rijen.push({ lj: "Gemiddeld", kleur: "#334155", p: ArvReken.pct(ArvReken.som(weken.map((k) => alles[k]))), on: ArvReken.trend(alles, weken, "on"), ge: ArvReken.trend(alles, weken, "ge"), n: st.length });
    }
    const pijl = (t) => (t.richting === "op" ? this.h("span", { class: "pijl op", title: `${t.voor}% → ${t.nu}%`, text: "▲" }) : t.richting === "af" ? this.h("span", { class: "pijl af", title: `${t.voor}% → ${t.nu}%`, text: "▼" }) : null);
    const getal = (v) => (v == null ? "–" : `${String(v).replace(".", ",")}%`);
    const cijfer = (v, m) => this.h("span", { class: `pct ${ArvReken.klasse(v, m)}`, text: getal(v) });
    return this.h("section", { class: "tegels", id: "aandacht-kaart" }, rijen.map((r) => this.h("div", { class: `tegel${r.kleur ? " gem" : ""}`, style: `--kleur:${r.kleur || this.kleurVan(r.lj)}`, title: `${r.n} studenten · ${r.p.l} lessen` }, [
      this.h("div", { class: "tegel-kop" }, [this.h("b", { text: r.lj }), this.h("span", { class: "zacht klein", text: `${r.n} st.` })]),
      this.h("div", { class: `groot ${ArvReken.klasse(r.p.tot, "tot")}`, text: r.p.aanwezig == null ? "–" : `${String(r.p.aanwezig).replace(".", ",")}%` }),
      this.h("div", { class: "tegel-cijfers" }, [
        this.h("div", {}, [this.h("small", { text: "ON" }), cijfer(r.p.on, "on"), pijl(r.on)]),
        this.h("div", {}, [this.h("small", { text: "GE" }), cijfer(r.p.ge, "ge"), pijl(r.ge)]),
      ]),
    ])));
  },

  /* Per klas één gestapelde balk over het bereik: aanwezig | GE | ON, met een streepje op 80%. Klik = filter de tabel. */
  tekenKlassen() {
    const st = this.studenten(), weken = this.bereikWeken();
    const per = ArvReken.perGroep(st, (s) => (this.inst.klassen[s.klas] ? s.klas : ""));
    const klassen = Object.keys(per).sort((a, b) => this.inst.klassen[a].localeCompare(this.inst.klassen[b], "nl", { numeric: true }) || a.localeCompare(b, "nl", { numeric: true }));
    const getal = (v) => (v == null ? "–" : `${String(v).replace(".", ",")}%`);
    return this.h("section", { class: "kaart", id: "klassen-kaart" }, [
      this.h("div", { class: "kaart-kop" }, [
        this.h("h2", { text: "Aanwezig per klas" }),
        this.h("span", { class: "sleutel" }, [this.h("i", { class: "s-aanw" }), "aanwezig", this.h("i", { class: "s-ge" }), "GE", this.h("i", { class: "s-on" }), "ON", this.h("i", { class: "s-norm" }), "80%"]),
      ]),
      this.h("div", { class: "klas-balken" }, klassen.map((k) => {
        const p = ArvReken.pct(ArvReken.som(weken.map((w) => per[k][w])));
        return this.h("div", {
          class: "klas-balk",
          title: p.l ? `${k}: ${p.l} lessen · ON ${getal(p.on)} · GE ${getal(p.ge)}` : `${k}: geen lessen in dit bereik`,
        }, [
          this.h("span", { class: "klas-naam", text: k }),
          this.h("span", { class: "staaf" }, p.l ? [
            this.h("i", { class: "s-aanw", style: `width:${p.aanwezig}%` }),
            this.h("i", { class: "s-ge", style: `width:${p.ge}%` }),
            this.h("i", { class: "s-on", style: `width:${p.on}%` }),
          ] : []),
          this.h("span", { class: `pct ${ArvReken.klasse(p.tot, "tot")}`, text: getal(p.aanwezig) }),
        ]);
      })),
    ]);
  },

  pillen(opties, actief, wissel, kleur) {
    return this.h("div", { class: "pillen" }, opties.map(([k, label]) => this.h("button", {
      class: "pil", "aria-pressed": String(actief(k)), style: kleur ? `--kleur:${kleur(k)}` : null, text: label,
      onclick: () => { wissel(k); this.tekenGrafiekKaartOpnieuw(); },
    })));
  },
  tekenGrafiekKaart() {
    const kaart = this.h("section", { class: "kaart", id: "grafiek-kaart" });
    this.vulGrafiekKaart(kaart);
    return kaart;
  },
  tekenGrafiekKaartOpnieuw() { const k = this.$("#grafiek-kaart"); if (k) { this.vulGrafiekKaart(k); this.tekenGrafiek(); } },
  vulGrafiekKaart(kaart) {
    kaart.replaceChildren(
      this.h("div", { class: "kaart-kop" }, [
        this.h("h2", { text: "Verzuim per week" }),
        this.h("label", { class: "schakel" }, [this.h("input", { type: "checkbox", checked: this.ui.perKlas, onchange: (e) => { this.ui.perKlas = e.target.checked; this.tekenGrafiekKaartOpnieuw(); } }), " lijn per klas"]),
      ]),
      this.h("div", { class: "filters" }, [
        this.pillen(Object.entries(ArvReken.METRIEKEN), (k) => this.ui.metrieken.has(k), (k) => { this.ui.metrieken.has(k) ? this.ui.metrieken.delete(k) : this.ui.metrieken.add(k); }, (k) => this.NORMKLEUR[k]),
      ]),
      this.h("div", { class: "legenda", id: "legenda" }),
      this.h("div", { class: "grafiek", id: "grafiek" }),
    );
  },
  tekenGrafiek() {
    const doos = this.$("#grafiek");
    if (!doos) return;
    const st = this.studenten(), weken = this.inBereik(ArvReken.alleWeken(st));
    const per = ArvReken.perGroep(st, (s) => this.groepVan(s));
    /* Alle lijnen vol; ON donkerder, GE lichter van tint dan het leerjaar. */
    const stijl = { tot: { dik: 2.6, f: 0 }, on: { dik: 2, f: -0.35 }, ge: { dik: 2, f: 0.35 } };
    const reeksen = [];
    for (const g of this.alleGroepen()) {
      if (!per[g]) continue;
      for (const m of ["tot", "on", "ge"]) {
        if (!this.ui.metrieken.has(m)) continue;
        reeksen.push({
          label: `${g} ${ArvReken.METRIEKEN[m]}`, kleur: this.tint(this.kleurVan(g), stijl[m].f), dik: stijl[m].dik, metriek: m,
          gem: ArvReken.pct(ArvReken.som(weken.map((k) => per[g][k])))[m],
          waarden: weken.map((k) => ArvReken.pct(per[g][k])[m]),
          extra: m === [...this.ui.metrieken][0] ? weken.map((k) => (per[g][k]?.l ? `${per[g][k].l} lessen · ${per[g][k].on} ON · ${per[g][k].ge} GE${per[g][k].tl ? ` · ${per[g][k].tl}× te laat` : ""}` : "")) : null,
        });
      }
    }
    const normen = [...this.ui.metrieken].map((m) => ({ waarde: ArvReken.NORMEN[m], label: `norm ${ArvReken.METRIEKEN[m]} ≤${ArvReken.NORMEN[m]}%`, kleur: this.NORMKLEUR[m] }));
    ArvGrafiek.teken(doos, { weken, reeksen, normen });
    this.bewaarUi();
    /* Legenda boven de grafiek, met per lijn het gemiddelde over de gekozen klassen en periode. */
    this.$("#legenda").replaceChildren(...reeksen.map((r) => this.h("span", { class: "leg" }, [this.h("i", { style: `border-top:3px ${r.streep ? "dashed" : "solid"} ${r.kleur}` }), r.label])));
  },

  /* ---------- studentenlijst ---------- */
  tekenStudentenKaart() {
    const herteken = () => this.tekenTabel();
    return this.h("section", { class: "kaart", id: "studenten-kaart" }, [
      this.h("div", { class: "kaart-kop" }, [this.h("h2", { text: "Studenten" }), this.h("div", { class: "rij-knoppen" }, [
        this.h("span", { class: "zacht", id: "telling" }),
        this.h("button", { class: "knop", text: "Basisgegevens ophalen", title: "Leeftijd, telefoon en ouders/verzorgers ophalen voor de gekozen klassen (wie ze nog niet heeft)", onclick: () => this.basisVoorSelectie() }),
      ])]),
      this.h("div", { class: "filters rij" }, [
        this.h("input", { type: "search", placeholder: "Zoek op naam of stamnummer", value: this.ui.zoek, oninput: (e) => { this.ui.zoek = e.target.value; herteken(); } }),
        this.h("label", { class: "schakel" }, [this.h("input", { type: "checkbox", checked: this.ui.alleenBoven, onchange: (e) => { this.ui.alleenBoven = e.target.checked; herteken(); } }), " alleen boven de norm"]),
      ]),
      this.h("div", { class: "tabel-doos" }, [this.h("table", { class: "tabel", id: "tabel" })]),
    ]);
  },
  tekenTabel() {
    const tabel = this.$("#tabel");
    if (!tabel) return;
    this.bewaarUi();
    const weken = this.inBereik(ArvReken.alleWeken(this.studenten()));
    const zoek = this.ui.zoek.trim().toLowerCase();
    let rijen = this.studenten().filter((s) => {
      if (zoek && !`${s.naam} ${s.stam}`.toLowerCase().includes(zoek)) return false;
      return true;
    }).map((s) => {
      const som = ArvReken.som(weken.map((k) => s.weken?.[k]));
      return { s, som, p: ArvReken.pct(som), lijn: weken.map((k) => ArvReken.pct(s.weken?.[k]).tot) };
    });
    if (this.ui.alleenBoven) rijen = rijen.filter((r) => ["midden", "hoog"].includes(ArvReken.klasse(r.p.on, "on")) || ["midden", "hoog"].includes(ArvReken.klasse(r.p.ge, "ge")) || ["midden", "hoog"].includes(ArvReken.klasse(r.p.tot, "tot")));
    const k = this.ui.sorteer, sleutel = { naam: (r) => r.s.achternaam || r.s.naam, klas: (r) => r.s.klas, lessen: (r) => r.som.l, aanwezig: (r) => r.p.aanwezig ?? 101, on: (r) => r.p.on ?? -1, ge: (r) => r.p.ge ?? -1, tot: (r) => r.p.tot ?? -1 }[k];
    rijen.sort((a, b) => { const x = sleutel(a), y = sleutel(b); const c = typeof x === "string" ? x.localeCompare(y, "nl") : x - y; return this.ui.omlaag ? -c : c; });
    this.$("#telling").textContent = `${rijen.length} van ${this.studenten().length}`;

    const kop = (sl, tekst, titel) => this.h("th", { class: `sorteer${k === sl ? (this.ui.omlaag ? " omlaag" : " omhoog") : ""}`, title: titel, text: tekst, onclick: () => { if (this.ui.sorteer === sl) this.ui.omlaag = !this.ui.omlaag; else { this.ui.sorteer = sl; this.ui.omlaag = !["naam", "klas"].includes(sl); } this.tekenTabel(); } });
    const pct = (v, m) => this.h("td", { class: "getal" }, [this.h("span", { class: `pct ${ArvReken.klasse(v, m)}`, text: v == null ? "–" : `${String(v).replace(".", ",")}%` })]);
    tabel.replaceChildren(
      this.h("thead", {}, [this.h("tr", {}, [this.h("th", { class: "mail-kol" }), kop("naam", "Naam"), kop("klas", "Klas"), kop("lessen", "Lessen", "lessen in de gekozen periode"), kop("aanwezig", "Aanwezig"), kop("on", "ON", "ongeoorloofd verzuim (norm ≤ 5%)"), kop("ge", "GE", "geoorloofd verzuim (norm ≤ 15%)"), kop("tot", "Totaal", "totaal verzuim (norm ≤ 20%)"), this.h("th", { text: "Verloop", title: "totaal verzuim per week in het bereik, met de norm van 20%" })])]),
      this.h("tbody", {}, rijen.length ? rijen.map((r) => this.h("tr", {}, [
        this.h("td", { class: "mail-kol" }, [this.h("button", { class: `mail${ArvReken.studentMails(r.s).length ? "" : " zonder"}`, title: ArvReken.studentMails(r.s).length ? `Mail aan ${r.s.naam} (${ArvReken.studentMails(r.s).join("; ")})` : `Geen e-mailadres voor ${r.s.naam}`, "aria-label": `Mail aan ${r.s.naam}`, text: "✉", onclick: () => this.mailOpenen(r.s, r.p) })]),
        this.h("td", {}, [this.h("div", { class: "naam" }, [this.leeftijdBadge(r.s), " ", this.h("button", { class: "naam-knop", title: "Student openen", text: r.s.naam, onclick: (e) => { e.stopPropagation(); this.studentOpenen(r.s); } }), this.gewijzigdLabel(r.s)]), this.h("div", { class: "zacht klein", text: r.s.tel ? `${r.s.stam} · ${r.s.tel}` : r.s.stam })]),
        this.h("td", { text: r.s.klas }),
        this.h("td", { class: "getal", text: String(r.som.l) }),
        this.h("td", { class: "getal", text: r.p.aanwezig == null ? "–" : `${String(r.p.aanwezig).replace(".", ",")}%` }),
        pct(r.p.on, "on"), pct(r.p.ge, "ge"), pct(r.p.tot, "tot"),
        this.h("td", {}, [ArvGrafiek.mini(r.lijn, ArvReken.NORMEN.tot, "#475569")]),
      ])) : [this.h("tr", {}, [this.h("td", { colspan: 9, class: "leeg", text: "Geen studenten die hierbij passen." })])]),
    );
  },

  /* ---------- modals ---------- */
  modal(titel, inhoud, knoppen = [], breed = false) {
    /* Staat het studentvenster open, dan komt elk ander venster erbovenop (laag 2). */
    const boven = !!this._student && breed !== "xl";
    const laag = this.$(boven ? "#laag2" : "#laag");
    laag.replaceChildren(this.h("div", { class: `modal${breed ? " breed" : ""}${breed === "xl" ? " xl" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": titel }, [
      this.h("div", { class: "modal-kop" }, [this.h("h2", { text: titel }), this.h("button", { class: "knop rond", text: "✕", title: "Sluiten", onclick: () => (boven ? this.terugNaarStudent() : this.sluitModal()) })]),
      this.h("div", { class: "modal-inhoud" }, inhoud),
      knoppen.length ? this.h("div", { class: "modal-voet" }, knoppen) : null,
    ]));
    laag.hidden = false;
    setTimeout(() => laag.querySelector("input, textarea, select, button.primair")?.focus(), 30);
  },
  sluitModal() { for (const id of ["#laag", "#laag2"]) { const l = this.$(id); l.hidden = true; l.replaceChildren(); } this._student = null; },
  sluitSub() { const l = this.$("#laag2"); l.hidden = true; l.replaceChildren(); },

  /* ---------- mail ---------- */
  async mailOpenen(st, p) {
    const inst = this.inst;
    if (!st.basis) {
      this.modal(`Mail aan ${st.naam}`, [this.h("p", { class: "zacht", text: "Basisgegevens en ouders/verzorgers ophalen…" })]);
      await this.basisVan(st);
    }
    const waarden = { naam: st.naam, roepnaam: st.roepnaam, klas: st.klas, aanwezig: p?.aanwezig, ondertekening: inst.ondertekening };
    const aan = this.h("input", { type: "text", value: ArvReken.studentMails(st).join("; "), placeholder: "e-mailadres van de student" });
    const cc = this.h("input", { type: "text", value: "", placeholder: "optioneel, bijv. de mentor" });
    /* Ouders/verzorgers: onder de 18 altijd mee, vanaf 18 alleen met toestemming van de student. */
    const ouders = ArvReken.oudersMee(st.basis);
    const vinkjes = ouders.map((o) => this.h("input", { type: "checkbox", checked: o.mee && !!o.email, disabled: !o.mee || !o.email, onchange: () => zetCc() }));
    const slbMail = ArvReken.slbVan(inst.slb, st.klas);
    const slbVink = this.h("input", { type: "checkbox", checked: !!slbMail, disabled: !slbMail, onchange: () => zetCc() });
    const zetCc = () => { cc.value = [inst.cc, slbVink.checked ? slbMail : "", ...ouders.filter((o, i) => vinkjes[i].checked).map((o) => o.email)].filter(Boolean).join("; "); };
    zetCc();
    const jaar = ArvReken.leeftijd(st.basis?.geboortedatum);
    const ouderBlok = this.h("div", { class: "veld" }, [
      this.h("label", { text: `Ouders/verzorgers in CC${jaar == null ? " (leeftijd onbekend)" : ` · ${st.naam} is ${jaar} (${jaar < 18 ? "18-: ouders altijd mee" : "18+: alleen met toestemming"})`}` }),
      ouders.length ? this.h("div", { class: "ouders" }, ouders.map((o, i) => this.h("label", { class: `ouder-rij${o.mee ? "" : " uit"}` }, [
        vinkjes[i], ` ${o.type} ${o.naam}`, this.h("span", { class: "zacht klein", text: ` · ${o.email || "geen e-mailadres"}${o.mee && o.tel ? ` · tel ${o.tel}` : ""} · ${o.reden}` }),
      ]))) : this.h("p", { class: "zacht klein", text: st.basis ? "Geen ouders/verzorgers in Magister." : "Basisgegevens konden niet worden opgehaald." }),
    ]);
    const slbBlok = this.h("div", { class: "veld" }, [
      this.h("label", { text: "SLB'er in CC" }),
      this.h("label", { class: `ouder-rij${slbMail ? "" : " uit"}` }, [slbVink, ` SLB'er ${st.klas}`, this.h("span", { class: "zacht klein", text: ` · ${slbMail || "geen e-mailadres; vul het in bij Instellingen → Mail"}` })]),
    ]);
    const onderwerp = this.h("input", { type: "text" });
    const bericht = this.h("textarea", { rows: 12 });
    const kies = (t, knop) => {
      onderwerp.value = ArvReken.vulIn(t.onderwerp, waarden);
      bericht.value = ArvReken.vulIn(t.bericht, waarden);
      knop.parentNode.querySelectorAll(".template").forEach((b) => b.setAttribute("aria-pressed", String(b === knop)));
    };
    const templates = this.h("div", { class: "templates" }, inst.templates.map((t, i) => {
      const b = this.h("button", { class: "template", "aria-pressed": "false", onclick: () => kies(t, b) }, [this.h("b", { text: `${i + 1}. ${t.label}` }), this.h("span", { text: t.onderwerp })]);
      return b;
    }));
    const via = this.h("select", {}, [["outlook-app", "Outlook-app (of je standaard mailprogramma)"], ["outlook-web", "Outlook op het web"]].map(([v, t]) => this.h("option", { value: v, text: t, selected: inst.mailVia === v })));
    const stand = p && p.l ? `${p.l} lessen · ${String(p.aanwezig).replace(".", ",")}% aanwezig · ON ${String(p.on).replace(".", ",")}% · GE ${String(p.ge).replace(".", ",")}%` : "";
    const open = async () => {
      if (!onderwerp.value && !bericht.value) { templates.querySelector(".template")?.focus(); return; }
      const m = { aan: aan.value.trim(), cc: cc.value.trim(), onderwerp: onderwerp.value, bericht: bericht.value };
      if (via.value !== inst.mailVia) { inst.mailVia = via.value; await ArvMagister.bewaarInstellingen(inst); }
      if (via.value === "outlook-web") window.open(ArvReken.outlookWeb(m), "_blank", "noopener");
      else { const a = document.createElement("a"); a.href = ArvReken.mailto(m); a.click(); }
      this.terugNaarStudent();
    };
    this.modal(`Mail aan ${st.naam}`, [
      this.h("p", { class: "zacht", text: `${st.klas}${stand ? " · " + stand : ""}` }),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Kies een template" }), templates]),
      this.h("div", { class: "rij2" }, [this.h("div", { class: "veld" }, [this.h("label", { text: "Aan" }), aan]), this.h("div", { class: "veld" }, [this.h("label", { text: "CC" }), cc])]),
      slbBlok,
      ouderBlok,
      this.h("div", { class: "veld" }, [this.h("label", { text: "Onderwerp" }), onderwerp]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Bericht" }), bericht]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Openen in" }), via]),
      this.h("p", { class: "zacht klein", text: "Er wordt niets verstuurd: de mail opent als concept in Outlook, daar controleer en verstuur je hem zelf." }),
    ], [
      ...(this._student ? [this.h("button", { class: "knop", text: "‹ Terug", onclick: () => this.terugNaarStudent() })] : []),
      this.h("button", { class: "knop", text: "Kopiëren", onclick: async () => { await navigator.clipboard.writeText(`${onderwerp.value}\n\n${bericht.value}`); this.melding("Onderwerp en bericht gekopieerd."); } }),
      this.h("button", { class: "knop primair", text: "✉ Openen in Outlook", onclick: open }),
    ], true);
  },

  /* ---------- instellingen ---------- */
  /* Lijst met klassen uit Magister met per klas een vinkje en een leerjaar; vult `gekozen` in. */
  klassenKiezer(gekozen) {
    const klassenDoos = this.h("div", { class: "klassen" }, [this.h("p", { class: "zacht", text: "Klassen ophalen uit Magister…" })]);
    const vulKlassen = async () => {
      const { klassen, status } = await ArvMagister.klassen(new Date());
      if (!klassen.length) { klassenDoos.replaceChildren(this.h("p", { class: "fout-tekst", text: `Geen klassen gevonden (status ${status}). Open eerst een pagina in Magister (bijv. Leerlingen) zodat de extensie kan meekijken met je login, en probeer het dan opnieuw.` }), this.h("button", { class: "knop", text: "Opnieuw", onclick: vulKlassen })); return; }
      const zoek = this.h("input", { type: "search", placeholder: "Filter klassen (bijv. RV)", value: Object.keys(gekozen).length ? "" : "RV" });
      const lijst = this.h("div", { class: "klassen-lijst" });
      const teken = () => {
        const q = zoek.value.trim().toLowerCase();
        lijst.replaceChildren(...klassen.filter((k) => !q || k.naam.toLowerCase().includes(q) || gekozen[k.naam]).map((k) => {
          const sel = this.h("select", { disabled: !gekozen[k.naam], onchange: (e) => { gekozen[k.naam] = e.target.value; } }, ["RV1", "RV2", "RV3", "RV4", "Overig"].map((lj) => this.h("option", { value: lj, text: lj, selected: (gekozen[k.naam] || ArvReken.raadLeerjaar(k.naam) || "Overig") === lj })));
          return this.h("label", { class: "klas-rij" }, [
            this.h("input", { type: "checkbox", checked: !!gekozen[k.naam], onchange: (e) => { if (e.target.checked) gekozen[k.naam] = sel.value; else delete gekozen[k.naam]; sel.disabled = !e.target.checked; } }),
            this.h("span", { class: "klas-naam", text: k.naam }), this.h("span", { class: "zacht klein", text: k.aantal == null ? "" : `${k.aantal} lln` }), sel,
          ]);
        }));
      };
      zoek.addEventListener("input", teken);
      klassenDoos.replaceChildren(this.h("div", { class: "filters" }, [zoek]), lijst);
      teken();
    };
    vulKlassen();
    return klassenDoos;
  },
  async instellingenOpenen(eersteKeer = false) {
    const inst = this.inst;
    const gekozen = { ...inst.klassen };
    const klassenDoos = this.klassenKiezer(gekozen);

    const ondertekening = this.h("textarea", { rows: 2, text: inst.ondertekening });
    const cc = this.h("input", { type: "text", value: inst.cc || "" });
    const teLaat = this.h("input", { type: "checkbox", checked: inst.teLaat });
    /* SLB'er per klas: e-mailadres dat in het mailvenster standaard (uit te vinken) in de CC staat. */
    const slb = { ...(inst.slb || {}) };
    const slbDoos = this.h("div", { class: "slb-lijst" });
    const tekenSlb = () => {
      /* Hoofdletters maken niet uit (RV1a = RV1A); de schrijfwijze van Magister gaat voor. */
      for (const k of Object.keys(gekozen)) { const v = ArvReken.slbVan(slb, k); for (const x of Object.keys(slb)) if (x.toLowerCase() === k.toLowerCase()) delete slb[x]; if (v) slb[k] = v; }
      const klassen = [...new Set([...Object.keys(gekozen), ...Object.keys(slb).filter((k) => slb[k])])].sort((a, b) => a.localeCompare(b, "nl", { numeric: true }));
      slbDoos.replaceChildren(...(klassen.length ? klassen.map((k) => this.h("div", { class: "periode-rij" }, [
        this.h("span", { text: k, style: "min-width:90px" }),
        this.h("input", { type: "email", value: slb[k] || "", placeholder: "e-mailadres SLB'er", "aria-label": `E-mailadres SLB'er ${k}`, oninput: (e) => { slb[k] = e.target.value.trim(); } }),
      ])) : [this.h("p", { class: "zacht klein", text: "Kies eerst klassen hierboven." })]));
    };
    tekenSlb();
    const tpls = inst.templates.map((t) => ({ ...t }));
    const tplDoos = this.h("div", { class: "tpl-lijst" });
    const tekenTpls = () => tplDoos.replaceChildren(...tpls.map((t, i) => this.h("details", { class: "tpl" }, [
      this.h("summary", { text: `${i + 1}. ${t.label}` }),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Naam op de knop" }), this.h("input", { type: "text", value: t.label, oninput: (e) => { t.label = e.target.value; } })]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Onderwerp" }), this.h("input", { type: "text", value: t.onderwerp, oninput: (e) => { t.onderwerp = e.target.value; } })]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Bericht" }), this.h("textarea", { rows: 8, text: t.bericht, oninput: (e) => { t.bericht = e.target.value; } })]),
      this.h("button", { class: "link gevaar", text: "Template verwijderen", onclick: () => { tpls.splice(i, 1); tekenTpls(); } }),
    ])));
    tekenTpls();

    const pers = (inst.periodes || []).map((p) => ({ ...p }));
    const perDoos = this.h("div", { class: "periodes" });
    const weekVeld = (p, k) => this.h("input", { type: "number", min: 1, max: 53, value: p[k], class: "week-veld", "aria-label": k === "van" ? "Van week" : "Tot en met week", oninput: (e) => { p[k] = Number(e.target.value); } });
    const tekenPers = () => perDoos.replaceChildren(...pers.map((p, i) => this.h("div", { class: "periode-rij" }, [
      this.h("input", { type: "text", value: p.naam, placeholder: "Naam", "aria-label": "Naam van de periode", oninput: (e) => { p.naam = e.target.value; } }),
      this.h("span", { class: "zacht", text: "wk" }), weekVeld(p, "van"), this.h("span", { class: "zacht", text: "t/m" }), weekVeld(p, "tot"),
      this.h("button", { class: "knop rond", title: "Periode verwijderen", text: "✕", onclick: () => { pers.splice(i, 1); tekenPers(); } }),
    ])));
    tekenPers();

    const bewaar = async () => {
      const oudTeLaat = inst.teLaat;
      const periodes = pers.filter((p) => p.naam.trim() && p.van >= 1 && p.van <= 53 && p.tot >= 1 && p.tot <= 53).map((p) => ({ naam: p.naam.trim(), van: p.van, tot: p.tot }));
      delete inst.vorigeKlassen;
      Object.assign(inst, { klassen: gekozen, ondertekening: ondertekening.value.trim(), cc: cc.value.trim(), slb: Object.fromEntries(Object.entries(slb).filter(([, v]) => v)), teLaat: teLaat.checked, periodes, templates: tpls.filter((t) => t.label || t.onderwerp || t.bericht) });
      await ArvMagister.bewaarInstellingen(inst);
      this.sluitModal();
      this.teken();
      if (Object.keys(gekozen).length) await this.vernieuw({ alles: oudTeLaat !== inst.teLaat });
    };
    this.modal(eersteKeer ? "Welkom: kies je klassen" : "Instellingen", [
      this.h("h3", { text: "Klassen en leerjaren" }),
      this.h("p", { class: "zacht klein", text: "Vink de klassen aan die in het dashboard horen en kies per klas het leerjaar (RV1 t/m RV4). Het leerjaar wordt geraden uit de klasnaam." }),
      klassenDoos,
      this.h("h3", { text: "Periodes" }),
      perDoos,
      this.h("button", { class: "knop", text: "+ Periode toevoegen", onclick: () => { pers.push({ naam: `Periode ${pers.length + 1}`, van: 36, tot: 46 }); tekenPers(); } }),
      this.h("h3", { text: "Tellen" }),
      this.h("label", { class: "schakel" }, [teLaat, " Te laat telt als verzuim (zoals Magisters \"Totaal registraties\")"]),
      this.h("h3", { text: "Mail" }),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Ondertekening (komt op de plek van [ondertekening])" }), ondertekening]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "Standaard CC (optioneel)" }), cc]),
      this.h("div", { class: "veld" }, [this.h("label", { text: "SLB'er per klas (staat aangevinkt in de CC, uit te vinken)" }), slbDoos,
        this.h("button", { class: "link", text: "Lijst bijwerken met de nu aangevinkte klassen", onclick: tekenSlb })]),
      this.h("h3", { text: "Templates" }),
      this.h("p", { class: "zacht klein", text: "In onderwerp en bericht: [naam] = roepnaam, [volledige naam], [klas], [aanwezig] = % aanwezig, [ondertekening]." }),
      tplDoos,
      this.h("div", { class: "rij-knoppen" }, [
        this.h("button", { class: "knop", text: "+ Template toevoegen", onclick: () => { tpls.push({ id: "eigen-" + Date.now(), label: "Nieuwe template", onderwerp: "", bericht: "Beste [naam],\n\n\n\nMet vriendelijke groet,\n[ondertekening]" }); tekenTpls(); tplDoos.lastChild.open = true; } }),
        this.h("button", { class: "knop", text: "Standaardtemplates terugzetten", onclick: () => { tpls.splice(0, tpls.length, ...ARV_TEMPLATES.map((t) => ({ ...t }))); tekenTpls(); } }),
      ]),
      this.h("h3", { text: "Gegevens" }),
      this.h("p", { class: "zacht klein", text: "De opgehaalde registraties staan alleen in deze browser (chrome.storage.local) en gaan nergens anders heen." }),
      this.h("div", { class: "rij-knoppen" }, [
        this.h("button", { class: "knop", text: "Alles opnieuw ophalen", onclick: async () => { this.sluitModal(); this.vernieuw({ alles: true }); } }),
        this.h("button", { class: "knop gevaar", text: "Opgehaalde gegevens wissen", onclick: async () => { if (!confirm("Alle opgehaalde aanwezigheidsgegevens uit deze browser wissen?")) return; await ArvMagister.wis(); this.data = await ArvMagister.data(); this.sluitModal(); this.teken(); } }),
      ]),
    ], [this.h("button", { class: "knop", text: "Annuleren", onclick: () => this.sluitModal() }), this.h("button", { class: "knop primair", text: "Opslaan", onclick: bewaar })], true);
  },
};
