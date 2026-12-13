"use client";

// Language menu: a globe button that opens a list of languages, each
// written in its own language so people can find theirs.
import { useEffect, useRef, useState } from "react";
import { LANGUAGES } from "../../lib/i18n/languages";
import { useLanguage } from "./LanguageProvider";

export default function LanguageSwitcher({ dark = false, compact = false, className = "", up = false }) {
  const { lang, setLang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const current = LANGUAGES.find((l) => l.code === lang) || LANGUAGES[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const btn = dark
    ? "border border-white/20 text-white hover:bg-white/10"
    : "border border-primary/15 bg-white/70 text-ink/80 hover:text-primary hover:bg-primary/5";

  return (
    <div ref={box} className={`relative ${className}`} translate="no">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t("Language: {0}", [current.native])}
        title={t("Language")}
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold cursor-pointer transition-colors ${btn}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
        </svg>
        {!compact && <span>{current.native}</span>}
        {compact && <span className="uppercase text-xs">{current.code}</span>}
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={t("Language")}
          className={`absolute end-0 z-50 min-w-52 overflow-hidden rounded-2xl border border-primary/10 bg-white py-1.5 text-ink shadow-xl ${up ? "bottom-full mb-2" : "top-full mt-2"}`}
        >
          {LANGUAGES.map((l) => (
            <li key={l.code}>
              <button
                type="button"
                role="option"
                aria-selected={l.code === lang}
                lang={l.code}
                dir={l.dir}
                onClick={() => { setLang(l.code); setOpen(false); }}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-start text-sm cursor-pointer hover:bg-primary/5 ${l.code === lang ? "font-bold text-primary" : ""}`}
              >
                <span>{l.native}</span>
                <span className="text-xs text-ink/50" dir="ltr">{l.english}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Small floating language button for full-screen pages that have their
// own top bar (the editor), shown in the bottom corner.
export function FloatingLanguageSwitcher() {
  return (
    <div className="fixed bottom-4 start-4 z-[60] print:hidden">
      <LanguageSwitcher compact up />
    </div>
  );
}
