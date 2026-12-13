"use client";

// The tall first part of the home page. The kitchen stays fixed on screen
// (sticky) while the page scrolls past it, so scrolling drives the boxes
// opening and closing before the rest of the page comes up.
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const KitchenShelf = dynamic(() => import("./KitchenShelf"), { ssr: false });

export default function HomeScene({ children }) {
  const scrollRef = useRef(null);
  // While a product floats in the middle, the words step back
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    const on = (e) => setFocus(Boolean(e.detail));
    window.addEventListener("pf-shelf-focus", on);
    return () => window.removeEventListener("pf-shelf-focus", on);
  }, []);
  return (
    <section ref={scrollRef} className="relative h-[200vh]" aria-label="PackForge kitchen shelf">
      <div className="pf-kitchen-wall sticky top-0 h-[100svh] overflow-hidden">
        <KitchenShelf scrollRef={scrollRef} />
        <div className={`transition-opacity duration-500 ${focus ? "pointer-events-none opacity-0" : "opacity-100"}`}>
          {children}
        </div>
        <div className={`pointer-events-none absolute inset-x-0 bottom-5 z-10 flex justify-center transition-opacity ${focus ? "opacity-0" : ""}`}>
          <span className="pf-glass-warm pf-float-y rounded-full px-4 py-2 text-xs font-semibold text-ink/70">Scroll to open the boxes ↓</span>
        </div>
      </div>
    </section>
  );
}
