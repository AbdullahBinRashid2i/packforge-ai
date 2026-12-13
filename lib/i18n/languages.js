// The languages PackForge can show its screens in.
// English is the source language: every other language file translates
// the English text, so English needs no file of its own.
//
// Why these languages: see docs/LANGUAGES.md (research and sources).
export const LANGUAGES = [
  { code: "en", english: "English", native: "English", dir: "ltr" },
  { code: "es", english: "Spanish", native: "Español", dir: "ltr" },
  { code: "pt", english: "Portuguese", native: "Português", dir: "ltr" },
  { code: "fr", english: "French", native: "Français", dir: "ltr" },
  { code: "ar", english: "Arabic", native: "العربية", dir: "rtl" },
  { code: "ur", english: "Urdu", native: "اردو", dir: "rtl" },
  { code: "hi", english: "Hindi", native: "हिन्दी", dir: "ltr" },
  { code: "id", english: "Indonesian", native: "Bahasa Indonesia", dir: "ltr" },
];

export const DEFAULT_LANGUAGE = "en";
export const STORAGE_KEY = "pf-lang";

export function getLanguage(code) {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

// Turn a browser language like "pt-BR" or "ur-PK" into one of ours, or null.
export function matchLanguage(tag) {
  if (!tag) return null;
  const base = String(tag).toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.some((l) => l.code === base) ? base : null;
}

// Load one language file. Each file is its own small chunk, so a visitor
// only downloads the language they picked.
export async function loadMessages(code) {
  switch (code) {
    case "es": return (await import("./locales/es.json")).default;
    case "pt": return (await import("./locales/pt.json")).default;
    case "fr": return (await import("./locales/fr.json")).default;
    case "ar": return (await import("./locales/ar.json")).default;
    case "ur": return (await import("./locales/ur.json")).default;
    case "hi": return (await import("./locales/hi.json")).default;
    case "id": return (await import("./locales/id.json")).default;
    default: return {};
  }
}
