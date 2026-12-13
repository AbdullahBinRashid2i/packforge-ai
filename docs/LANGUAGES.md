# PackForge languages

PackForge ships in English plus 7 languages. Pick one from the globe button in the top bar
(on the editor it sits in the bottom corner). The choice is saved in the browser; on a
first visit the app picks the visitor's browser language if we support it.

| Code | Language | Script / direction | Why |
|------|----------|--------------------|-----|
| en | English | Latin, LTR | Default. About half of all web content; US is Canva's biggest market (21%). |
| es | Spanish | Latin, LTR | 2nd most used content language on the web (6%); Mexico, Spain, Latin America. |
| pt | Portuguese (Brazil) | Latin, LTR | Brazil is the No. 2 country for design tools like Canva (7.6% of traffic). |
| fr | French | Latin, LTR | 334M speakers; France, Canada, North and West Africa. |
| ar | Arabic | Arabic, RTL | 335M speakers, 5% of internet users; big food, dates and sweets packaging market in MENA. |
| ur | Urdu | Nastaliq, RTL | Our home market (Pakistan), 246M speakers. |
| hi | Hindi | Devanagari, LTR | 611M speakers; India is Canva's No. 3 market (7.2%) and growing fast. |
| id | Indonesian | Latin, LTR | 255M speakers; Indonesia is Canva's No. 4 market (4.4%). |

Left out for now: Chinese (huge, but mostly a separate web ecosystem and small share of
web content), German and Japanese (high web share but small overlap with our small-business
target). Any of them can be added later the same way.

## Sources
- W3Techs content languages (via Wikipedia, Dec 2025): https://en.wikipedia.org/wiki/Languages_used_on_the_Internet , https://w3techs.com/technologies/topsite/content_language
- Ethnologue 2026 total speakers: https://en.wikipedia.org/wiki/List_of_languages_by_total_number_of_speakers
- Canva traffic by country, Nov 2026 (Semrush): https://www.semrush.com/website/canva.com/overview
- Canva India growth: https://www.deccanherald.com/india/canva-hopes-to-make-india-its-top-market-creators-ai-boom-driving-growth-country-manager-3775679

## How it works
- `lib/i18n/locales/xx.json` holds one file per language. The key is the exact English text
  shown in the app, the value is the translation. `{0}`, `{1}` stand for numbers or names.
- `components/i18n/LanguageProvider.js` sets `<html lang dir>` (RTL for Arabic and Urdu) and
  starts `lib/i18n/translator.js`, which swaps visible English text, placeholders, tooltips
  and pop-up messages for the chosen language. Typed text, the design canvas and exported
  files are never changed.
- To translate a new piece of text: add `"English text": "translation"` to each locale file.
  Text with no entry simply stays in English.
- To add a language: add it to `LANGUAGES` in `lib/i18n/languages.js`, add `locales/xx.json`,
  and (for a new script) a font in `app/layout.js` + `app/globals.css`.

## Needs a native-speaker check
All translations were written by AI (Claude), not a professional translator. Before a real
launch, have a native speaker review each file, especially Urdu, Arabic and Hindi wording,
and packaging terms such as die-cut, dieline, flap, tuck, bleed and fold line.
