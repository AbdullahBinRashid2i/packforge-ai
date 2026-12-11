"use client";

import { useEffect } from "react";

// Calls onEscape when the Escape key is pressed while `active` is true.
// Used by modals so keyboard users can close them.
export default function useEscapeKey(active, onEscape) {
  useEffect(() => {
    if (!active || !onEscape) return undefined;
    const handler = (event) => {
      if (event.key === "Escape") onEscape();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [active, onEscape]);
}
