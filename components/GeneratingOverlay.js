"use client";

// Shown over the die-cut while the AI designs the pack, so it never looks
// frozen: a light runs along the cut and fold lines, a warm band sweeps over
// the sheet, and a line of text says what is happening right now.
import { useEffect, useState } from "react";
import { getSvgTextForShape } from "../lib/dielines/boxModel";
import { cleanSvg } from "../lib/security/cleanSvg";

const STEPS = [
  "Reading your description",
  "Choosing colours and fonts",
  "Painting the product picture",
  "Laying out the front panel",
  "Writing the side and back panels",
  "Fitting everything to the die-cut",
  "Adding the finishing touches",
];

// Every line of the die-cut gets the same length (1000), so one CSS dash
// animation runs along all of them at the same pace.
function traceable(svg) {
  return svg
    .replace(/<\?xml[^>]*>/g, "")
    .replace(/<(path|line|polyline|polygon|rect|circle|ellipse)\b/g, '<$1 pathLength="1000"')
    .replace(/<svg\b([^>]*?)\swidth="[^"]*"/, "<svg$1")
    .replace(/<svg\b([^>]*?)\sheight="[^"]*"/, "<svg$1")
    .replace(/<svg\b/, '<svg preserveAspectRatio="xMidYMid meet" width="100%" height="100%"');
}

export default function GeneratingOverlay({ shape, active }) {
  const [svg, setSvg] = useState(null);
  const [step, setStep] = useState(0);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!active) return;
    let gone = false;
    getSvgTextForShape(shape)
      .then((t) => {
        const safe = cleanSvg(t);
        if (!gone) setSvg(safe ? traceable(safe) : null);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [shape, active]);

  useEffect(() => {
    if (!active) return;
    setStep(0);
    setSeconds(0);
    const a = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 4200);
    const b = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [active]);

  if (!active) return null;
  return (
    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-hidden rounded-[inherit] bg-[#FBF5EC]/85 backdrop-blur-[2px]" role="status" aria-live="polite">
      <div className="pf-scan pointer-events-none absolute inset-x-0 h-1/3 bg-[#F2B36B]/20 blur-2xl" aria-hidden="true" />
      {svg && <div className="pf-trace relative h-[58%] w-[80%] max-w-[640px]" aria-hidden="true" dangerouslySetInnerHTML={{ __html: svg }} />}
      <div className="pf-glass-warm relative mt-6 flex items-center gap-3 rounded-full px-5 py-2.5 text-sm font-semibold text-ink">
        <span className="flex gap-1" aria-hidden="true">
          <span className="pf-dot h-1.5 w-1.5 rounded-full bg-primary" />
          <span className="pf-dot h-1.5 w-1.5 rounded-full bg-primary" />
          <span className="pf-dot h-1.5 w-1.5 rounded-full bg-primary" />
        </span>
        <span>Generating design · {STEPS[step]}…</span>
        <span className="tabular-nums text-ink/45">{seconds}s</span>
      </div>
      <p className="relative mt-2 text-xs text-ink/50">This takes about 20 to 60 seconds. You can stay on this page.</p>
    </div>
  );
}
