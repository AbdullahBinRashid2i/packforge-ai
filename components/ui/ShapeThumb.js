"use client";

import { useEffect, useState } from "react";

// Small preview of a die-cut template for the "Box shapes" cards.
// The template SVGs are drawn at full print size with 1-unit strokes, so as a
// tiny <img> their lines fade to almost nothing. Drawing the SVG inline lets CSS
// keep a fixed, visible line width (see .pf-shape-thumb in globals.css).
const cache = new Map();

export default function ShapeThumb({ src, className = "" }) {
  const [svg, setSvg] = useState(() => cache.get(src) || "");

  useEffect(() => {
    if (cache.has(src)) {
      setSvg(cache.get(src));
      return undefined;
    }
    let active = true;
    fetch(src)
      .then((res) => (res.ok ? res.text() : ""))
      .then((text) => {
        // Only our own template files are loaded here; keep the <svg> element only.
        const match = text.match(/<svg[\s\S]*<\/svg>/i);
        const clean = match ? match[0].replace(/<script[\s\S]*?<\/script>/gi, "") : "";
        cache.set(src, clean);
        if (active) setSvg(clean);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [src]);

  return (
    <span
      aria-hidden="true"
      className={`pf-shape-thumb ${className}`}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
