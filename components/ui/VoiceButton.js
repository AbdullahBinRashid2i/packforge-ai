"use client";

// Voice typing for prompt boxes.
//
// Uses the browser's built-in speech recognition (Web Speech API).
// - Chrome, Edge, Safari and most Android/iOS browsers have it.
// - Firefox does not, so we show a short message instead of a broken button.
// The browser asks for microphone permission the first time. If the user
// says no, we explain how to allow it again (we never force it).
//
// The spoken words are written into the SAME box (through onText), so the
// user can read and fix them before pressing Generate.

import { useCallback, useEffect, useRef, useState } from "react";

// Only one box listens at a time. Starting a new one stops the old one.
let activeStop = null;

function getRecognitionClass() {
  if (typeof window === "undefined") return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

// Speak in the app's language (the <html lang> attribute, set by the
// language picker), using the browser's region when it matches
// (e.g. "en" + browser "en-GB" -> "en-GB"). Otherwise a common region.
const DEFAULT_REGION = {
  en: "en-US", es: "es-ES", pt: "pt-BR", fr: "fr-FR",
  ar: "ar-SA", ur: "ur-PK", hi: "hi-IN", id: "id-ID",
};
function pickLanguage() {
  if (typeof document === "undefined") return "en-US";
  const pageLang = (document.documentElement.lang || "").trim().toLowerCase();
  const browserLang = (typeof navigator !== "undefined" && navigator.language) || "";
  if (!pageLang) return browserLang || "en-US";
  if (pageLang.includes("-")) return pageLang;
  if (browserLang.toLowerCase().startsWith(pageLang + "-")) return browserLang;
  return DEFAULT_REGION[pageLang] || pageLang;
}

const MESSAGES = {
  unsupported: "Voice typing is not available in this browser. Please use Chrome, Edge or Safari, or type your prompt.",
  insecure: "Voice typing needs a secure (https) page.",
  blocked: "Microphone is blocked. Click the lock icon next to the web address, allow the microphone, then try again.",
  noMic: "No microphone was found. Plug one in or check your sound settings.",
  noSpeech: "We did not hear anything. Click the mic and speak again.",
  network: "Voice typing needs an internet connection. Check your connection and try again.",
  failed: "Voice typing stopped unexpectedly. Please try again.",
  full: "The box is full. Remove some words to add more.",
};

function joinText(base, spoken) {
  const s = spoken.trim();
  if (!s) return base;
  if (!base) return s.charAt(0).toUpperCase() + s.slice(1);
  return /\s$/.test(base) ? base + s : `${base} ${s}`;
}

/**
 * Props:
 *  value      current text of the box
 *  onText     (newText) => void, called while speaking and when done
 *  maxLength  optional, same limit as the box
 *  size       "sm" (small panels) or "md"
 *  tipSide    where the help message shows: "bottom" (default) or "top"
 *  className  extra classes for positioning
 */
export default function VoiceButton({ value = "", onText, maxLength, size = "md", tipSide = "bottom", className = "" }) {
  const [supported, setSupported] = useState(true);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const recRef = useRef(null);
  const baseRef = useRef("");
  const finalRef = useRef("");
  const valueRef = useRef(value);
  const onTextRef = useRef(onText);
  const msgTimer = useRef(null);
  valueRef.current = value;
  onTextRef.current = onText;

  useEffect(() => {
    setSupported(Boolean(getRecognitionClass()));
    return () => {
      clearTimeout(msgTimer.current);
      if (recRef.current) {
        try { recRef.current.abort(); } catch {}
      }
    };
  }, []);

  const showMessage = useCallback((text, ms = 6000) => {
    setMessage(text);
    clearTimeout(msgTimer.current);
    if (text && ms) msgTimer.current = setTimeout(() => setMessage(""), ms);
  }, []);

  const push = useCallback(
    (interim) => {
      let next = joinText(baseRef.current, `${finalRef.current} ${interim}`);
      if (maxLength && next.length > maxLength) {
        next = next.slice(0, maxLength);
        showMessage(MESSAGES.full);
      }
      onTextRef.current?.(next);
    },
    [maxLength, showMessage]
  );

  const stop = useCallback(() => {
    if (recRef.current) {
      try { recRef.current.stop(); } catch {}
    }
  }, []);

  const start = useCallback(async () => {
    const Recognition = getRecognitionClass();
    if (!Recognition) {
      setSupported(false);
      showMessage(MESSAGES.unsupported, 9000);
      return;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      showMessage(MESSAGES.insecure, 9000);
      return;
    }
    // If the user already blocked the mic, say so instead of failing silently.
    try {
      const status = await navigator.permissions?.query({ name: "microphone" });
      if (status?.state === "denied") {
        showMessage(MESSAGES.blocked, 10000);
        return;
      }
    } catch {
      // Some browsers (Safari, older Firefox) cannot query the mic. That is fine.
    }

    if (activeStop) activeStop();

    const rec = new Recognition();
    rec.lang = pickLanguage();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    baseRef.current = valueRef.current || "";
    finalRef.current = "";

    rec.onstart = () => {
      setListening(true);
      showMessage("");
    };
    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) finalRef.current = `${finalRef.current} ${piece}`.trim();
        else interim += piece;
      }
      push(interim);
    };
    rec.onerror = (event) => {
      const map = {
        "not-allowed": MESSAGES.blocked,
        "service-not-allowed": MESSAGES.blocked,
        "audio-capture": MESSAGES.noMic,
        "no-speech": MESSAGES.noSpeech,
        network: MESSAGES.network,
        "language-not-supported": MESSAGES.unsupported,
      };
      if (event.error === "aborted") return;
      showMessage(map[event.error] || MESSAGES.failed, 10000);
    };
    rec.onend = () => {
      setListening(false);
      push("");
      if (recRef.current === rec) recRef.current = null;
      if (activeStop === stopThis) activeStop = null;
    };

    const stopThis = () => {
      try { rec.stop(); } catch {}
    };
    recRef.current = rec;
    activeStop = stopThis;

    try {
      rec.start();
    } catch {
      showMessage(MESSAGES.failed);
      recRef.current = null;
      activeStop = null;
    }
  }, [push, showMessage]);

  const toggle = () => (listening ? stop() : start());

  const dim = size === "sm" ? "h-7 w-7" : "h-9 w-9";
  const icon = size === "sm" ? 14 : 17;
  const label = listening ? "Stop voice typing" : supported ? "Speak your prompt" : "Voice typing not available in this browser";

  return (
    // "absolute ..." from the parent places the button inside the box;
    // otherwise it sits in the row. Either way it anchors its own message.
    <span className={`${/\b(absolute|fixed)\b/.test(className) ? "" : "relative"} inline-flex shrink-0 ${className}`}>
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-pressed={listening}
        title={label}
        data-voice-button=""
        className={`${dim} inline-flex items-center justify-center rounded-full border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          listening
            ? "border-red-500 bg-red-500 text-white shadow-[0_0_0_4px_rgba(239,68,68,0.18)] animate-pulse"
            : supported
              ? "border-primary/20 bg-white text-primary hover:bg-primary/10"
              : "border-ink/10 bg-white text-ink/35 hover:bg-ink/5"
        }`}
      >
        {listening ? (
          <svg width={icon} height={icon} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <rect x="7" y="7" width="10" height="10" rx="2" />
          </svg>
        ) : (
          <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7" />
            {!supported && <path d="M4 4l16 16" />}
          </svg>
        )}
      </button>
      {(message || listening) && (
        <span
          role="status"
          aria-live="polite"
          className={`absolute right-0 z-50 w-max max-w-[240px] rounded-lg px-2.5 py-1.5 text-[11px] leading-snug shadow-lg ${
            tipSide === "top" ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]"
          } ${message ? "bg-ink text-white" : "bg-red-500 text-white"}`}
        >
          {message || "Listening… speak now, click again to stop"}
        </span>
      )}
    </span>
  );
}
