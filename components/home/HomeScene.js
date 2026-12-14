"use client";

// The first part of the home page: the kitchen shelf scene, one screen tall.
// Scrolling just moves on to the rest of the page (the boxes do not open).
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

const KitchenShelf = dynamic(() => import("./KitchenShelf"), { ssr: false });

export default function HomeScene({ children }) {
  // While a product floats in the middle, the words step back
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    const on = (e) => setFocus(Boolean(e.detail));
    window.addEventListener("pf-shelf-focus", on);
    return () => window.removeEventListener("pf-shelf-focus", on);
  }, []);
  return (
    <section className="relative h-[100svh]" aria-label="PackForge kitchen shelf">
      <div className="pf-kitchen-wall sticky top-0 h-[100svh] overflow-hidden">
        <KitchenShelf />
        <div className={`transition-opacity duration-500 ${focus ? "pointer-events-none opacity-0" : "opacity-100"}`}>
          {children}
        </div>
      </div>
    </section>
  );
}
