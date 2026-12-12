"use client";

import { useEffect, useRef } from "react";

// Shared frame for every pop-up window (modal) in the editor.
// - Tells screen readers it is a dialog, and which heading is its title.
// - Esc or a click on the dark background closes it (unless busy, e.g. while exporting).
// - Moves keyboard focus into the window when it opens, and back where it was when it closes.
export default function ModalShell({
  onClose,
  labelledBy,
  busy = false,
  overlayClassName = "",
  panelClassName = "",
  children,
}) {
  const panelRef = useRef(null);
  const busyRef = useRef(busy);
  const closeRef = useRef(onClose);
  busyRef.current = busy;
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    panelRef.current?.focus();

    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (!busyRef.current) closeRef.current?.();
    };
    // Capture phase, so Esc closes the window before the editor sees the key
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (previous && typeof previous.focus === "function") previous.focus();
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 ${overlayClassName}`}
      onMouseDown={(e) => {
        // Only a click on the dark background itself, not inside the window
        if (e.target === e.currentTarget && !busy) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`focus:outline-none ${panelClassName}`}
      >
        {children}
      </div>
    </div>
  );
}
