"use client";

// Holds the chosen language for the whole app.
// - Remembers the choice in localStorage ("pf-lang").
// - First visit: uses the browser's language if we have it, else English.
// - Sets <html lang> and <html dir> (rtl for Arabic and Urdu), so the
//   layout mirrors and voice input / screen readers use the right language.
// - Starts the DomTranslator that swaps English screen text for the
//   chosen language (see lib/i18n/translator.js).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_LANGUAGE, STORAGE_KEY, getLanguage, loadMessages, matchLanguage } from "../../lib/i18n/languages";
import { DomTranslator, compileMessages, translateText } from "../../lib/i18n/translator";

const LanguageContext = createContext({
  lang: DEFAULT_LANGUAGE,
  dir: "ltr",
  setLang: () => {},
  t: (s) => s,
});

export function useLanguage() {
  return useContext(LanguageContext);
}

function pickStartLanguage() {
  try {
    const saved = matchLanguage(localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch {}
  for (const tag of navigator.languages || [navigator.language]) {
    const m = matchLanguage(tag);
    if (m) return m;
  }
  return DEFAULT_LANGUAGE;
}

// Fill {0}, {1} in a string.
function fill(s, vars) {
  if (!vars) return s;
  return s.replace(/\{(\d)\}/g, (_, n) => (vars[n] ?? ""));
}

export default function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(DEFAULT_LANGUAGE);
  const [compiled, setCompiled] = useState(null);
  const translator = useRef(null);
  const compiledRef = useRef(null);
  const englishTitle = useRef(null);

  // Start once, after React has finished hydrating the page.
  useEffect(() => {
    translator.current = new DomTranslator();
    translator.current.start(document.body);
    setLangState(pickStartLanguage());

    // Browser pop-ups (confirm / prompt / alert) are not part of the page,
    // so translate their message here.
    const native = { confirm: window.confirm, prompt: window.prompt, alert: window.alert };
    const tr = (m) => (typeof m === "string" ? translateText(compiledRef.current, m) ?? m : m);
    window.confirm = (m) => native.confirm.call(window, tr(m));
    window.alert = (m) => native.alert.call(window, tr(m));
    window.prompt = (m, d) => native.prompt.call(window, tr(m), d);

    return () => {
      translator.current?.stop();
      Object.assign(window, native);
    };
  }, []);

  // Apply a language: html lang/dir, then load and apply its words.
  useEffect(() => {
    const info = getLanguage(lang);
    const html = document.documentElement;
    html.lang = info.code;
    html.dir = info.dir;
    let cancelled = false;
    loadMessages(lang).then((messages) => {
      if (cancelled) return;
      const c = Object.keys(messages).length ? compileMessages(messages) : null;
      compiledRef.current = c;
      setCompiled(c);
      translator.current?.setMessages(messages);
      if (englishTitle.current == null) englishTitle.current = document.title;
      document.title = translateText(c, englishTitle.current) ?? englishTitle.current;
    });
    return () => { cancelled = true; };
  }, [lang]);

  const setLang = useCallback((code) => {
    const next = matchLanguage(code) || DEFAULT_LANGUAGE;
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    setLangState(next);
  }, []);

  // t("Save") or t("Download {0}", ["PDF"]) for code that needs a string,
  // e.g. text drawn on a canvas or sent somewhere else.
  const t = useCallback((s, vars) => {
    const tr = translateText(compiled, s);
    return fill(tr ?? s, vars);
  }, [compiled]);

  const value = useMemo(() => ({ lang, dir: getLanguage(lang).dir, setLang, t }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
