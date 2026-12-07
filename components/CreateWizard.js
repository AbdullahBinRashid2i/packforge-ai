"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Button from "./ui/Button";
import StatusMessage from "./ui/StatusMessage";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import { PALETTES } from "../lib/palettes";

const BOX_SHAPES = [
  {
    id: "tuck-top-box",
    name: "Tuck-Top Box",
    subtitle: "Classic biscuit & gift box",
    svgUrl: "/templates/tuck-top-box.svg",
    flatDimensions: { width: 280, height: 220, unit: "mm" },
  },
  {
    id: "sleeve-box",
    name: "Sleeve Box",
    subtitle: "Wrap-around tray band",
    svgUrl: "/templates/sleeve-box.svg",
    flatDimensions: { width: 290, height: 150, unit: "mm" },
  },
  {
    id: "flat-pouch",
    name: "Flat Pouch",
    subtitle: "Small snack or coffee pouch",
    svgUrl: "/templates/flat-pouch.svg",
    flatDimensions: { width: 180, height: 220, unit: "mm" },
  },
];

const AI_STYLES = ["Modern", "Festive", "Minimal", "Kids", "Premium"];
const LIGHTING_PRESETS = [
  { name: "Original", brightness: 0, contrast: 0, saturation: 0, hue: 0 },
  { name: "Studio", brightness: 0.1, contrast: 0.12, saturation: 0.05, hue: 0 },
  { name: "Warm", brightness: 0.06, contrast: 0.08, saturation: 0.14, hue: 0.05 },
  { name: "Cool", brightness: 0.05, contrast: 0.1, saturation: -0.06, hue: -0.08 },
  { name: "Pop", brightness: 0.04, contrast: 0.2, saturation: 0.22, hue: 0 },
];

export default function CreateWizard() {
  const router = useRouter();
  const logoInputRef = useRef(null);
  const productInputRef = useRef(null);

  const [selectedShape, setSelectedShape] = useState(BOX_SHAPES[0]);
  const [flatDimensions, setFlatDimensions] = useState(BOX_SHAPES[0].flatDimensions);
  const [useCustomSize, setUseCustomSize] = useState(false);
  const [boxLength, setBoxLength] = useState("100");
  const [boxWidth, setBoxWidth] = useState("50");
  const [boxHeight, setBoxHeight] = useState("150");
  const [dieCutLoading, setDieCutLoading] = useState(false);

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

  const readImageFile = (file, maxMb, onDone) => {
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      setErrorMsg(`File is too large. Please pick an image under ${maxMb} MB.`);
      return;
    }
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onDone(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFetchCustomDieCut = async () => {
    const l = Number(boxLength);
    const w = Number(boxWidth);
    const h = Number(boxHeight);
    if (!Number.isFinite(l) || !Number.isFinite(w) || !Number.isFinite(h) || l < 20 || l > 500 || w < 20 || w > 500 || h < 20 || h > 500) {
      setErrorMsg("Each box size must be between 20 mm and 500 mm.");
      return;
    }
    setErrorMsg(null);
    setDieCutLoading(true);
    try {
      const res = await fetch("/api/diecut", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({ length: l, width: w, height: h }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not create custom die-cut.");
        return;
      }
      setSelectedShape({
        id: `custom-${l}x${w}x${h}`,
        name: `Custom ${l}x${w}x${h} mm`,
        svgText: data.svgText,
      });
      setFlatDimensions(data.artworkDimensions || { width: 300, height: 240, unit: "mm" });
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

  const handleStartGenerate = (e) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setErrorMsg("Please write a short 1-2 line description of your product box.");
      return;
    }

    try {
      sessionStorage.setItem(
        "packforge_setup",
        JSON.stringify({
          selectedShape,
          flatDimensions,
          prompt: prompt.trim(),
          style,
          colorChoice,
          useMagicPrompt,
          logoDataUrl,
          productDataUrl,
          lighting: lightingPreset,
        })
      );
      router.push("/editor?from=create");
    } catch {
      setErrorMsg("Your uploaded images are too big to pass forward. Try smaller files under 1.5 MB.");
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      {/* Header */}
      <header className="w-full border-b border-primary/10 bg-white/90">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link
            href="/"
            className="text-xl font-bold tracking-tight text-primary"
            style={{ fontFamily: "var(--font-poppins)" }}
          >
            PackForge AI
          </Link>
          <nav className="flex items-center gap-6 text-sm font-medium">
            <Link href="/" className="text-ink/80 hover:text-primary transition">
              Home
            </Link>
            <Link href="/create" className="text-primary font-semibold">
              New Design
            </Link>
            <Link href="/editor" className="text-ink/80 hover:text-primary transition">
              Studio Editor
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="text-center space-y-2">
          <span className="inline-block px-3 py-1 rounded-full bg-panel text-primary text-xs font-semibold uppercase tracking-wide">
            Guided Packaging Setup
          </span>
          <h1 className="text-3xl font-bold text-primary">
            Set up your box in 3 quick steps
          </h1>
          <p className="text-sm text-ink/70 max-w-xl mx-auto">
            Upload your logo and product photo (optional), describe your product,
            and AI designs the entire box for you.
          </p>
        </div>

        {errorMsg && <StatusMessage>{errorMsg}</StatusMessage>}

        <form onSubmit={handleStartGenerate} className="space-y-6">
          {/* STEP 1: BOX SHAPE & SIZE */}
          <section className="bg-panel rounded-[12px] p-5 border border-primary/10 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-primary">
                1. Pick a box shape or size
              </h2>
              <button
                type="button"
                onClick={() => setUseCustomSize((v) => !v)}
                className="text-xs font-semibold text-primary underline cursor-pointer"
              >
                {useCustomSize ? "Use preset shapes" : "Enter custom size (mm)"}
              </button>
            </div>

            {!useCustomSize ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {BOX_SHAPES.map((shape) => {
                  const active = selectedShape?.id === shape.id;
                  return (
                    <button
                      key={shape.id}
                      type="button"
                      onClick={() => {
                        setSelectedShape(shape);
                        setFlatDimensions(shape.flatDimensions);
                      }}
                      className={`p-3 rounded-[12px] border text-left transition flex items-center gap-3 cursor-pointer ${
                        active
                          ? "bg-white border-primary ring-2 ring-primary/20 shadow-sm"
                          : "bg-white/80 border-primary/10 hover:border-primary/40"
                      }`}
                    >
                      <img
                        src={shape.svgUrl}
                        alt={shape.name}
                        className="w-12 h-10 object-contain shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-primary truncate">
                          {shape.name}
                        </div>
                        <div className="text-[11px] text-ink/65 truncate">
                          {shape.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-white rounded-[12px] p-4 border border-primary/10 space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <label className="text-xs text-ink/75">
                    Length (mm)
                    <input
                      type="number"
                      min={20}
                      max={500}
                      value={boxLength}
                      onChange={(e) => setBoxLength(e.target.value)}
                      className="mt-1 w-full rounded-[12px] border border-primary/20 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-xs text-ink/75">
                    Width (mm)
                    <input
                      type="number"
                      min={20}
                      max={500}
                      value={boxWidth}
                      onChange={(e) => setBoxWidth(e.target.value)}
                      className="mt-1 w-full rounded-[12px] border border-primary/20 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="text-xs text-ink/75">
                    Height (mm)
                    <input
                      type="number"
                      min={20}
                      max={500}
                      value={boxHeight}
                      onChange={(e) => setBoxHeight(e.target.value)}
                      className="mt-1 w-full rounded-[12px] border border-primary/20 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-ink/70">
                    Active: <strong>{selectedShape.name}</strong> ({flatDimensions.width} × {flatDimensions.height} mm)
                  </span>
                  <button
                    type="button"
                    disabled={dieCutLoading}
                    onClick={handleFetchCustomDieCut}
                    className="px-4 py-2 rounded-[12px] bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
                  >
                    {dieCutLoading ? "Fetching die-cut..." : "Load custom die-cut"}
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* STEP 2: OPTIONAL BRAND LOGO & PRODUCT PHOTO + LIGHTING */}
          <section className="bg-panel rounded-[12px] p-5 border border-primary/10 space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-primary">
                2. Upload your Logo &amp; Product Photo{" "}
                <span className="text-xs font-normal text-ink/60">(Optional)</span>
              </h2>
              <p className="text-xs text-ink/70 mt-0.5">
                If you upload them, AI places your real logo and product automatically.
                Leave empty if you want AI to create everything from scratch.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Logo uploader */}
              <div className="bg-white rounded-[12px] p-4 border border-primary/15 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-primary">Brand Logo</span>
                  {logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setLogoDataUrl(null);
                        setLogoName("");
                      }}
                      className="text-xs text-error hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <input
                  ref={logoInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    readImageFile(f, 2, (url, name) => {
                      setLogoDataUrl(url);
                      setLogoName(name);
                    });
                  }}
                  className="hidden"
                />

                {logoDataUrl ? (
                  <div className="h-28 rounded-lg bg-bg border border-primary/10 flex items-center justify-center p-2">
                    <img src={logoDataUrl} alt={logoName} className="max-h-full max-w-full object-contain" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="w-full h-28 rounded-lg border-2 border-dashed border-primary/25 hover:border-primary bg-bg/60 flex flex-col items-center justify-center text-xs text-ink/70 cursor-pointer transition"
                  >
                    <span className="font-semibold text-primary">Click to upload logo</span>
                    <span className="mt-1">PNG, JPG, or SVG (optional)</span>
                  </button>
                )}
              </div>

              {/* Product photo uploader + lighting harmonizer */}
              <div className="bg-white rounded-[12px] p-4 border border-primary/15 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-primary">Product Photo</span>
                  {productDataUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setProductDataUrl(null);
                        setProductName("");
                      }}
                      className="text-xs text-error hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <input
                  ref={productInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    readImageFile(f, 3, (url, name) => {
                      setProductDataUrl(url);
                      setProductName(name);
                    });
                  }}
                  className="hidden"
                />

                {productDataUrl ? (
                  <div className="space-y-2.5">
                    <div className="h-28 rounded-lg bg-bg border border-primary/10 flex items-center justify-center p-2">
                      <img
                        src={productDataUrl}
                        alt={productName}
                        className="max-h-full max-w-full object-contain transition"
                        style={{
                          filter: `brightness(${1 + lightingPreset.brightness}) contrast(${1 + lightingPreset.contrast}) saturate(${1 + lightingPreset.saturation})`,
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {LIGHTING_PRESETS.map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() => setLightingPreset(p)}
                          className={`px-2 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                            lightingPreset.name === p.name
                              ? "bg-primary text-white border-primary"
                              : "bg-bg text-ink border-primary/15"
                          }`}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={relighting}
                      onClick={handleAIRelight}
                      className="w-full py-1.5 px-3 rounded-[10px] bg-primary/10 text-primary text-xs font-semibold hover:bg-primary hover:text-white transition cursor-pointer disabled:opacity-60"
                    >
                      {relighting ? "Matching studio lighting..." : "AI Match Lighting & Clean BG"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => productInputRef.current?.click()}
                    className="w-full h-28 rounded-lg border-2 border-dashed border-primary/25 hover:border-primary bg-bg/60 flex flex-col items-center justify-center text-xs text-ink/70 cursor-pointer transition"
                  >
                    <span className="font-semibold text-primary">Click to upload product</span>
                    <span className="mt-1">PNG or JPG (optional)</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* STEP 3: PROMPT & MAGIC PROMPT */}
          <section className="bg-panel rounded-[12px] p-5 border border-primary/10 space-y-4">
            <h2 className="text-lg font-semibold text-primary">
              3. Describe your product box
            </h2>

            <textarea
              rows={3}
              maxLength={400}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Golden butter biscuit box for Mama's Bakery with chocolate chips"
              className="w-full rounded-[12px] border border-primary/20 bg-white px-4 py-3 text-sm text-ink placeholder:text-ink/45 focus:outline-none focus:border-primary resize-none"
            />

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-primary">Style &amp; Fonts</div>
              <div className="flex flex-wrap gap-2">
                {AI_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStyle(s)}
                    className={`px-3.5 py-1.5 rounded-[12px] text-xs font-semibold border transition cursor-pointer ${
                      style === s
                        ? "bg-primary text-white border-primary"
                        : "bg-white text-ink/80 border-primary/15 hover:border-primary"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Main color round swatches */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-primary">Main color</span>
                <span className="text-ink/70">
                  {colorChoice === "auto"
                    ? "Auto"
                    : PALETTES.find((p) => p.id === colorChoice)?.label || colorChoice}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setColorChoice("auto")}
                  title="Auto (from prompt, AI, or style)"
                  aria-label="Auto color"
                  className={`h-7 px-3 rounded-full text-xs font-semibold border transition cursor-pointer ${
                    colorChoice === "auto"
                      ? "bg-primary text-white border-primary ring-2 ring-primary/25"
                      : "bg-white text-ink/80 border-primary/20 hover:border-primary"
                  }`}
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
                      className={`w-7 h-7 rounded-full border transition cursor-pointer relative flex items-center justify-center ${
                        active
                          ? "ring-2 ring-offset-2 ring-primary border-white scale-110"
                          : "border-black/20 hover:scale-105"
                      }`}
                      style={{ backgroundColor: p.colors.dominant }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/60"
                        style={{ backgroundColor: p.colors.accent }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Magic Prompt Enhancer switch */}
            <div className="bg-white rounded-[12px] p-3.5 border border-primary/15 flex flex-wrap items-center justify-between gap-3">
              <div className="max-w-lg">
                <div className="text-xs font-semibold text-primary">
                  Magic Prompt: {useMagicPrompt ? "ON (Recommended)" : "OFF (Exact words)"}
                </div>
                <p className="text-[11px] text-ink/70 mt-0.5">
                  Short 1–2 line prompts are expanded into a full creative brief (texture,
                  lighting, typography &amp; back table) so the design looks store-ready.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUseMagicPrompt((v) => !v)}
                className={`px-3 py-1.5 rounded-[12px] text-xs font-semibold border cursor-pointer transition ${
                  useMagicPrompt
                    ? "bg-primary text-white border-primary"
                    : "bg-panel text-ink border-primary/20"
                }`}
              >
                {useMagicPrompt ? "Stop Magic Prompt" : "Turn On Magic Prompt"}
              </button>
            </div>
          </section>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
            <Link
              href="/editor"
              className="text-sm font-medium text-primary hover:underline"
            >
              Skip AI &amp; open blank studio editor →
            </Link>

            <Button
              type="submit"
              variant="accent"
              size="lg"
              className="w-full sm:w-auto"
            >
              Generate Full Packaging →
            </Button>
          </div>
        </form>
      </main>
    </div>
  );
}
