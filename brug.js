/* Brug in de pagina zelf (world MAIN): onthoudt de headers van Magisters eigen API-aanroepen en doet op verzoek
 * van de extensie een GET met diezelfde headers. Alleen adressen op het eigen Magister-domein; er gaat niets
 * naar buiten. Zelfde aanpak als content/netlog.js van Docent Tools, maar zonder logboek. */
(() => {
  if (window.__arvBrug) return;
  window.__arvBrug = true;
  let koppen = null, attKop = null;
  /* Aanmelding (Authorization) van Magisters eigen verzoeken aan de aanwezigheidsmodule onthouden, voor als
   * window.fetch die niet (meer) zelf meestuurt. */
  const attApi = (u) => { try { return new URL(u, location.href).host === "attendance.magister.net"; } catch { return false; } };
  const pakAtt = (h) => { try { new Headers(h).forEach((v, n) => { if (n.toLowerCase() === "authorization") attKop = v; }); } catch {} };
  const eigenApi = (u) => { try { const x = new URL(u, location.href); return x.host === location.host && /\/api\//.test(x.pathname); } catch { return false; } };

  const origFetch = window.fetch;
  /* Geen async-functie: Magister (Angular/zone.js) krijgt exact de Promise van de echte fetch terug, wij kijken alleen
   * mee. Een eigen async-laag gaf een andere Promise terug, waardoor delen van Magisters scherm niet meer bijwerkten. */
  window.fetch = function (input, init) {
    const p = origFetch.apply(this, arguments);
    p.then((res) => {
      try {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
        const h = init?.headers || input?.headers;
        if (res.ok && h && attApi(url)) pakAtt(h);
        if (res.ok && h && eigenApi(url)) { const k = {}; new Headers(h).forEach((v, n) => { k[n] = v; }); koppen = k; }
      } catch {}
    }, () => {});
    return p;
  };
  const open = XMLHttpRequest.prototype.open, zet = XMLHttpRequest.prototype.setRequestHeader, send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) { this.__arv = { u, h: {} }; return open.apply(this, arguments); };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) { if (this.__arv) this.__arv.h[k] = v; return zet.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener("loadend", () => {
      try { if (this.__arv && this.status >= 200 && this.status < 300 && attApi(this.__arv.u)) pakAtt(this.__arv.h); } catch {}
      try { if (this.__arv && this.status >= 200 && this.status < 300 && eigenApi(this.__arv.u) && Object.keys(this.__arv.h).length) koppen = { ...this.__arv.h }; } catch {}
    });
    return send.apply(this, arguments);
  };

  /* Overgenomen koppen zonder Accept/Content-Type/Content-Length (hoofdletterongevoelig): anders staan die er dubbel
   * in ("application/json, application/json") en antwoordt Magister met een 500. */
  const basisKoppen = () => Object.fromEntries(Object.entries(koppen || {}).filter(([n]) => !/^(accept|content-type|content-length)$/i.test(n)));
  /* Kruimel "Aanwezigheid" in Magisters kruimelpad (dna-breadcrumbs, ook in shadow roots), na Home. Blijft staan
   * zolang je op leerlingpagina's bent; Magister bouwt het pad soms opnieuw op, dan zetten we hem terug. */
  const diep = (sel, wortel = document) => {
    const hit = wortel.querySelector(sel); if (hit) return hit;
    for (const el of wortel.querySelectorAll("*")) {
      if (el.shadowRoot) { const x = diep(sel, el.shadowRoot); if (x) return x; }
      /* De leerlingpagina staat in een iframe (innerUrl) op hetzelfde domein: daar ook zoeken. */
      if (el.localName === "iframe") { let d = null; try { d = el.contentDocument; } catch {} if (d?.documentElement) { const x = diep(sel, d); if (x) return x; } }
    }
    return null;
  };
  let kruimel = null, kruimelTimer = 0, kruimelStart = 0, kruimelGezien = false;
  const kruimelWeg = () => { clearInterval(kruimelTimer); kruimelTimer = 0; kruimel?.remove(); kruimel = null; };
  const kruimelZet = (tekst) => {
    kruimelWeg(); kruimelStart = Date.now(); kruimelGezien = false;
    kruimelTimer = setInterval(() => {
      if (kruimelGezien && !/leerling/i.test(decodeURIComponent(location.hash))) { kruimelWeg(); return; }
      const pad = diep("dna-breadcrumbs");
      if (!pad) { if (!kruimelGezien && Date.now() - kruimelStart > 5000) { window.postMessage({ type: "arv:kruimel-geen" }, location.origin); kruimelWeg(); } return; }
      kruimelGezien = true;
      if (kruimel?.isConnected && kruimel.parentNode === pad) return;
      const delen = [...pad.querySelectorAll(":scope > dna-breadcrumb")];
      const doc = pad.ownerDocument;   // in het iframe aanmaken, zodat Magisters eigen onderdeel het opbouwt
      kruimel = doc.createElement("dna-breadcrumb");
      kruimel.id = "arv-kruimel";
      const a = doc.createElement("a");
      a.href = "#"; a.textContent = tekst;
      a.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); kruimelWeg(); window.postMessage({ type: "arv:kruimel-klik" }, location.origin); }, true);
      kruimel.append(a);
      if (delen[0]) delen[0].after(kruimel); else pad.prepend(kruimel);
    }, 400);
  };
  window.addEventListener("message", (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.type === "arv:kruimel") kruimelZet(String(e.data.tekst || "Aanwezigheid"));
    else if (e.data.type === "arv:kruimel-weg") kruimelWeg();
  });

  window.addEventListener("message", async (e) => {
    if (e.source !== window || !e.data || !["arv:get", "arv:put", "arv:post", "arv:att"].includes(e.data.type)) return;
    const { id, url, type } = e.data;
    const antwoord = (m) => window.postMessage({ type: "arv:resultaat", id, ...m }, location.origin);
    /* Ziekmeldingen van vandaag uit de aanwezigheidsmodule (een ander domein). Via window.fetch zoals het nu is, zodat
     * Magisters eigen aanmelding meegaat. Alleen lezen, en alleen dit ene adres. */
    if (type === "arv:att") {
      if (!/^https:\/\/attendance\.magister\.net\/api\/v2\/absence-notices\/today\?[\w=&,%.-]*$/.test(String(url))) return antwoord({ status: 0, fout: "adres geweigerd" });
      try {
        let res = await window.fetch(url, { headers: { accept: "application/json" } });
        /* 401: Magister stuurde zelf geen (geldige) aanmelding mee. Opnieuw met de laatst geziene aanmelding voor de
         * aanwezigheidsmodule, of anders die van Magisters eigen API (zelfde account). */
        const kop = attKop || Object.entries(koppen || {}).find(([n]) => /^authorization$/i.test(n))?.[1];
        if (res.status === 401 && kop) res = await origFetch(url, { headers: { accept: "application/json", authorization: kop } });
        let json = null; try { json = await res.json(); } catch {}
        return antwoord({ status: res.status, json });
      } catch (err) { return antwoord({ status: 0, fout: String(err) }); }
    }
    if (!eigenApi(url)) return antwoord({ status: 0, fout: "adres buiten Magister geweigerd" });
    /* Schrijven alleen in het logboek: een item bewerken (PUT) of de zichtbaarheid zetten (PUT .../toegangen), en een
     * nieuw item aanmaken bij één leerling (POST). Verder alleen lezen. */
    const pad = new URL(url, location.href).pathname;
    const put = type !== "arv:get", methode = type === "arv:post" ? "POST" : type === "arv:put" ? "PUT" : "GET";
    if (methode === "PUT" && !/^\/api\/leerlingen\/lvs\/logboekformulieren\/\d+(\/toegangen)?$/.test(pad)) return antwoord({ status: 0, fout: "schrijven alleen naar een logboekitem" });
    if (methode === "POST" && !/^\/api\/leerlingen\/\d+\/lvs\/logboekformulieren$/.test(pad)) return antwoord({ status: 0, fout: "aanmaken alleen in een logboek" });
    try {
      const res = await origFetch(new URL(url, location.href).href, put
        ? { method: methode, credentials: "include", headers: { ...basisKoppen(), Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(e.data.body) }
        : { method: "GET", credentials: "include", headers: { ...basisKoppen(), Accept: /\/foto$/.test(pad) ? "image/*" : "application/json" } });
      /* Pasfoto: als data-URL terug (alleen afbeeldingen). */
      if (/^image\//.test(res.headers.get("content-type") || "")) {
        const blob = await res.blob();
        const dataUrl = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ok(null); fr.readAsDataURL(blob); });
        return antwoord({ status: res.status, json: null, dataUrl });
      }
      let json = null; try { json = await res.json(); } catch {}
      antwoord({ status: res.status, json, fout: res.ok ? undefined : (json?.omschrijving ? `${json.omschrijving}${json.foutcode ? " (" + json.foutcode + ")" : ""}` : json?.message || json?.Message || json?.title || json?.detail || undefined), retryAfter: res.headers.get("Retry-After"), metKoppen: !!koppen });
    } catch (err) { antwoord({ status: 0, fout: String(err) }); }
  });
})();
