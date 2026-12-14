# Aanwezigheid RV voor Magister

Een kleine, losse Chrome/Edge-extensie, geïnspireerd op Docent Tools en op het dashboard van
rubenkoops.nl/aanwezigheid. Alles draait lokaal: de gegevens komen rechtstreeks uit Magister (met je eigen login)
en blijven in de opslag van deze browser.

## Wat zit erin

- **Aandachtslijst**: per leerjaar (RV1 t/m RV4) het verzuim van de laatste week, ON / GE / Totaal, met kleuren
  volgens de norm en een trendpijl (laatste 2 weken tegen de 2 ervoor, ±5 procentpunt).
- **Grafiek "Verzuim per week"**: één lijngrafiek met per leerjaar (of per klas) ON, GE en/of Totaal, met
  stippellijnen voor de normen (ON ≤ 5%, GE ≤ 15%, totaal ≤ 20%). Beweeg over de grafiek voor de cijfers per week.
- **Studentenlijst**: per student lessen, % aanwezig, ON, GE, totaal en een minigrafiek van de laatste 8 weken.
  Sorteren, zoeken, filteren op leerjaar of klas, periode kiezen, alleen wie boven de norm zit.
- **✉ per student**: kies een template (de vijf uit MARV: Mis je vandaag, Paar keer gemist, Opnieuw afwezig,
  Ziekmelding, Afwezig + examen), pas aan wat je wilt en open de mail als concept in de **Outlook-app** (mailto) of
  **Outlook op het web**. Er wordt nooit iets automatisch verstuurd.
- **Instellingen**: welke klassen en welk leerjaar per klas, je ondertekening, een standaard-CC, of te laat meetelt,
  en de templates zelf (bewerken, toevoegen, terugzetten).

## Hoe wordt er gerekend

Per student per les één categorie: afwezig (absent, ziek, uitgestuurd) als ON of GE volgens Magisters
"geoorloofd", anders te laat (telt standaard mee, zoals Magisters "Totaal registraties"; uit te zetten).
Vrijstelling en vervallen lessen tellen niet mee. Per week: `% = aantal / lessen die de studenten die week hadden`.
Anders dan op rubenkoops.nl/aanwezigheid is de noemer dus het echte aantal lessen uit het rooster, niet het
rooster-maximum; een % komt daardoor nooit boven de 100.

## Installeren

1. `chrome://extensions` (of `edge://extensions`), zet **Ontwikkelaarsmodus** aan.
2. **Uitgepakte extensie laden** en kies deze map (`aanwezigheid-rv`, met `manifest.json`).
3. Open Magister, klik eerst ergens in Magister (zodat de extensie je login kan meegebruiken) en klik dan op
   **📊 Aanwezigheid** rechtsonder, op het extensie-icoon, of druk op **Alt+Shift+A**.
4. De eerste keer kies je de klassen (het filter staat op "RV") en controleer je het leerjaar per klas.

De eerste keer wordt het hele schooljaar opgehaald (twee aanvragen per student, in een rustig tempo); daarna
alleen de laatste twee weken. Na 4 uur ververst het dashboard vanzelf bij openen.

## Bestanden

```
manifest.json   Manifest V3
brug.js         in de pagina: Magisters eigen API-headers meegebruiken (alleen het eigen Magister-domein)
reken.js        rekenkern, normen en standaardtemplates (getest in tests/aanwezigheid-rv.test.js)
magister.js     klassen, leerlingen en registraties ophalen; opslag
grafiek.js      SVG-lijngrafiek en minigrafiek, zonder bibliotheek
dashboard.js    het dashboard, de mail-modal en de instellingen
start.js        de knop rechtsonder; background.js: icoon en sneltoets
```
