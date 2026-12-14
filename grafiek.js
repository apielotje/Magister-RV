/* Aanwezigheid RV: lijngrafiek in SVG, zonder bibliotheek.
 *   ArvGrafiek.teken(doos, { weken, reeksen, normen, hoogte })
 *     weken:   ["2026-W36", ...] (x-as)
 *     reeksen: [{ label, groep, kleur, streep, dik, waarden: [pct|null per week], extra: [tekst per week] }]
 *     normen:  [{ waarde, label, kleur }] als stippellijn
 * Bij bewegen over de grafiek: een verticale lijn op de dichtstbijzijnde week en een tooltip met alle waarden. */
var ArvGrafiek = {
  NS: "http://www.w3.org/2000/svg",
  el(naam, attrs = {}, tekst) {
    const n = document.createElementNS(this.NS, naam);
    for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
    if (tekst != null) n.textContent = tekst;
    return n;
  },
  /* Een mooie bovengrens voor de y-as: minstens de hoogste norm plus wat ruimte. */
  plafond(max) {
    for (const s of [10, 15, 20, 25, 30, 40, 50, 60, 80, 100]) if (max <= s) return s;
    return 100;
  },
  teken(doos, { weken, reeksen, normen = [], hoogte = 340 }) {
    doos.replaceChildren();
    if (!weken.length || !reeksen.length) {
      doos.append(Object.assign(document.createElement("div"), { className: "leeg", textContent: "Nog geen gegevens om te tonen." }));
      return;
    }
    const B = Math.max(600, doos.clientWidth || 900), H = hoogte;
    const m = { l: 44, r: 16, t: 14, b: 34 };
    const w = B - m.l - m.r, h = H - m.t - m.b;
    const max = this.plafond(Math.max(1, ...normen.map((n) => n.waarde + 3), ...reeksen.flatMap((r) => r.waarden.filter((v) => v != null))));
    const x = (i) => m.l + (weken.length === 1 ? w / 2 : (i * w) / (weken.length - 1));
    const y = (v) => m.t + h - (v / max) * h;
    const svg = this.el("svg", { viewBox: `0 0 ${B} ${H}`, width: B, height: H, class: "grafiek-svg", role: "img", "aria-label": "Verzuim per week" });

    /* raster en y-as */
    const stap = max <= 20 ? 5 : max <= 50 ? 10 : 20;
    for (let v = 0; v <= max; v += stap) {
      svg.append(this.el("line", { x1: m.l, x2: B - m.r, y1: y(v), y2: y(v), class: "raster" }));
      svg.append(this.el("text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end", class: "as-tekst" }, `${v}%`));
    }
    /* x-as: niet elke week een label als het er veel zijn */
    const elke = Math.max(1, Math.ceil(weken.length / Math.floor(w / 46)));
    weken.forEach((k, i) => { if (i % elke === 0 || i === weken.length - 1) svg.append(this.el("text", { x: x(i), y: H - 12, "text-anchor": "middle", class: "as-tekst" }, ArvReken.weekLabel(k))); });

    /* normlijnen */
    for (const n of normen) {
      if (n.waarde > max) continue;
      svg.append(this.el("line", { x1: m.l, x2: B - m.r, y1: y(n.waarde), y2: y(n.waarde), stroke: n.kleur, class: "norm" }));
      svg.append(this.el("text", { x: B - m.r - 4, y: y(n.waarde) - 4, "text-anchor": "end", fill: n.kleur, class: "norm-tekst" }, n.label));
    }

    /* lijnen: onderbroken waar een week geen lessen had */
    for (const r of reeksen) {
      let pad = "", open = false;
      r.waarden.forEach((v, i) => { if (v == null) { open = false; return; } pad += `${open ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; open = true; });
      svg.append(this.el("path", { d: pad, fill: "none", stroke: r.kleur, "stroke-width": r.dik || 2, "stroke-dasharray": r.streep || null, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      r.waarden.forEach((v, i) => { if (v != null) svg.append(this.el("circle", { cx: x(i), cy: y(v), r: (r.dik || 2) + 0.8, fill: r.kleur })); });
    }

    /* hover */
    const gids = this.el("line", { y1: m.t, y2: m.t + h, class: "gids", visibility: "hidden" });
    svg.append(gids);
    const tip = Object.assign(document.createElement("div"), { className: "tip" });
    tip.hidden = true;
    const vang = this.el("rect", { x: m.l, y: m.t, width: w, height: h, fill: "transparent" });
    svg.append(vang);
    const toon = (ev) => {
      const box = svg.getBoundingClientRect(), px = ((ev.clientX - box.left) / box.width) * B;
      const i = Math.max(0, Math.min(weken.length - 1, Math.round(weken.length === 1 ? 0 : ((px - m.l) / w) * (weken.length - 1))));
      gids.setAttribute("x1", x(i)); gids.setAttribute("x2", x(i)); gids.setAttribute("visibility", "visible");
      const ma = ArvReken.maandagVan(weken[i]);
      const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      const regels = reeksen.filter((r) => r.waarden[i] != null).map((r) => `<div class="tip-regel"><i style="background:${esc(r.kleur)}"></i>${esc(r.label)}<b>${String(r.waarden[i]).replace(".", ",")}%</b></div>${r.extra?.[i] ? `<div class="tip-extra">${esc(r.extra[i])}</div>` : ""}`);
      tip.innerHTML = `<div class="tip-kop">${ArvReken.weekLabel(weken[i])} · ${ma.getUTCDate()} ${["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"][ma.getUTCMonth()]}</div>${regels.join("") || "<div>geen lessen</div>"}`;
      tip.hidden = false;
      /* fixed t.o.v. het venster, zodat de tooltip nooit een scrollbar in de grafiekcontainer maakt;
         past hij rechts of onder niet, dan klapt hij naar links of naar boven */
      const rand = 8, tw = tip.offsetWidth, th = tip.offsetHeight;
      const gx = box.left + (x(i) / B) * box.width;
      let l = gx + 12;
      if (l + tw > window.innerWidth - rand) l = gx - 12 - tw;
      let t = ev.clientY - 20;
      if (t + th > window.innerHeight - rand) t = window.innerHeight - rand - th;
      tip.style.left = `${Math.max(rand, l)}px`;
      tip.style.top = `${Math.max(rand, t)}px`;
    };
    vang.addEventListener("mousemove", toon);
    vang.addEventListener("mouseleave", () => { tip.hidden = true; gids.setAttribute("visibility", "hidden"); });
    doos.append(svg, tip);
  },

  /* Kleine lijn (sparkline) voor in de studentenlijst: % verzuim per week, met de normlijn erachter. */
  mini(waarden, norm, kleur = "#64748b") {
    const B = 90, H = 24, max = Math.max(norm * 2, ...waarden.filter((v) => v != null), 1);
    const svg = this.el("svg", { viewBox: `0 0 ${B} ${H}`, width: B, height: H, class: "mini" });
    const x = (i) => (waarden.length === 1 ? B / 2 : (i * (B - 4)) / (waarden.length - 1) + 2), y = (v) => H - 2 - (Math.min(v, max) / max) * (H - 4);
    svg.append(this.el("line", { x1: 0, x2: B, y1: y(norm), y2: y(norm), class: "mini-norm" }));
    let pad = "", open = false;
    waarden.forEach((v, i) => { if (v == null) { open = false; return; } pad += `${open ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; open = true; });
    svg.append(this.el("path", { d: pad, fill: "none", stroke: kleur, "stroke-width": 1.6 }));
    const laatste = waarden.map((v, i) => [v, i]).filter(([v]) => v != null).pop();
    if (laatste) svg.append(this.el("circle", { cx: x(laatste[1]), cy: y(laatste[0]), r: 2.2, fill: kleur }));
    return svg;
  },
};
