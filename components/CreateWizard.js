"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import ShapeThumb from "./ui/ShapeThumb";
import Link from "next/link";
import StatusMessage from "./ui/StatusMessage";
import ImageDropZone, { useImageTake } from "./ui/ImageDropZone";
import VoiceButton from "./ui/VoiceButton";
import SamplePicker from "./ui/SamplePicker";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import { PALETTES } from "../lib/palettes";
import { BOX_SHAPES, SHAPE_GROUPS, getShapesInGroup } from "../lib/boxShapes";
import { describeSize } from "../lib/dielines/boxTypes";
import BoxSizeDesigner, { buildLocalDieCut, checkBoxSize } from "./BoxSizeDesigner";
import Box3D from "./Box3D";
import UploadDieCut from "./UploadDieCut";
import SiteHeader from "./site/SiteHeader";
import NutritionLabelForm from "./NutritionLabelForm";
import { defaultNutrition, NUTRITION_FORMATS } from "../lib/nutritionLabel";

const AI_STYLES = [
  { id: "Modern", hint: "Clean, bold type" },
  { id: "Festive", hint: "Bright, celebratory" },
  { id: "Minimal", hint: "Calm, lots of space" },
  { id: "Kids", hint: "Fun, playful" },
  { id: "Premium", hint: "Elegant, luxury" },
  { id: "Vintage", hint: "Retro, heritage label" },
  { id: "Organic", hint: "Natural, earthy" },
  { id: "Pop", hint: "Loud colour, huge type" },
  { id: "Fresh", hint: "Bright, juicy, airy" },
];
const STEPS = [
  { id: 0, label: "Pack", hint: "Shape and size" },
  { id: 1, label: "Design", hint: "Upload complete design" },
  { id: 2, label: "Describe", hint: "Words, style, colour" },
  { id: 3, label: "Nutrition", hint: "Optional label" },
];
// Each idea names the product, who buys it and the mood, so the AI has a
// clear theme, palette and style to work from.
const PROMPT_IDEAS = [
  "Medjool dates gift box for Ramadan, gold and deep green",
  "Single-origin coffee beans, dark roast, bold modern look",
  "Organic chamomile tea for calm evenings, soft pastels",
  "Crunchy chocolate chip cookies for kids, bright and playful",
  "Spicy masala potato chips, hot reds, street-food energy",
  "Dark chocolate truffles gift box, black and gold, luxury",
];
const LIGHTING_PRESETS = [
  { name: "Original", brightness: 0, contrast: 0, saturation: 0, hue: 0 },
  { name: "Studio", brightness: 0.1, contrast: 0.12, saturation: 0.05, hue: 0 },
  { name: "Warm", brightness: 0.06, contrast: 0.08, saturation: 0.14, hue: 0.05 },
  { name: "Cool", brightness: 0.05, contrast: 0.1, saturation: -0.06, hue: -0.08 },
  { name: "Pop", brightness: 0.04, contrast: 0.2, saturation: 0.22, hue: 0 },
];

// Shrink large raster designs so they stay crisp for the 3D mockup (2048px)
// while fitting comfortably inside sessionStorage when opening the editor.
function prepareDesignImage(dataUrl, file) {
  if (file?.type === "image/svg+xml" || dataUrl.startsWith("data:image/svg+xml")) {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const max = 2048;
      const w = img.naturalWidth || max;
      const h = img.naturalHeight || max;
      const k = Math.min(1, max / Math.max(w, h));
      if (k === 1 && dataUrl.length < 1_800_000) {
        resolve(dataUrl);
        return;
      }
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#FAF6EE"; // white board behind transparent PNG areas
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.9));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default function CreateWizard() {
  const router = useRouter();
  const designInputRef = useRef(null);
  const logoInputRef = useRef(null);
  const productInputRef = useRef(null);

  const [selectedShape, setSelectedShape] = useState(BOX_SHAPES[0]);
  const [flatDimensions, setFlatDimensions] = useState(BOX_SHAPES[0].flatDimensions);
  // The preset the user picked (highlighted card) and its size in mm
  const [baseShape, setBaseShape] = useState(BOX_SHAPES[0]);
  const [sizeDims, setSizeDims] = useState(BOX_SHAPES[0].defaultSize);
  const [sizeIsCustom, setSizeIsCustom] = useState(false);
  // Shape picker tab: boxes / bottles, jars & cans / pouches & wrappers
  const [shapeGroup, setShapeGroup] = useState(BOX_SHAPES[0].group || "box");
  const [dieCutLoading, setDieCutLoading] = useState(false);

  const [designDataUrl, setDesignDataUrl] = useState(null);
  const [designName, setDesignName] = useState("");
  const [logoDataUrl, setLogoDataUrl] = useState(null);
  const [logoName, setLogoName] = useState("");
  const [productDataUrl, setProductDataUrl] = useState(null);
  const [productName, setProductName] = useState("");
  const [lightingPreset, setLightingPreset] = useState(LIGHTING_PRESETS[0]);
  const [relighting, setRelighting] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("Modern");
  const [colorChoice, setColorChoice] = useState("auto");
  const [useMagicPrompt, setUseMagicPrompt] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [step, setStep] = useState(0);
  // Optional nutrition label: null = none (skipped)
  const [nutrition, setNutrition] = useState(null);
  const [promptError, setPromptError] = useState(false);
  const [previewH, setPreviewH] = useState(440);
  useEffect(() => {
    const fit = () => setPreviewH(window.innerWidth < 1024 ? 300 : 440);
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // /create?box=hang-tab (from the home page box list) preselects that box
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("box");
    const shape = BOX_SHAPES.find((b) => b.id === id);
    if (shape) handlePickShape(shape);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Logo and product photo: pick a file, drag and drop, or paste (Ctrl+V / Paste button).
  // Same rules as before: logo PNG/JPG/SVG up to 2 MB, photo PNG/JPG up to 3 MB.
  const logoInput = useImageTake({
    rules: { types: ["png", "jpeg", "svg"], maxMb: 2, what: "logo" },
    onImage: async (url, name) => {
      // Take a plain background (white card etc.) off the logo
      let clean = url;
      try {
        const { cleanUpLogo } = await import("../lib/logoCleanup");
        clean = (await cleanUpLogo(url, { relight: false })).url;
      } catch {
        clean = url;
      }
      setLogoDataUrl(clean);
      setLogoName(name);
    },
    onError: setErrorMsg,
  });
  const productInput = useImageTake({
    rules: { types: ["png", "jpeg"], maxMb: 3, what: "product photo" },
    onImage: (url, name) => {
      setProductDataUrl(url);
      setProductName(name);
    },
    onError: setErrorMsg,
  });

  // Complete flat packaging design: pick a file, drag and drop, or paste (Ctrl+V).
  // Wraps straight onto the 3D mockup and opens on the editor canvas.
  const designInput = useImageTake({
    rules: { types: ["png", "jpeg", "svg"], maxMb: 10, what: "design" },
    onImage: async (url, name, file) => {
      const ready = await prepareDesignImage(url, file);
      setDesignDataUrl(ready);
      setDesignName(name);
    },
    onError: setErrorMsg,
  });

  // Pick a preset die-cut: back to its normal size
  const handlePickShape = (shape) => {
    setBaseShape(shape);
    setShapeGroup(shape.group || "box");
    setSelectedShape(shape);
    setFlatDimensions(shape.flatDimensions);
    setSizeDims(shape.defaultSize);
    setSizeIsCustom(false);
    setErrorMsg(null);
  };

  // Uploaded die-cut (or null = back to the first box) from the Upload tab
  const handlePickUpload = (shape) => {
    const s = shape || BOX_SHAPES[0];
    setBaseShape(s);
    setSelectedShape(s);
    setFlatDimensions(s.flatDimensions);
    setSizeDims(s.size || s.defaultSize);
    setSizeIsCustom(false);
    setErrorMsg(null);
  };

  // An upload that already has its design: go straight to the editor with it
  const openUploadInEditor = () => {
    try {
      sessionStorage.setItem("packforge_setup", JSON.stringify({ selectedShape, flatDimensions }));
      router.push("/editor?from=create");
    } catch {
      setErrorMsg("This design is too big to pass to the editor. Try a smaller picture.");
    }
  };

  // Slider / mm box changed: redraw the die-cut right away when we can
  const handleSizeChange = (dims) => {
    setSizeDims(dims);
    setSizeIsCustom(true);
    const local = buildLocalDieCut(baseShape, dims);
    if (local) {
      setSelectedShape(local.shape);
      setFlatDimensions(local.flatDimensions);
    }
  };

  const handleFetchCustomDieCut = async () => {
    const l = Number(sizeDims.length);
    const w = Number(sizeDims.width);
    const h = Number(sizeDims.height);
    const sizeError = checkBoxSize(baseShape, sizeDims);
    if (sizeError) {
      setErrorMsg(sizeError);
      return;
    }
    setErrorMsg(null);
    setDieCutLoading(true);
    try {
      const res = await fetch("/api/diecut", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({ length: l, width: w, height: h, boxType: baseShape?.boxType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not create custom die-cut.");
        return;
      }
      setSelectedShape({
        id: `custom-${l}x${w}x${h}`,
        name: `Custom ${l}x${w}x${h} mm`,
        boxType: baseShape?.boxType,
        svgText: data.svgText,
        defaultSize: { length: l, width: w, height: h },
      });
      setFlatDimensions(data.artworkDimensions || { width: 300, height: 240, unit: "mm" });
      setSizeIsCustom(false);
    } catch {
      setErrorMsg("Die-cut service is busy. Please try again.");
    } finally {
      setDieCutLoading(false);
    }
  };

  const handleAIRelight = async () => {
    if (!productDataUrl) return;
    setErrorMsg(null);
    setRelighting(true);
    try {
      const res = await fetch("/api/relight", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({
          imageDataUrl: productDataUrl,
          style,
          lighting: lightingPreset.name === "Original" ? "Studio Bright" : lightingPreset.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not adjust product lighting.");
        return;
      }
      setProductDataUrl(data.imageUrl);
      setLightingPreset(LIGHTING_PRESETS[0]);
    } catch {
      setErrorMsg("Could not adjust product lighting right now.");
    } finally {
      setRelighting(false);
    }
  };

  const openDesignInEditor = (nutritionData = nutrition) => {
    const activeArt = designDataUrl || selectedShape?.artUrl || null;
    if (!activeArt) return;
    try {
      sessionStorage.setItem(
        "packforge_setup",
        JSON.stringify({
          selectedShape: { ...selectedShape, artUrl: activeArt },
          flatDimensions,
          designDataUrl: activeArt,
          nutrition: nutritionData,
        })
      );
      router.push("/editor?from=create");
    } catch {
      setErrorMsg("This design is too big to pass to the editor. Try a smaller picture.");
    }
  };

  // nutritionData lets "Skip" send no label without waiting for a state update
  const handleStartGenerate = (e, nutritionData = nutrition) => {
    e.preventDefault();
    const activeArt = designDataUrl || selectedShape?.artUrl || null;
    if (!prompt.trim()) {
      if (activeArt) {
        openDesignInEditor(nutritionData);
        return;
      }
      setStep(2);
      setPromptError(true);
      return;
    }

    try {
      sessionStorage.setItem(
        "packforge_setup",
        JSON.stringify({
          selectedShape: activeArt ? { ...selectedShape, artUrl: activeArt } : selectedShape,
          flatDimensions,
          designDataUrl: activeArt,
          prompt: prompt.trim(),
          style,
          colorChoice,
          useMagicPrompt,
          // A finished design replaces these, so send them only without one
          ...(designDataUrl ? {} : { logoDataUrl, productDataUrl, lighting: lightingPreset }),
          nutrition: nutritionData,
        })
      );
      router.push("/editor?from=create");
    } catch {
      setErrorMsg("Your uploaded design is too big to pass forward. Try a smaller file.");
    }
  };

  const colorLabel =
    colorChoice === "auto" ? "Auto (AI picks)" : PALETTES.find((p) => p.id === colorChoice)?.label || colorChoice;
  const colorDot = colorChoice === "auto" ? null : PALETTES.find((p) => p.id === colorChoice)?.colors;
  const shapeTitle = (baseShape?.name || "").replace(" (real die-cut)", "");
  const canNext = step < 3;

  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      <SiteHeader />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-8 lg:py-10">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-bold uppercase tracking-widest text-accent">New design</p>
            <h1 className="mt-1 text-3xl font-extrabold sm:text-4xl">{baseShape?.group === "label" ? "Create your label" : baseShape?.group === "pouch" ? "Create your pouch" : "Create your box"}</h1>
          </div>
          <Link href="/editor" className="text-sm font-semibold text-ink/60 hover:text-primary">
            Skip AI and start from a blank editor →
          </Link>
        </div>

        {/* Stepper */}
        <ol className="mt-7 flex items-stretch gap-2 sm:gap-3" aria-label="Steps">
          {STEPS.map((st) => {
            const done = step > st.id;
            const active = step === st.id;
            return (
              <li key={st.id} className="flex-1">
                <button
                  type="button"
                  onClick={() => setStep(st.id)}
                  aria-current={active ? "step" : undefined}
                  className={`group w-full h-full flex items-center gap-3 rounded-2xl border px-3 py-3 text-left transition cursor-pointer sm:px-4 ${
                    active
                      ? "border-primary bg-white shadow-[0_0_0_4px_rgba(164,71,31,0.10)]"
                      : "border-primary/10 bg-white/60 hover:bg-white"
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold transition ${
                      done ? "bg-success text-white" : active ? "bg-primary text-white" : "bg-panel text-ink/50"
                    }`}
                  >
                    {done ? (
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                    ) : (
                      st.id + 1
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className={`block text-sm font-bold ${active ? "text-primary" : "text-ink/80"}`}>{st.label}</span>
                    <span className="hidden truncate text-xs text-ink/55 sm:block">{st.hint}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {errorMsg && <StatusMessage className="mt-5">{errorMsg}</StatusMessage>}

        <form onSubmit={handleStartGenerate} className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(380px,520px)] lg:items-start">
          {/* LEFT: one step at a time */}
          <div className="pf-card p-5 sm:p-7">
            {step === 0 && (
              <div key="s0" className="pf-step-in space-y-7">
                <div>
                  <h2 className="text-xl font-bold">What are you packing?</h2>
                  <p className="mt-1 text-sm text-ink/60">A box, a label for a bottle, jar or can, or a pouch. Every one is a real print-ready die-cut.</p>
                </div>
                <div role="tablist" aria-label="Kind of pack" className="flex flex-wrap gap-1.5 rounded-full bg-panel p-1">
                  {SHAPE_GROUPS.map((g) => {
                    const on = shapeGroup === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => {
                          setShapeGroup(g.id);
                          // Jump straight to the first shape of that kind
                          if ((baseShape?.group || "box") !== g.id) handlePickShape(getShapesInGroup(g.id)[0]);
                        }}
                        className={`flex-1 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition cursor-pointer ${on ? "bg-white text-primary shadow-sm" : "text-ink/60 hover:text-ink"}`}
                      >
                        {g.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    role="tab"
                    aria-selected={shapeGroup === "upload"}
                    onClick={() => setShapeGroup("upload")}
                    className={`flex-1 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition cursor-pointer ${shapeGroup === "upload" ? "bg-white text-primary shadow-sm" : "text-ink/60 hover:text-ink"}`}
                  >
                    Upload
                  </button>
                </div>
                {shapeGroup === "upload" ? (
                  <div className="space-y-3">
                    <UploadDieCut selectedId={selectedShape?.id} onSelect={handlePickUpload} onError={setErrorMsg} />
                    {selectedShape?.uploaded && selectedShape.artUrl && selectedShape.id !== "upload-draft" && (
                      <button
                        type="button"
                        onClick={openUploadInEditor}
                        className="w-full rounded-full border border-primary/25 px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                      >
                        Open in editor with my design
                      </button>
                    )}
                  </div>
                ) : (<>
                <div role="radiogroup" aria-label="Pack shape" className="flex flex-col gap-2.5">
                  {getShapesInGroup(shapeGroup).map((shape) => {
                    const active = baseShape?.id === shape.id;
                    const [size, use] = (shape.subtitle || "").split(" • ");
                    return (
                      <button
                        key={shape.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => handlePickShape(shape)}
                        className="pf-option flex w-full items-center gap-4 rounded-2xl p-3 text-left"
                      >
                        <span className="flex h-14 w-16 shrink-0 items-center justify-center rounded-xl bg-panel p-1.5">
                          <ShapeThumb src={shape.svgUrl} className="h-full w-full" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold text-ink">{shape.name.replace(" (real die-cut)", "")}</span>
                          <span className="block text-sm text-ink/60">{use}</span>
                        </span>
                        <span className="hidden shrink-0 rounded-full bg-panel px-3 py-1 text-xs font-semibold text-ink/70 sm:inline">{size}</span>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${active ? "border-primary" : "border-ink/20"}`}
                          aria-hidden="true"
                        >
                          {active && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="border-t border-primary/10 pt-6 space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-base font-bold">Size in millimetres</h3>
                    <span className="text-xs text-ink/55">Drag the sliders or type exact numbers</span>
                  </div>
                  <BoxSizeDesigner shape={baseShape} value={sizeDims} onChange={handleSizeChange} showBox={false} />
                  {!baseShape?.boxType && (
                    <div className="flex flex-col gap-3 rounded-2xl bg-panel p-4 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-sm text-ink/70">
                        This box comes from the online die-cut service. Press the button to make it at your new size.
                      </span>
                      <button
                        type="button"
                        disabled={dieCutLoading || !sizeIsCustom}
                        onClick={handleFetchCustomDieCut}
                        className="shrink-0 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {dieCutLoading ? "Making die-cut…" : "Make die-cut at this size"}
                      </button>
                    </div>
                  )}
                </div>
                </>)}
              </div>
            )}

            {step === 1 && (
              <div key="s1" className="pf-step-in space-y-6">
                <div>
                  <h2 className="text-xl font-bold">Upload your complete design <span className="text-base font-medium text-ink/45">(optional)</span></h2>
                  <p className="mt-1 text-sm text-ink/60">
                    Upload your finished flat packaging artwork and it will wrap right onto the 3D mockup. Skip this if you want the AI to design it for you.
                  </p>
                  {flatDimensions && (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-panel px-3 py-1 text-xs font-semibold text-ink/70 tabular-nums">
                      Flat sheet size: {flatDimensions.width} × {flatDimensions.height} mm
                    </p>
                  )}
                </div>

                <input
                  ref={designInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={designInput.fromInput}
                  className="hidden"
                />

                <ImageDropZone
                  take={designInput.take}
                  onError={setErrorMsg}
                  what="design"
                  dropLabel="Drop your complete design here"
                  className="rounded-2xl border border-primary/15 p-5"
                >
                  {designDataUrl ? (
                    <div className="space-y-4">
                      <button
                        type="button"
                        onClick={() => designInputRef.current?.click()}
                        className="flex max-h-64 w-full items-center justify-center overflow-hidden rounded-xl bg-panel p-2 cursor-pointer"
                        aria-label="Change uploaded design"
                      >
                        <img
                          src={designDataUrl}
                          alt={designName || "Uploaded packaging design"}
                          className="max-h-60 w-auto max-w-full object-contain rounded-lg"
                        />
                      </button>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold text-ink">{designName || "Uploaded design"}</p>
                          <p className="text-xs text-ink/55">Wrapped live on the 3D mockup preview</p>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() => designInputRef.current?.click()}
                            className="rounded-full border border-primary/20 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                          >
                            Change
                          </button>
                          <button
                            type="button"
                            onClick={designInput.paste}
                            title="Paste a copied image as your complete design"
                            className="rounded-full border border-primary/20 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                          >
                            Paste
                          </button>
                          <button
                            type="button"
                            onClick={() => { setDesignDataUrl(null); setDesignName(""); }}
                            className="rounded-full px-3 py-2 text-sm font-semibold text-error hover:bg-error/10 cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-primary/25 bg-panel/50 px-4 py-10 text-center">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-primary shadow-sm">
                        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                          <polyline points="17 8 12 3 7 8" />
                          <line x1="12" y1="3" x2="12" y2="15" />
                        </svg>
                      </span>
                      <div>
                        <p className="font-bold text-ink">Complete flat design</p>
                        <p className="mt-0.5 text-sm text-ink/55">PNG, JPG or SVG, up to 10 MB</p>
                        <p className="mt-0.5 text-xs text-ink/40">Drag a file here, or point here and press Ctrl+V</p>
                      </div>
                      <div className="mt-1 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => designInputRef.current?.click()}
                          className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-white hover:bg-primary/90 cursor-pointer"
                        >
                          Upload design
                        </button>
                        <button
                          type="button"
                          onClick={designInput.paste}
                          title="Paste a copied image as your complete design"
                          className="rounded-full border border-primary/20 bg-white px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                        >
                          Paste
                        </button>
                      </div>
                    </div>
                  )}
                </ImageDropZone>

                {!designDataUrl && (
                  <div className="space-y-6">
                    <p className="text-sm text-ink/60">
                      No finished design? Add your logo and a product photo, or pick a sample, and the AI puts them on the box.
                    </p>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={logoInput.fromInput}
                  className="hidden"
                />
                <input
                  ref={productInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                  onChange={productInput.fromInput}
                  className="hidden"
                />

                {[
                  {
                    key: "logo",
                    title: "Brand logo",
                    help: "PNG, JPG or SVG, up to 2 MB",
                    url: logoDataUrl,
                    name: logoName,
                    pick: () => logoInputRef.current?.click(),
                    input: logoInput,
                    clear: () => { setLogoDataUrl(null); setLogoName(""); },
                    icon: <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3zM12 12l8-4.5M12 12v9M12 12L4 7.5" />,
                  },
                  {
                    key: "product",
                    title: "Product photo",
                    help: "PNG or JPG, up to 3 MB",
                    url: productDataUrl,
                    name: productName,
                    pick: () => productInputRef.current?.click(),
                    input: productInput,
                    clear: () => { setProductDataUrl(null); setProductName(""); },
                    icon: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.8" /><path d="M20.5 16l-5-5-9 8.5" /></>,
                  },
                ].map((u) => (
                  <ImageDropZone
                    key={u.key}
                    take={u.input.take}
                    onError={setErrorMsg}
                    what={u.title.toLowerCase()}
                    dropLabel={`Drop your ${u.title.toLowerCase()} here`}
                    className="rounded-2xl border border-primary/10 p-4"
                  >
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={u.pick}
                        className={`flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl transition cursor-pointer ${
                          u.url ? "bg-panel" : "border-2 border-dashed border-primary/25 bg-panel/60 text-primary hover:border-primary"
                        }`}
                        aria-label={u.url ? `Change ${u.title.toLowerCase()}` : `Upload ${u.title.toLowerCase()}`}
                      >
                        {u.url ? (
                          <img
                            src={u.url}
                            alt={u.name}
                            className="max-h-full max-w-full object-contain p-1.5"
                            style={u.key === "product" ? { filter: `brightness(${1 + lightingPreset.brightness}) contrast(${1 + lightingPreset.contrast}) saturate(${1 + lightingPreset.saturation})` } : undefined}
                          />
                        ) : (
                          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{u.icon}</svg>
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold">{u.title}</p>
                        <p className="truncate text-sm text-ink/55">{u.url ? u.name : u.help}</p>
                        <p className="truncate text-xs text-ink/40">Drag a file here, or point here and press Ctrl+V</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        <button type="button" onClick={u.pick} className="rounded-full border border-primary/20 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer">
                          {u.url ? "Change" : "Upload"}
                        </button>
                        <button
                          type="button"
                          onClick={u.input.paste}
                          title={`Paste a copied image as your ${u.title.toLowerCase()}`}
                          className="rounded-full border border-primary/20 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                        >
                          Paste
                        </button>
                        {u.url && (
                          <button type="button" onClick={u.clear} className="rounded-full px-3 py-2 text-sm font-semibold text-error hover:bg-error/10 cursor-pointer">
                            Remove
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3">
                      <SamplePicker
                        kind={u.key}
                        take={u.input.take}
                        onError={setErrorMsg}
                        onAiMakes={u.key === "product" ? u.clear : undefined}
                        aiSelected={u.key === "product" && !u.url}
                      />
                    </div>

                    {u.key === "product" && u.url && (
                      <div className="mt-4 space-y-3 border-t border-primary/10 pt-4">
                        <p className="text-sm font-semibold">Lighting</p>
                        <div className="flex flex-wrap gap-2">
                          {LIGHTING_PRESETS.map((p) => (
                            <button
                              key={p.name}
                              type="button"
                              onClick={() => setLightingPreset(p)}
                              aria-pressed={lightingPreset.name === p.name}
                              className="pf-option rounded-full px-4 py-1.5 text-sm font-semibold"
                            >
                              {p.name}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={relighting}
                          onClick={handleAIRelight}
                          className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-2 text-sm font-semibold text-primary hover:bg-primary/15 disabled:opacity-60 cursor-pointer"
                        >
                          {relighting ? "Matching studio lighting…" : "AI: match lighting and clean the background"}
                        </button>
                      </div>
                    )}
                  </ImageDropZone>
                ))}
                  </div>
                )}

                {designDataUrl && (
                  <button
                    type="button"
                    onClick={() => openDesignInEditor()}
                    className="w-full rounded-full border border-primary/25 px-4 py-2.5 text-sm font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                  >
                    Open straight in editor with my design →
                  </button>
                )}
              </div>
            )}

            {step === 2 && (
              <div key="s2" className="pf-step-in space-y-7">
                <div>
                  <label htmlFor="create-prompt" className="text-xl font-bold">Describe your product</label>
                  <p className="mt-1 text-sm text-ink/60">
                    {designDataUrl
                      ? "Leave this blank to keep your uploaded design, or describe a new one for the AI to generate."
                      : "One or two lines is enough. Say what it is, who it is for and the feeling you want."}
                  </p>
                  <div className="relative mt-4">
                  <textarea
                    id="create-prompt"
                    rows={4}
                    maxLength={400}
                    value={prompt}
                    onChange={(e) => {
                      setPrompt(e.target.value);
                      if (e.target.value.trim()) setPromptError(false);
                    }}
                    aria-invalid={promptError}
                    aria-describedby={promptError ? "prompt-error" : undefined}
                    placeholder="e.g. Golden butter biscuit box for Mama's Bakery with chocolate chips"
                    className={`block w-full resize-none rounded-2xl border bg-white pl-4 pr-14 py-3.5 text-base text-ink placeholder:text-ink/40 focus:outline-none focus:ring-4 ${
                      promptError ? "border-error focus:ring-error/15" : "border-primary/20 focus:border-primary focus:ring-primary/10"
                    }`}
                  />
                  <VoiceButton
                    value={prompt}
                    maxLength={400}
                    onText={(t) => {
                      setPrompt(t);
                      if (t.trim()) setPromptError(false);
                    }}
                    className="absolute bottom-3 right-3"
                  />
                  </div>
                  <div className="mt-1.5 flex items-start justify-between gap-3">
                    {promptError ? (
                      <p id="prompt-error" role="alert" className="text-sm font-medium text-error">Please write a short description first.</p>
                    ) : (
                      <span />
                    )}
                    <span className="text-xs text-ink/45 tabular-nums">{prompt.length}/400</span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {PROMPT_IDEAS.map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        onClick={() => { setPrompt(idea); setPromptError(false); }}
                        className="rounded-full bg-panel px-3.5 py-1.5 text-xs font-semibold text-ink/70 hover:bg-primary/10 hover:text-primary cursor-pointer"
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-base font-bold">Style</p>
                  <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Style">
                    {AI_STYLES.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={style === s.id}
                        onClick={() => setStyle(s.id)}
                        title={s.hint}
                        className="pf-option rounded-full px-4 py-2 text-sm font-semibold"
                      >
                        {s.id}
                      </button>
                    ))}
                  </div>
                </div>

                <details className="group rounded-2xl border border-primary/10">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3">
                    <span className="text-sm font-bold">More options <span className="font-normal text-ink/55">· colour {colorLabel.toLowerCase()}, Magic Prompt {useMagicPrompt ? "on" : "off"}</span></span>
                    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  </summary>
                  <div className="space-y-5 border-t border-primary/10 p-4">
                <div>
                  <div className="flex items-baseline justify-between">
                    <p className="text-base font-bold">Main colour</p>
                    <span className="text-sm text-ink/60">{colorLabel}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setColorChoice("auto")}
                      aria-pressed={colorChoice === "auto"}
                      className="pf-option h-10 rounded-full px-4 text-sm font-semibold"
                    >
                      Auto
                    </button>
                    {PALETTES.map((p) => {
                      const active = colorChoice === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setColorChoice(p.id)}
                          title={p.label}
                          aria-label={p.label}
                          aria-pressed={active}
                          className={`relative flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
                            active ? "ring-2 ring-offset-2 ring-primary border-white scale-110" : "border-black/15 hover:scale-110"
                          }`}
                          style={{ backgroundColor: p.colors.dominant }}
                        >
                          <span className="h-3.5 w-3.5 rounded-full border border-white/60" style={{ backgroundColor: p.colors.accent }} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-2xl bg-panel p-4">
                  <div>
                    <p id="magic-label" className="text-sm font-bold">Magic Prompt</p>
                    <p className="mt-0.5 text-sm text-ink/60">
                      {useMagicPrompt
                        ? "On: your short text is turned into a full creative brief so the box looks shop-ready."
                        : "Off: the AI uses your exact words."}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={useMagicPrompt}
                    aria-labelledby="magic-label"
                    onClick={() => setUseMagicPrompt((v) => !v)}
                    className="pf-switch"
                  />
                </div>
                  </div>
                </details>
              </div>
            )}

            {step === 3 && (
              <div key="s3" className="pf-step-in space-y-6">
                <div>
                  <h2 className="text-xl font-bold">Make a nutrition label for your design?</h2>
                  <p className="mt-1 text-sm text-ink/60">
                    It is added to your final design. Just trying PackForge? Skip it. You can add or edit it later in the editor&apos;s Nutrition tab.
                  </p>
                </div>
                {!nutrition ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setNutrition(defaultNutrition())}
                      className="pf-option rounded-2xl p-5 text-left"
                    >
                      <span className="block text-base font-bold">Yes, add a nutrition label</span>
                      <span className="mt-1 block text-sm text-ink/60">Pick a label type, enter the facts, choose the look.</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleStartGenerate(e, null)}
                      className="pf-option rounded-2xl p-5 text-left"
                    >
                      <span className="block text-base font-bold">Skip, design without it</span>
                      <span className="mt-1 block text-sm text-ink/60">Goes straight to your design.</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <NutritionLabelForm value={nutrition} onChange={setNutrition} showPlace={false} />
                    <button
                      type="button"
                      onClick={() => setNutrition(null)}
                      className="text-sm font-semibold text-ink/60 hover:text-primary cursor-pointer"
                    >
                      Don&apos;t add a label
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Step buttons */}
            <div className="mt-8 flex items-center justify-between gap-3 border-t border-primary/10 pt-6">
              {step > 0 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => s - 1)}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full px-5 text-sm font-semibold text-ink/70 hover:bg-panel cursor-pointer"
                >
                  ← Back
                </button>
              ) : (
                <span />
              )}
              {/* Separate keys: React must not turn the clicked Next button into the submit button mid-click (that submits the form) */}
              {canNext ? (
                <button
                  key="next"
                  type="button"
                  onClick={() => setStep((s) => s + 1)}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-7 text-sm font-bold text-white hover:bg-ink/85 cursor-pointer"
                >
                  {step === 1 && !designDataUrl && !logoDataUrl && !productDataUrl ? "Skip" : "Next"} →
                </button>
              ) : (
                <button key="submit" type="submit" className="pf-cta inline-flex min-h-12 items-center gap-2 rounded-full px-8 text-base font-bold cursor-pointer">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z" /></svg>
                  {designDataUrl && !prompt.trim()
                    ? "Open in editor with my design"
                    : baseShape?.group === "label"
                      ? "Design my label"
                      : baseShape?.group === "pouch"
                        ? "Design my pouch"
                        : "Design my box"}
                </button>
              )}
            </div>
          </div>

          {/* RIGHT: big live 3D box + summary (stays on screen) */}
          <aside className="order-first lg:order-none lg:sticky lg:top-24 space-y-4">
            <div className="pf-card overflow-hidden p-2">
              <div className="pf-stage rounded-[16px]">
                <Box3D
                  length={Number(sizeDims.length) || 100}
                  width={Number(sizeDims.width) || 50}
                  height={Number(sizeDims.height) || 150}
                  boxType={baseShape?.boxType}
                  shape={selectedShape?.uploaded ? selectedShape : null}
                  sheetUrl={designDataUrl || selectedShape?.artUrl || null}
                  size={previewH}
                />
              </div>
              <div className="flex items-center justify-between px-3 pb-2 pt-3">
                <div className="min-w-0">
                  <p className="truncate font-bold">{shapeTitle}</p>
                  <p className="text-sm text-ink/60 tabular-nums">
                    {baseShape?.boxType ? describeSize(baseShape.boxType, sizeDims) : `${sizeDims.length} × ${sizeDims.width} × ${sizeDims.height} mm`}
                    {flatDimensions && <> · flat {flatDimensions.width} × {flatDimensions.height} mm</>}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-panel px-3 py-1 text-xs font-semibold text-ink/60">Drag to turn</span>
              </div>
            </div>

            <dl className="pf-card grid grid-cols-2 gap-x-4 gap-y-3 p-5 text-sm">
              <dt className="text-ink/55">Style</dt>
              <dd className="text-right font-semibold">{style}</dd>
              <dt className="text-ink/55">Colour</dt>
              <dd className="flex items-center justify-end gap-2 font-semibold">
                {colorDot && <span className="h-4 w-4 rounded-full border border-black/10" style={{ backgroundColor: colorDot.dominant }} />}
                <span className="truncate">{colorLabel}</span>
              </dd>
              <dt className="text-ink/55">Design</dt>
              <dd className="truncate text-right font-semibold" title={designName || undefined}>
                {designDataUrl
                  ? designName || "Uploaded"
                  : [logoDataUrl && "Logo", productDataUrl && "Photo"].filter(Boolean).join(" + ") || "AI makes it"}
              </dd>
              <dt className="text-ink/55">Nutrition label</dt>
              <dd className="text-right font-semibold">
                {nutrition ? NUTRITION_FORMATS.find((f) => f.id === nutrition.format)?.label : "None"}
              </dd>
              <dt className="text-ink/55">Description</dt>
              <dd className="truncate text-right font-semibold" title={prompt}>{prompt.trim() || "Not written yet"}</dd>
            </dl>
          </aside>
        </form>
      </main>
    </div>
  );
}
