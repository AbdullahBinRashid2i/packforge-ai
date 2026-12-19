"use client";

import { useEffect, useRef, useState } from "react";

// A real-time 3D box made with CSS 3D transforms (no extra library).
// - length x width x height set its shape (any unit, only the ratio matters)
// - images (optional) put the design on each face: front, back, left, right, top, bottom
// - drag with the mouse or a finger to turn it; it turns slowly by itself when idle
export default function Box3DCss({
  length = 100,
  width = 50,
  height = 150,
  images = null,
  sheetUrl = null,
  color = "#FAF6EE", // plain card look matching Box3DViewer until there is a design
  topFlipped = false,
  boxType = null,
  size = 260,
  autoRotate = true,
  showLabel = true,
  unit = "mm",
  className = "",
}) {
  const [rot, setRot] = useState({ x: -18, y: -35 });
  const dragRef = useRef(null);
  const idleRef = useRef(true);
  const idleTimerRef = useRef(null);
  const reduceMotionRef = useRef(false);

  useEffect(() => {
    reduceMotionRef.current =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  }, []);

  // Slow spin when nobody is dragging
  useEffect(() => {
    if (!autoRotate) return;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(64, now - last);
      last = now;
      if (idleRef.current && !reduceMotionRef.current) {
        setRot((r) => ({ ...r, y: r.y + dt * 0.012 }));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoRotate]);

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    dragRef.current = { x: e.clientX, y: e.clientY };
    idleRef.current = false;
  };
  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current = { x: e.clientX, y: e.clientY };
    setRot((r) => ({
      x: Math.max(-80, Math.min(80, r.x - dy * 0.45)),
      y: r.y + dx * 0.5,
    }));
  };
  const onPointerUp = () => {
    dragRef.current = null;
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    // Wait a moment before spinning again so the user can look
    idleTimerRef.current = setTimeout(() => {
      idleTimerRef.current = null;
      if (!dragRef.current) idleRef.current = true;
    }, 2500);
  };

  useEffect(() => {
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, []);

  const L = Math.max(1, Number(length) || 1);
  const W = Math.max(1, Number(width) || 1);
  const H = Math.max(1, Number(height) || 1);
  const k = (size * 0.74) / Math.hypot(L, W, H);
  const l = L * k;
  const w = W * k;
  const h = H * k;
  const hasHangTab = boxType === "hang-tab";
  const tabH = hasHangTab ? Math.min(h * 0.28, l * 0.45) : 0;

  const faces = [
    { key: "front", label: "FRONT", main: true, fw: l, fh: h, t: `translateZ(${w / 2}px)`, shade: 0 },
    { key: "back", label: "BACK", fw: l, fh: h, t: `rotateY(180deg) translateZ(${w / 2}px)`, shade: 0.16 },
    { key: "right", label: "RIGHT SIDE", fw: w, fh: h, t: `rotateY(90deg) translateZ(${l / 2}px)`, shade: 0.1 },
    { key: "left", label: "LEFT SIDE", fw: w, fh: h, t: `rotateY(-90deg) translateZ(${l / 2}px)`, shade: 0.1 },
    { key: "top", label: "TOP", fw: l, fh: w, t: `rotateX(90deg) translateZ(${h / 2}px)`, shade: -0.04 },
    { key: "bottom", label: "BOTTOM", fw: l, fh: w, t: `rotateX(-90deg) translateZ(${h / 2}px)`, shade: 0.25 },
  ];

  const edge = "rgba(11, 70, 53, 0.28)";
  const anim = "width 320ms ease, height 320ms ease, transform 320ms ease, margin 320ms ease";

  return (
    <div className={`flex flex-col items-center select-none ${className}`}>
      <div
        role="img"
        aria-label={`3D box ${Math.round(L)} by ${Math.round(W)} by ${Math.round(H)} ${unit}. Drag to turn it.`}
        className="relative touch-none cursor-grab active:cursor-grabbing"
        style={{ width: size, height: size, perspective: size * 3.2 }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* Soft floor shadow */}
        <div
          aria-hidden="true"
          className="absolute left-1/2 -translate-x-1/2 rounded-[50%]"
          style={{
            bottom: size * 0.06,
            width: Math.max(l, w) * 1.25,
            height: size * 0.09,
            background: "radial-gradient(closest-side, rgba(0,0,0,0.22), transparent)",
            transition: anim,
          }}
        />
        <div
          className="absolute left-1/2 top-1/2"
          style={{
            transformStyle: "preserve-3d",
            transform: `translateY(${tabH / 3}px) rotateX(${rot.x}deg) rotateY(${rot.y}deg)`,
          }}
        >
          {faces.map((f) => {
            const img = images?.[f.key];
            const flip = f.key === "top" && topFlipped;
            return (
              <div
                key={f.key}
                className="absolute overflow-hidden"
                style={{
                  width: f.fw,
                  height: f.fh,
                  marginLeft: -f.fw / 2,
                  marginTop: -f.fh / 2,
                  transform: f.t,
                  backfaceVisibility: "hidden",
                  background: color,
                  outline: `1px solid ${edge}`,
                  transition: anim,
                }}
              >
                {img || sheetUrl ? (
                  <img
                    src={img || sheetUrl}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 w-full h-full"
                    style={{
                      objectFit: img ? "fill" : "cover",
                      transform: flip ? "rotate(180deg)" : undefined,
                    }}
                  />
                ) : (
                  <div
                    className="absolute inset-0 flex items-center justify-center"
                    style={{
                      background:
                        "linear-gradient(135deg, rgba(255,255,255,0.55), rgba(255,255,255,0) 60%)",
                    }}
                  >
                    {f.label && f.fw >= 6 && f.fh >= 6 && (() => {
                      const allowVert = f.fw < f.fh * 0.45 || (!f.main && f.label.length >= 7 && f.fw < f.fh * 0.85);
                      const charW = Math.max(3.5, f.label.length * 0.72);
                      const fitH = Math.min(f.fh * 0.42, (f.fw * 0.82) / charW);
                      const fitV = Math.min(f.fw * 0.42, (f.fh * 0.82) / charW);
                      const vertical = allowVert && fitV > fitH * 1.12;
                      const fontSize = Math.max(5, Math.min(18, vertical ? fitV : fitH));
                      return (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none font-bold uppercase whitespace-nowrap leading-none"
                          style={{
                            fontSize: `${fontSize}px`,
                            letterSpacing: "0.12em",
                            color: f.main ? "rgba(75,50,195,0.88)" : "rgba(75,50,195,0.72)",
                            transform: vertical ? "rotate(-90deg)" : undefined,
                          }}
                        >
                          {f.label}
                        </span>
                      );
                    })()}
                  </div>
                )}
                {/* Light and shade so the box reads as 3D */}
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      f.shade >= 0 ? `rgba(0,0,0,${f.shade})` : `rgba(255,255,255,${-f.shade})`,
                  }}
                />
              </div>
            );
          })}

          {/* Hanging tab with euro hole (Hanging Tuck Box only) */}
          {hasHangTab && (
            <div
              className="absolute flex items-start justify-center"
              style={{
                width: l * 0.7,
                height: tabH,
                marginLeft: (-l * 0.7) / 2,
                marginTop: -tabH / 2,
                transform: `translateY(${-(h / 2 + tabH / 2)}px) translateZ(${-w / 2 + 0.5}px)`,
                background: color,
                outline: `1px solid ${edge}`,
                borderRadius: `${tabH * 0.35}px ${tabH * 0.35}px 0 0`,
                transition: anim,
              }}
            >
              <span
                className="block rounded-full"
                style={{
                  marginTop: tabH * 0.3,
                  width: Math.max(10, l * 0.22),
                  height: Math.max(5, tabH * 0.28),
                  background: "rgba(0,0,0,0.55)",
                }}
              />
            </div>
          )}
        </div>
      </div>
      {showLabel && (
        <div className="mt-1 text-[11px] font-semibold text-ink/70 tabular-nums">
          {Math.round(L)} × {Math.round(W)} × {Math.round(H)} {unit}
          <span className="font-normal text-ink/50"> · drag to turn</span>
        </div>
      )}
    </div>
  );
}
