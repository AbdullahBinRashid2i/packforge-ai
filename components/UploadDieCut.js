"use client";

// "Upload" section of the shape picker (/create and the editor's Box tab).
// The user adds a PNG/JPG of a die-cut, with or without a design. The AI reads
// it (/api/diecut-upload), PackForge redraws a clean die-cut, the user checks
// the style, name and size, and saves it to "My uploaded die-cuts".
// onSelect(shape) shows it: with the design folded on the 3D box, or a plain box.
import { useEffect, useRef, useState } from "react";
import ImageDropZone, { useImageTake } from "./ui/ImageDropZone";
import ShapeThumb from "./ui/ShapeThumb";
import BoxSizeDesigner from "./BoxSizeDesigner";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import { BOX_TYPES, getBoxType } from "../lib/dielines/boxTypes";
import {
  composeDesignSheet,
  deleteUploadedDieCut,
  guessHasDesign,
  loadUploadedDieCuts,
  saveUploadedDieCut,
  toUploadedShape,
} from "../lib/uploadedDieCuts";

const svgUrl = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

// Big photos are shrunk before they go to the AI (smaller request, same answer)
function shrink(img, max = 1600) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k);
  c.height = Math.round(img.naturalHeight * k);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; // transparent PNGs: white board, not black
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
}

export default function UploadDieCut({ selectedId, onSelect, onError, compact = false }) {
  const inputRef = useRef(null);
  const [saved, setSaved] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  // draft = an upload the AI has read, not saved yet
  const [draft, setDraft] = useState(null);

  useEffect(() => setSaved(loadUploadedDieCuts()), []);

  const take = useImageTake({
    rules: { types: ["png", "jpeg"], maxMb: 10, what: "die-cut" },
    onError,
    onImage: async (url) => {
      setBusy(true);
      setNote("");
      try {
        const img = await loadImg(shrink(await loadImg(url)));
        const res = await fetch("/api/diecut-upload", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
          body: JSON.stringify({ imageDataUrl: img.src, hintHasDesign: guessHasDesign(img) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          onError?.(data?.error || "Could not read that die-cut.");
          return;
        }
        const a = data.analysis;
        setDraft({ img, analysis: a, name: a.name, boxType: a.boxType, size: a.size, mock: data.mode === "mock" });
      } catch {
        onError?.("Could not read that die-cut. Please try another picture.");
      } finally {
        setBusy(false);
      }
    },
  });

  // Live preview of the draft: clean die-cut + design moved onto it
  const [draftArt, setDraftArt] = useState(null);
  useEffect(() => {
    if (!draft) return;
    const art = draft.analysis.hasDesign
      ? composeDesignSheet(draft.img, { ...draft.analysis, boxType: draft.boxType }, draft.size)
      : null;
    setDraftArt(art);
    const shape = toUploadedShape({ id: "upload-draft", name: draft.name, boxType: draft.boxType, size: draft.size, artUrl: art });
    if (shape) onSelect?.(shape);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);

  const save = () => {
    const res = saveUploadedDieCut({ name: draft.name, boxType: draft.boxType, size: draft.size, artUrl: draftArt });
    if (!res.ok) {
      onError?.(res.error);
      return;
    }
    setSaved(res.list);
    setDraft(null);
    setNote(res.dropped ? "Saved. Your oldest upload was removed to make room." : "Saved to My uploaded die-cuts.");
    onSelect?.(toUploadedShape(res.entry));
  };

  const remove = (id) => {
    setSaved(deleteUploadedDieCut(id));
    if (selectedId === id) onSelect?.(null);
  };

  const type = draft && getBoxType(draft.boxType);
  const designLost = draft?.analysis.hasDesign && !draftArt;

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,image/png,image/jpeg"
        onChange={take.fromInput}
        className="hidden"
      />

      {!draft && (
        <ImageDropZone
          take={take.take}
          onError={onError}
          what="die-cut"
          dropLabel="Drop your die-cut here"
          className="rounded-2xl"
        >
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className={`flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-primary/25 bg-panel/60 text-center hover:border-primary transition cursor-pointer disabled:cursor-wait ${compact ? "p-4" : "p-6"}`}
          >
            {busy ? (
              <>
                <span className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent animate-spin" aria-hidden="true" />
                <span className="text-sm font-semibold text-primary">The AI is reading your die-cut…</span>
              </>
            ) : (
              <>
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-primary" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3" /></svg>
                <span className="text-sm font-bold text-ink">Upload a die-cut</span>
                <span className="text-xs text-ink/60">PNG or JPG, plain lines or with your design on it. Drop, paste or click.</span>
              </>
            )}
          </button>
        </ImageDropZone>
      )}
      <p aria-live="polite" className="text-xs font-medium text-success empty:hidden">{note}</p>

      {draft && (
        <div className="space-y-3 rounded-2xl border border-primary/15 bg-white p-4">
          <div className="flex items-start gap-3">
            <img src={draft.img.src} alt="Your uploaded die-cut" className="h-16 w-20 shrink-0 rounded-lg bg-panel object-contain" />
            <div className="min-w-0 text-sm">
              <p className="font-bold text-ink">AI read it as: {type?.name}</p>
              <p className="text-ink/65">
                {draft.analysis.hasDesign
                  ? designLost
                    ? "Has a design, but the panels could not be found. Showing a plain box."
                    : "With your design, folded on the 3D box."
                  : "No design, so you see a plain box. Design it with AI next."}
              </p>
              {!draft.analysis.isDieCut && (
                <p className="text-error">This does not look like a flat die-cut. Check the style below.</p>
              )}
              {draft.mock && <p className="text-ink/50">Sample mode: AI is off, so this is a stand-in reading.</p>}
            </div>
          </div>

          <label className="block text-xs font-semibold text-primary">
            Box style
            <select
              value={draft.boxType}
              onChange={(e) => setDraft({ ...draft, boxType: e.target.value, size: getBoxType(e.target.value).defaultSize })}
              className="mt-1 w-full rounded-[10px] border border-primary/20 bg-white px-2 py-2 text-sm text-ink"
            >
              {BOX_TYPES.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold text-primary">
            Name
            <input
              value={draft.name}
              maxLength={40}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="mt-1 w-full rounded-[10px] border border-primary/20 bg-white px-2 py-2 text-sm text-ink"
            />
          </label>
          <BoxSizeDesigner
            shape={{ boxType: draft.boxType }}
            value={draft.size}
            onChange={(size) => setDraft({ ...draft, size })}
            showBox={false}
            compact
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={save}
              disabled={!draft.name.trim()}
              className="flex-1 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              Save die-cut
            </button>
            <button
              type="button"
              onClick={() => { setDraft(null); onSelect?.(null); }}
              className="rounded-full border border-primary/20 px-4 py-2.5 text-sm font-semibold text-ink/70 hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {saved.length > 0 && (
        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink/50">My uploaded die-cuts</p>
          <div className="flex flex-col gap-2">
            {saved.map((entry) => {
              const shape = toUploadedShape(entry);
              if (!shape) return null;
              const on = selectedId === entry.id;
              return (
                <div key={entry.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => { setDraft(null); onSelect?.(shape); }}
                    className="pf-option flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2.5 text-left"
                  >
                    <span className="flex h-12 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-panel p-1">
                      {entry.artUrl ? (
                        <img src={entry.artUrl} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <ShapeThumb src={svgUrl(shape.svgText)} className="h-full w-full" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-primary">{shape.name}</span>
                      <span className="block truncate text-xs text-ink/65">{shape.subtitle}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(entry.id)}
                    aria-label={`Delete ${shape.name}`}
                    className="shrink-0 rounded-full p-2 text-ink/50 hover:bg-panel hover:text-error cursor-pointer"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" /></svg>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
