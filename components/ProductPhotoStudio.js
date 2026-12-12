"use client";

import { useEffect, useRef, useState } from "react";
import ModalShell from "./ui/ModalShell";
import ImageDropZone, { useImageTake } from "./ui/ImageDropZone";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import { LIGHT_DIRECTIONS } from "../lib/lightingPresets";
import {
  boxLightingFor,
  makeAngleVariantsLocal,
  relightProductLocal,
  removeBackgroundLocal,
} from "../lib/productPhoto";

// Product photo studio:
// upload your product photo -> background removed -> lit to match the box
// -> (optional) pick another angle -> place it on the box.
const MAX_BYTES = 5 * 1024 * 1024;
const CHECKER =
  "repeating-conic-gradient(#ECEAF3 0% 25%, #FFFFFF 0% 50%) 50% / 18px 18px";

async function callApi(action, imageDataUrl, lighting) {
  try {
    const res = await fetch("/api/product-photo", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
      body: JSON.stringify({ action, imageDataUrl, lighting }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { mode: "local", note: data?.error || null };
    return data;
  } catch {
    return { mode: "local" };
  }
}

function lightLabel(angle) {
  const hit = LIGHT_DIRECTIONS.find((d) => Math.abs(d.angle - angle) < 23);
  return hit ? hit.label.toLowerCase() : `${Math.round(angle)}°`;
}

function Step({ n, title, done, children }) {
  return (
    <section className="rounded-[14px] border border-primary/10 bg-white p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span
          className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
            done ? "bg-primary text-white" : "bg-primary/10 text-primary"
          }`}
        >
          {done ? "✓" : n}
        </span>
        <h3 className="text-xs font-bold text-ink">{title}</h3>
      </div>
      {children}
    </section>
  );
}

export default function ProductPhotoStudio({ onClose, getLighting, onPlace, initialPhoto = null }) {
  const fileRef = useRef(null);
  const [original, setOriginal] = useState(null);
  const [cutout, setCutout] = useState(null);
  const [cutInfo, setCutInfo] = useState(null);
  const [tolerance, setTolerance] = useState(0.45);
  const [views, setViews] = useState([]);
  const [viewId, setViewId] = useState("original");
  const [relightOn, setRelightOn] = useState(true);
  const [light, setLight] = useState(() => boxLightingFor(getLighting?.()?.scene, getLighting?.()?.box));
  const [relit, setRelit] = useState(null);
  const [aiRelit, setAiRelit] = useState(null);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState(null);
  const [error, setError] = useState(null);

  const base = viewId === "original" ? cutout : views.find((v) => v.id === viewId)?.url || cutout;
  const finalUrl = aiRelit || (relightOn ? relit : base);

  // Cut the background out
  const runCutout = async (src, tol = tolerance, tryApi = true) => {
    if (!src) return;
    setError(null);
    setBusy("Removing the background…");
    setViews([]);
    setViewId("original");
    setAiRelit(null);
    try {
      if (tryApi) {
        const api = await callApi("remove-bg", src, light);
        if (api.mode === "api" && api.imageUrl) {
          setCutout(api.imageUrl);
          setCutInfo({ by: api.provider || "API" });
          return;
        }
        if (api.note) setNote(api.note);
      }
      const res = await removeBackgroundLocal(src, { tolerance: tol });
      if (res.error) {
        setError(res.error);
        return;
      }
      setCutout(res.dataUrl);
      setCutInfo({ by: "built-in", warning: res.warning, alreadyClean: res.alreadyClean });
    } catch {
      setError("Could not read that photo. Please try another one.");
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    if (initialPhoto) {
      setOriginal(initialPhoto);
      runCutout(initialPhoto);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-light the chosen view whenever the light changes (built-in, instant)
  useEffect(() => {
    if (!base || !relightOn) return;
    let stop = false;
    const t = setTimeout(async () => {
      try {
        const url = await relightProductLocal(base, light);
        if (!stop) setRelit(url);
      } catch {
        if (!stop) setRelit(null);
      }
    }, 120);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [base, relightOn, light]);

  // Pick a file, drag and drop it, or paste it (Ctrl+V / Paste button). PNG or JPG up to 5 MB.
  const photoInput = useImageTake({
    rules: { types: ["png", "jpeg"], maxMb: MAX_BYTES / 1024 / 1024, what: "product photo" },
    onImage: (url) => {
      setOriginal(url);
      setNote(null);
      runCutout(url);
    },
    onError: setError,
  });
  const onFile = photoInput.fromInput;

  const tryAngles = async () => {
    if (!cutout) return;
    setBusy("Making other angles of your product…");
    setError(null);
    try {
      const api = await callApi("angles", original || cutout, light);
      if (api.mode === "api" && api.views?.length) {
        setViews(api.views);
        setNote("AI made these views from your photo. Check the label and shape match your real product before using one.");
      } else {
        setViews(await makeAngleVariantsLocal(cutout));
        setNote(
          api.note ||
            "Mock mode (no AI key): these are quick tilts and a mirror of your own photo. With an AI key, real new angles of the same product are made."
        );
      }
    } finally {
      setBusy("");
    }
  };

  const tryAiRelight = async () => {
    if (!base) return;
    setBusy("Asking AI for a studio version…");
    try {
      const api = await callApi("relight", base, light);
      if (api.mode === "api" && api.imageUrl) {
        setAiRelit(api.imageUrl);
        setNote("AI studio version. Check it is still exactly your product before placing it.");
      } else {
        setNote(api.note || "AI studio relight needs an AI key (mock mode is on). The built-in light match is used instead.");
      }
    } finally {
      setBusy("");
    }
  };

  const setAngle = (angle) => {
    setAiRelit(null);
    setLight((l) => ({ ...l, angle, source: "custom" }));
  };

  const place = (merge) => {
    if (!finalUrl) return;
    onPlace?.(finalUrl, { merge });
  };

  const viewList = [{ id: "original", label: "Your photo", url: cutout }, ...views];

  return (
    <ModalShell
      onClose={onClose}
      labelledBy="pps-title"
      busy={!!busy}
      panelClassName="w-[min(1040px,96vw)] max-h-[92vh] overflow-hidden rounded-[22px] bg-[#F7F6FB] shadow-2xl flex flex-col"
    >
      <header className="flex items-center justify-between px-5 py-3 border-b border-primary/10 bg-white">
        <div>
          <h2 id="pps-title" className="text-sm font-extrabold text-ink">Product photo studio</h2>
          <p className="text-[11px] text-ink/60">Remove the background, match the box light, pick the best angle.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={!!busy}
          className="w-8 h-8 rounded-full hover:bg-primary/10 text-ink/70 cursor-pointer disabled:opacity-40"
          aria-label="Close"
        >
          ✕
        </button>
      </header>

      <div className="flex-1 min-h-0 grid md:grid-cols-[1fr_340px] gap-0 overflow-auto">
        {/* Big preview */}
        <div className="p-4 flex flex-col gap-3 min-h-[360px]">
          <ImageDropZone
            take={busy ? () => {} : photoInput.take}
            onError={setError}
            what="product photo"
            fallback
            dropLabel="Drop your product photo here"
            overlayClassName="rounded-[18px] text-sm"
            className="flex-1 rounded-[18px] border border-primary/10 overflow-hidden flex items-center justify-center"
            style={{ background: CHECKER }}
          >
            {!original && (
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-5 py-4 rounded-[16px] border-2 border-dashed border-primary/40 bg-white/80 text-sm font-semibold text-primary cursor-pointer hover:bg-white"
                >
                  + Upload your product photo
                  <span className="block text-[11px] font-normal text-ink/60 mt-1">PNG or JPG, up to 5 MB. A plain background works best.</span>
                  <span className="block text-[11px] font-normal text-ink/60">Or drag a file here, or press Ctrl+V to paste one.</span>
                </button>
                <button
                  type="button"
                  onClick={photoInput.paste}
                  className="px-3 py-1.5 rounded-full border border-primary/20 bg-white text-[11px] font-semibold text-ink/80 cursor-pointer hover:border-primary"
                >
                  Paste from clipboard
                </button>
              </div>
            )}
            {original && compare && (
              <div className="grid grid-cols-2 gap-3 w-full h-full p-4">
                {[["Before", original], ["After", finalUrl]].map(([t, u]) => (
                  <figure key={t} className="flex flex-col items-center justify-center gap-1 min-h-0">
                    {u && <img src={u} alt={t} className="max-h-[52vh] max-w-full object-contain" />}
                    <figcaption className="text-[11px] font-semibold text-ink/60">{t}</figcaption>
                  </figure>
                ))}
              </div>
            )}
            {original && !compare && (finalUrl || cutout) && (
              <img
                src={finalUrl || cutout}
                alt="Your product, cleaned"
                className="max-h-[60vh] max-w-[90%] object-contain drop-shadow-[0_18px_22px_rgba(30,20,60,0.25)]"
              />
            )}
            {busy && (
              <div className="absolute inset-0 bg-white/70 backdrop-blur-[2px] flex items-center justify-center">
                <span className="px-4 py-2 rounded-full bg-white shadow text-xs font-semibold text-primary animate-pulse">{busy}</span>
              </div>
            )}
          </ImageDropZone>
          {original && (
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setCompare((v) => !v)}
                className="px-3 py-1.5 rounded-full border border-primary/20 bg-white font-semibold text-ink/80 cursor-pointer hover:border-primary"
              >
                {compare ? "Show result" : "Before / after"}
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1.5 rounded-full border border-primary/20 bg-white font-semibold text-ink/80 cursor-pointer hover:border-primary"
              >
                Change photo
              </button>
              <button
                type="button"
                onClick={photoInput.paste}
                className="px-3 py-1.5 rounded-full border border-primary/20 bg-white font-semibold text-ink/80 cursor-pointer hover:border-primary"
              >
                Paste photo
              </button>
              {cutInfo && (
                <span className="text-ink/50">
                  Background removed by {cutInfo.by === "built-in" ? "the built-in cutter" : cutInfo.by}
                </span>
              )}
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" className="hidden" onChange={onFile} />
        </div>

        {/* Steps */}
        <aside className="p-4 pl-0 md:pl-0 space-y-3 overflow-auto">
          <Step n={1} title="Remove background" done={!!cutout}>
            {!original ? (
              <p className="text-[11px] text-ink/60">Upload a photo to start.</p>
            ) : (
              <>
                <label className="block text-[11px] text-ink/70">
                  Cleanup strength
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={tolerance}
                    onChange={(e) => setTolerance(Number(e.target.value))}
                    onMouseUp={() => runCutout(original, tolerance, false)}
                    onTouchEnd={() => runCutout(original, tolerance, false)}
                    onKeyUp={() => runCutout(original, tolerance, false)}
                    className="w-full accent-primary"
                  />
                </label>
                <p className="text-[10px] text-ink/50 leading-snug">
                  Background left behind? Move it right. Parts of the product missing? Move it left.
                </p>
                {cutInfo?.warning && <p className="text-[11px] text-amber-700">{cutInfo.warning}</p>}
              </>
            )}
          </Step>

          <Step n={2} title="Match the box light" done={!!cutout && relightOn}>
            <label className="flex items-center gap-2 text-[11px] text-ink/80 cursor-pointer">
              <input
                type="checkbox"
                checked={relightOn}
                onChange={(e) => {
                  setRelightOn(e.target.checked);
                  setAiRelit(null);
                }}
                className="accent-primary"
              />
              Light my product like the box
            </label>
            <p className="text-[10px] text-ink/55">
              {light.source === "design" && `Matched to your design's light (${lightLabel(light.angle)}).`}
              {light.source === "box" && `Matched to the box lighting (${lightLabel(light.angle)}).`}
              {light.source === "default" && "Your box has no light yet, so a soft top-left studio light is used."}
              {light.source === "custom" && `Light comes from the ${lightLabel(light.angle)}.`}
            </p>
            <div className="grid grid-cols-3 gap-1">
              {LIGHT_DIRECTIONS.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  disabled={!relightOn}
                  onClick={() => setAngle(d.angle)}
                  className={`py-1 rounded-[8px] text-[10px] font-semibold border cursor-pointer disabled:opacity-40 ${
                    Math.abs(light.angle - d.angle) < 1
                      ? "bg-primary text-white border-primary"
                      : "bg-white border-primary/15 text-ink/70 hover:border-primary"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <label className="block text-[11px] text-ink/70">
              Light strength
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={light.strength}
                disabled={!relightOn}
                onChange={(e) => {
                  setAiRelit(null);
                  setLight((l) => ({ ...l, strength: Number(e.target.value) }));
                }}
                className="w-full accent-primary"
              />
            </label>
            <button
              type="button"
              disabled={!cutout || !!busy}
              onClick={tryAiRelight}
              className="w-full py-1.5 rounded-[10px] text-[11px] font-semibold border border-primary/20 bg-white text-primary cursor-pointer hover:border-primary disabled:opacity-40"
            >
              {aiRelit ? "✓ Using AI studio version (click to redo)" : "AI studio version (needs AI key)"}
            </button>
            {aiRelit && (
              <button type="button" onClick={() => setAiRelit(null)} className="text-[10px] text-ink/60 underline cursor-pointer">
                Go back to the built-in light match
              </button>
            )}
          </Step>

          <Step n={3} title="Angle" done={viewId !== "original"}>
            <button
              type="button"
              disabled={!cutout || !!busy}
              onClick={tryAngles}
              className="w-full py-1.5 rounded-[10px] text-[11px] font-semibold bg-primary/10 text-primary cursor-pointer hover:bg-primary/15 disabled:opacity-40"
            >
              {views.length ? "Make the angles again" : "Angle not good? Try other angles"}
            </button>
            {views.length > 0 && (
              <div className="grid grid-cols-3 gap-1.5">
                {viewList.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      setViewId(v.id);
                      setAiRelit(null);
                    }}
                    className={`rounded-[10px] border p-1 cursor-pointer ${
                      viewId === v.id ? "border-primary ring-2 ring-primary/30" : "border-primary/15 hover:border-primary"
                    }`}
                    style={{ background: CHECKER }}
                    title={v.label}
                  >
                    <img src={v.url} alt={v.label} className="h-16 w-full object-contain" />
                    <span className="block text-[9px] font-semibold text-ink/70 truncate bg-white/80 rounded">{v.label}</span>
                  </button>
                ))}
              </div>
            )}
          </Step>

          {note && <p className="text-[10px] leading-snug text-ink/60 bg-white rounded-[10px] p-2 border border-primary/10">{note}</p>}
          {error && <p className="text-[11px] text-red-600">{error}</p>}
        </aside>
      </div>

      <footer className="flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t border-primary/10 bg-white">
        <button
          type="button"
          disabled={!finalUrl || !!busy}
          onClick={() => place(false)}
          className="px-4 py-2 rounded-full text-xs font-semibold border border-primary/25 text-ink/80 cursor-pointer hover:border-primary disabled:opacity-40"
        >
          Place only
        </button>
        <button
          type="button"
          disabled={!finalUrl || !!busy}
          onClick={() => place(true)}
          className="px-5 py-2 rounded-full text-xs font-bold bg-primary text-white cursor-pointer hover:brightness-110 disabled:opacity-40"
        >
          Place on box &amp; blend in
        </button>
      </footer>
    </ModalShell>
  );
}
