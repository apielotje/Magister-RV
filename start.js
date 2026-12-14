/* Aanwezigheid RV: twee items onderaan Magisters hoofdmenu (Aanwezigheid en Bellen), en openen via het
 * extensie-icoon of Alt+Shift+A. Het menu-item is een kopie van een bestaand item, zodat de opmaak klopt.
 * Is het menu er (nog) niet, dan staat er een knop rechtsonder. */
(() => {
  if (window.top !== window || window.__arvStart) return;
  window.__arvStart = true;

  const ITEMS = [
    { id: "arv-menu-aanwezigheid", pagina: "overzicht", titel: "Dashboard", icoon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>' },
    { id: "arv-menu-lessen", pagina: "lessen", titel: "Lessen", icoon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3h6v3H9z"/><path d="M9 13l2 2 4-4"/></svg>' },
    { id: "arv-menu-bellen", pagina: "bellen", titel: "Bellen", icoon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>' },
  ];

  /* Een kaal exemplaar van een menu-item: zonder id's, Angular-attributen, submenu's en markering. */
  const kaal = (li) => {
    const c = li.cloneNode(true);
    for (const n of [c, ...c.querySelectorAll("*")]) for (const a of [...n.attributes]) if (/^(id|ng-|data-ng-|ui-|data-ui-|target|title|aria-current|routerlink|ng-reflect|_ngcontent|_nghost)/i.test(a.name)) n.removeAttribute(a.name);
    c.querySelectorAll("ul, .popup-menu, .dot, .badge").forEach((x) => x.remove());
    c.classList.remove("active", "expanded", "selected"); c.style.display = "";
    const a = [...c.children].find((x) => x.localName === "a");
    a?.classList.remove("active", "selected");
    return c;
  };
  const naamVan = (li) => { const a = [...li.children].find((c) => c.localName === "a"); return (a?.querySelector("span.caption") || a)?.textContent.trim() || ""; };

  const menuItem = (ul, { id, pagina, titel, icoon, klik }) => {
    if (ul.querySelector(`:scope > #${id}`)) return ul.querySelector(`:scope > #${id}`);
    const items = [...ul.querySelectorAll(":scope > li:not([id^='arv-menu-'])")].filter((li) => li.style.display !== "none" && [...li.children].some((c) => c.localName === "a"));
    const bron = items.filter((li) => !li.querySelector("ul")).pop() || items.pop();
    if (!bron) return;
    const li = kaal(bron);
    li.id = id;
    const a = [...li.children].find((c) => c.localName === "a");
    a.setAttribute("href", "#"); a.setAttribute("title", titel);
    const tekst = a.querySelector("span.caption") || [...a.children].find((c) => c.localName === "span");
    if (tekst) tekst.textContent = titel; else a.append(Object.assign(document.createElement("span"), { className: "caption", textContent: titel }));
    /* Icoon: op de plek en in de maat van het icoon van het voorbeeld. */
    const oud = [...a.children].find((c) => c !== tekst);
    const maat = oud?.getBoundingClientRect();
    const ico = Object.assign(document.createElement("i"), { className: "arv-menu-ico", innerHTML: icoon });
    ico.setAttribute("aria-hidden", "true");
    ico.style.cssText = `display:inline-flex;align-items:center;justify-content:center;flex:none;font-style:normal;width:${Math.round(maat?.width || 20)}px;height:${Math.round(maat?.height || 20)}px;`;
    if (oud) oud.replaceWith(ico); else a.prepend(ico);
    a.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); klik ? klik() : ArvDash.openPagina(pagina); }, true);
    ul.append(li);
    return li;
  };

  const knop = document.createElement("button");
  knop.id = "arv-knop";
  knop.type = "button";
  knop.title = "Aanwezigheid RV (Alt+Shift+A)";
  knop.textContent = "📊 Aanwezigheid";
  knop.addEventListener("click", () => ArvDash.openPagina("overzicht"));

  /* Menu-items van Magister die weinig gebruikt worden: verborgen, en bereikbaar via het klapmenu "Meer" onderaan.
   * In "Meer" staan kopieën; een klik daarop klikt het echte (verborgen) item, zodat Magister gewoon navigeert. */
  const VERBORGEN = ["opp", "portfolio", "elo", "keuzewerktijd", "toestemmingen", "leermiddelen", "activiteiten"];
  const CHEVRON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  let meerOpen = localStorage.getItem("arv:meer-open") === "1";
  const verberg = (ul) => {
    const echt = [];
    for (const li of ul.querySelectorAll(":scope > li:not([id^='arv-menu-'])")) {
      const naam = naamVan(li).toLowerCase();
      if (!VERBORGEN.includes(naam)) continue;
      if (li.style.display !== "none") li.style.display = "none";
      echt.push(li);
    }
    return echt.sort((a, b) => VERBORGEN.indexOf(naamVan(a).toLowerCase()) - VERBORGEN.indexOf(naamVan(b).toLowerCase()));
  };
  const meerMenu = (ul, echt) => {
    if (!echt.length) { ul.querySelectorAll(":scope > #arv-menu-meer, :scope > .arv-meer-sub").forEach((x) => x.remove()); return; }
    const meer = menuItem(ul, { id: "arv-menu-meer", titel: "Meer", icoon: CHEVRON, klik: () => { meerOpen = !meerOpen; localStorage.setItem("arv:meer-open", meerOpen ? "1" : "0"); meerMenu(ul, verberg(ul)); } });
    if (!meer) return;
    const ico = meer.querySelector(".arv-menu-ico svg");
    if (ico) { ico.style.transition = "transform .15s"; ico.style.transform = meerOpen ? "rotate(180deg)" : ""; }
    meer.querySelector("a")?.setAttribute("aria-expanded", String(meerOpen));
    /* Kopieën direct onder "Meer", in de volgorde van VERBORGEN. */
    let na = meer;
    for (const li of echt) {
      const id = `arv-menu-sub-${naamVan(li).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      let sub = ul.querySelector(`:scope > #${id}`);
      if (!sub) {
        sub = kaal(li); sub.id = id; sub.classList.add("arv-meer-sub");
        sub.querySelector("a")?.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); [...li.children].find((c) => c.localName === "a")?.click(); }, true);
      }
      if (na.nextElementSibling !== sub) na.after(sub);
      sub.style.display = meerOpen ? "" : "none";
      sub.classList.toggle("active", li.classList.contains("active"));
      na = sub;
    }
  };

  const begin = Date.now();
  setTimeout(() => plaats(), 8100);
  const plaats = () => {
    const ul = document.querySelector("ul.main-menu");
    if (ul) {
      const echt = verberg(ul);
      ITEMS.forEach((it) => menuItem(ul, it));
      meerMenu(ul, echt);
      if (!ul.__arv) {
        ul.__arv = true;
        /* Een ander menu-item gekozen: ons venster en de terugknop gaan dicht. */
        ul.addEventListener("click", (e) => { if (e.target.closest?.("a") && !e.target.closest("[id^='arv-menu-']")) { ArvDash.sluit(); ArvDash.verbergTerug(); } }, true);
      }
      knop.remove();
    } else if (document.body && !knop.isConnected && Date.now() - begin > 8000) document.body.append(knop);   // pas als het menu na 8 s nog niet bestaat
    ArvDash.markeerMenu?.();
  };
  plaats();
  let wacht = 0;
  new MutationObserver(() => { if (!wacht) wacht = requestAnimationFrame(() => { wacht = 0; plaats(); }); }).observe(document.documentElement, { childList: true, subtree: true });
  /* Iets in Magister zelf gebruiken (zoekveld, ander adres): ons venster gaat dicht, zodat je ziet wat je doet. */
  document.addEventListener("focusin", (e) => {
    const t = e.composedPath?.()[0] || e.target;   // ook velden in Magisters eigen onderdelen (shadow roots)
    if (e.composedPath?.().includes(ArvDash.host)) return;
    if (!ArvDash.host?.isConnected || t === ArvDash.host || t.closest?.("[id^='arv-']")) return;
    if (t.matches?.("input, textarea, select, [contenteditable='true']")) ArvDash.sluit();
  }, true);
  window.addEventListener("hashchange", () => { if (ArvDash.host?.isConnected) ArvDash.sluit(); });
  ArvDash.achtergrondStart();
  chrome.runtime.onMessage.addListener((m) => { if (m?.type === "arv:wissel") ArvDash.wissel(); });
})();
