"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as fabric from "fabric";
import { PALETTES } from "../lib/palettes";
import { getFontPairing } from "../lib/fonts";
import { mulberry32 } from "../lib/random";
import {
  chooseLayoutSpec,
  FRONT_ARCHETYPE_LABELS,
} from "../lib/layouts/chooseLayoutSpec";
import { FRONT_REGISTRY, renderFrontOnly } from "../lib/layouts/front";
import { SIDE_REGISTRY } from "../lib/layouts/sides";
import { BACK_REGISTRY, drawTopFlap } from "../lib/layouts/back";
import {
  getPanelSafeRect,
  loadCanvasFonts,
} from "../lib/layouts/helpers";
import { createPatternLayer } from "../lib/patterns";
import {
  createPanelCenterGlow,
  createPaperGrainLayer,
} from "../lib/effects";
import {
  buildDieCutMaskSvg,
  extractDieCutPanels,
  getSvgUnitScale,
} from "../lib/dieCutMask";

const SAMPLE_MOCK_PLAN = {
  style: "Premium",
  brandName: "Golden Hearth",
  productName: "Chocolate Biscuits",
  tagline: "Baked Fresh Daily",
  netWeight: "NET WT 250G",
  badgeText: "100% NATURAL",
  backHeadline: "Crafted With Care",
  backBody:
    "Slow-baked in small batches using rich cocoa, butter, and heritage flour for crisp warmth.",
  nutritionFacts: {
    servingSize: "30g",
    rows: [
      { label: "Calories", value: "140" },
      { label: "Total Fat", value: "7g" },
      { label: "Sugars", value: "8g" },
    ],
  },
  sideText: "GOLDEN HEARTH",
  topFlapText: "TASTE THE CRAFT",
};

const STYLES = ["Premium", "Festive", "Modern", "Minimal", "Kids"];

// Render the full Tuck-Top die-cut box from a chosen front card on a StaticCanvas
async function renderFullBoxPreview(card) {
  if (!card || typeof document === "undefined") return null;
  const W = 800;
  const H = 600;
  const resp = await fetch("/templates/tuck-top-api.svg");
  const rawSvg = await resp.text();
  const parsed = await fabric.loadSVGFromString(rawSvg);
  const objects = (parsed.objects || []).filter(Boolean);
  if (!objects.length) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  objects.forEach((o) => {
    const br = o.getBoundingRect();
    minX = Math.min(minX, br.left);
    minY = Math.min(minY, br.top);
    maxX = Math.max(maxX, br.left + br.width);
    maxY = Math.max(maxY, br.top + br.height);
  });

  const dieCutGroup = fabric.util.groupSVGElements(objects, parsed.options);
  const padding = 50;
  const scale = Math.min(
    (W - padding * 2) / (dieCutGroup.width || 1),
    (H - padding * 2) / (dieCutGroup.height || 1)
  );
  objects.forEach((obj) => {
    const s = typeof obj.stroke === "string" ? obj.stroke.toUpperCase() : "";
    if (s === "#00FF00") {
      obj.set({ stroke: "#0B4635", strokeDashArray: [6, 4] });
    } else if (s === "#FF0000" || s === "#000000") {
      obj.set({ stroke: "#1B1B1B" });
    }
    obj.set({ strokeUniform: true, strokeWidth: Math.max(obj.strokeWidth || 1.5, 1.5) });
  });
  dieCutGroup.scale(scale);
  dieCutGroup.set({
    left: W / 2,
    top: H / 2,
    originX: "center",
    originY: "center",
  });

  const rawW = Math.max(1, maxX - minX);
  const rawH = Math.max(1, maxY - minY);
  const svgCenterX = minX + rawW / 2;
  const svgCenterY = minY + rawH / 2;
  const panelsData = extractDieCutPanels(rawSvg);
  const unitScale = getSvgUnitScale(panelsData.viewBox.rawWidthAttr);
  const boxW = dieCutGroup.getScaledWidth();
  const boxH = dieCutGroup.getScaledHeight();

  const maskSvg = buildDieCutMaskSvg(rawSvg);
  let maskTpl = null;
  if (maskSvg) {
    const mRes = await fabric.loadSVGFromString(maskSvg);
    const mObjs = (mRes.objects || []).filter(Boolean);
    if (mObjs.length) {
      let mMinX = Infinity;
      let mMinY = Infinity;
      let mMaxX = -Infinity;
      let mMaxY = -Infinity;
      mObjs.forEach((o) => {
        const br = o.getBoundingRect();
        mMinX = Math.min(mMinX, br.left);
        mMinY = Math.min(mMinY, br.top);
        mMaxX = Math.max(mMaxX, br.left + br.width);
        mMaxY = Math.max(mMaxY, br.top + br.height);
      });
      const mCenterX = (mMinX + mMaxX) / 2;
      const mCenterY = (mMinY + mMaxY) / 2;
      maskTpl = fabric.util.groupSVGElements(mObjs, mRes.options);
      maskTpl.set({
        scaleX: boxW / (maskTpl.width || 1),
        scaleY: boxH / (maskTpl.height || 1),
        left: W / 2 + (mCenterX - svgCenterX) * scale,
        top: H / 2 + (mCenterY - svgCenterY) * scale,
        originX: "center",
        originY: "center",
        absolutePositioned: true,
      });
    }
  }

  const clipFactory = async () => {
    if (!maskTpl) return null;
    const c = await maskTpl.clone();
    c.set({ absolutePositioned: true });
    return c;
  };

  const boxCanvasEl = document.createElement("canvas");
  boxCanvasEl.width = W;
  boxCanvasEl.height = H;
  boxCanvasEl.getContext("2d", { willReadFrequently: true });

  const staticCanvas = new fabric.StaticCanvas(boxCanvasEl, {
    width: W,
    height: H,
    backgroundColor: "#FFFFFF",
    enableRetinaScaling: false,
  });

  try {
    const fonts = getFontPairing(null, card.style);
    await loadCanvasFonts(fonts);

    const { palette, plan, layoutSpec, seed } = card;
    const boxW = dieCutGroup.getScaledWidth();
    const boxH = dieCutGroup.getScaledHeight();
    const boxRect = { cx: W / 2, cy: H / 2, w: boxW, h: boxH };

    const bgBase = new fabric.Rect({
      left: W / 2,
      top: H / 2,
      originX: "center",
      originY: "center",
      width: boxW + 4,
      height: boxH + 4,
      fill: palette.dominant,
      clipPath: await clipFactory(),
    });
    staticCanvas.add(bgBase);

    const u = unitScale || 1;
    const vx = panelsData?.viewBox?.minX || 0;
    const vy = panelsData?.viewBox?.minY || 0;
    const mapP = (p) =>
      p
        ? {
            cx: W / 2 + ((p.x + p.width / 2 - vx) * u - svgCenterX) * scale,
            cy: H / 2 + ((p.y + p.height / 2 - vy) * u - svgCenterY) * scale,
            w: p.width * u * scale,
            h: p.height * u * scale,
          }
        : null;

    const front = mapP(panelsData?.front);
    const back = mapP(panelsData?.back);
    const leftSide = mapP(panelsData?.leftSide);
    const rightSide = mapP(panelsData?.rightSide);
    const topFlap = mapP(panelsData?.topFlap);
    const insetPx = 10;
    const rng = mulberry32(seed);

    for (const panel of [front, leftSide, rightSide, back]) {
      if (!panel) continue;
      const glow = createPanelCenterGlow(panel, palette, await clipFactory(), 0.2);
      if (glow) staticCanvas.add(glow);
      const pat = createPatternLayer(layoutSpec.patternId, panel, palette, rng);
      if (pat) staticCanvas.add(pat);
    }

    const frontDraw =
      FRONT_REGISTRY[layoutSpec.frontArchetype] || FRONT_REGISTRY.heroCenter;
    if (front) {
      await frontDraw(staticCanvas, {
        panel: front,
        safe: getPanelSafeRect(front, insetPx),
        palette,
        fonts,
        fixedFacts: null,
        plan,
        assets: {},
        layoutSpec,
        rng,
        clipFactory,
        boxRect,
      });
    }

    const sideDraw =
      SIDE_REGISTRY[layoutSpec.sideStyleLeft] || SIDE_REGISTRY.stripeVertical;
    if (leftSide) {
      await sideDraw(staticCanvas, {
        panel: leftSide,
        safe: getPanelSafeRect(leftSide, insetPx),
        dir: -1,
        label: "Left Side",
        palette,
        fonts,
        fixedFacts: null,
        plan,
        assets: {},
        layoutSpec,
        rng,
        clipFactory,
        boxRect,
      });
    }
    if (rightSide) {
      await sideDraw(staticCanvas, {
        panel: rightSide,
        safe: getPanelSafeRect(rightSide, insetPx),
        dir: 1,
        label: "Right Side",
        palette,
        fonts,
        fixedFacts: null,
        plan,
        assets: {},
        layoutSpec,
        rng,
        clipFactory,
        boxRect,
      });
    }

    const backDraw =
      BACK_REGISTRY[layoutSpec.backStyle] || BACK_REGISTRY.centeredCard;
    if (back) {
      await backDraw(staticCanvas, {
        panel: back,
        safe: getPanelSafeRect(back, insetPx),
        palette,
        fonts,
        fixedFacts: null,
        plan,
        assets: {},
        layoutSpec,
        rng,
        clipFactory,
        boxRect,
      });
    }

    if (topFlap) {
      await drawTopFlap(staticCanvas, {
        panel: topFlap,
        safe: getPanelSafeRect(topFlap, 8),
        palette,
        fonts,
        fixedFacts: null,
        plan,
        assets: {},
        layoutSpec,
        rng,
        clipFactory,
        boxRect,
      });
    }

    const grain = await createPaperGrainLayer(boxRect, {
      rng,
      clipPath: await clipFactory(),
      seed,
      visible: true,
    });
    if (grain) staticCanvas.add(grain);

    staticCanvas.add(dieCutGroup);
    staticCanvas.renderAll();
    return staticCanvas.toDataURL({ format: "png", multiplier: 1 });
  } finally {
    staticCanvas.dispose();
  }
}

export default function VarietyContactSheet() {
  const [cards, setCards] = useState([]);
  const [rendering, setRendering] = useState(true);
  const [selectedStyle, setSelectedStyle] = useState("Mixed");
  const [selectedSeed, setSelectedSeed] = useState(1);
  const [fullBoxUrl, setFullBoxUrl] = useState(null);
  const [fullBoxLoading, setFullBoxLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function renderAll() {
      setRendering(true);
      const list = [];
      let prevSpec = null;

      for (let seed = 1; seed <= 12; seed++) {
        const styleForSeed =
          selectedStyle === "Mixed"
            ? STYLES[(seed - 1) % STYLES.length]
            : selectedStyle;
        const paletteEntry = PALETTES[(seed - 1) % PALETTES.length];
        const fonts = getFontPairing(null, styleForSeed);
        const layoutSpec = chooseLayoutSpec(
          styleForSeed,
          { frontAspect: 100 / 150 },
          seed,
          prevSpec
        );
        prevSpec = layoutSpec;

        const plan = {
          ...SAMPLE_MOCK_PLAN,
          style: styleForSeed,
          colors: paletteEntry.colors,
        };

        const dataUrl = await renderFrontOnly({
          width: 220,
          height: 330,
          palette: paletteEntry.colors,
          fonts,
          plan,
          assets: {},
          layoutSpec,
          rng: mulberry32(seed),
          showTexture: true,
        });

        list.push({
          seed,
          style: styleForSeed,
          paletteLabel: paletteEntry.label,
          palette: paletteEntry.colors,
          plan,
          layoutSpec,
          dataUrl,
        });
      }

      if (!cancelled) {
        setCards(list);
        setRendering(false);
      }
    }

    renderAll();
    return () => {
      cancelled = true;
    };
  }, [selectedStyle]);

  // Render Full-Box View whenever cards load or user clicks a card
  useEffect(() => {
    const chosen = cards.find((c) => c.seed === selectedSeed) || cards[0];
    if (!chosen) return;
    let cancelled = false;
    setFullBoxLoading(true);
    renderFullBoxPreview(chosen)
      .then((url) => {
        if (!cancelled) setFullBoxUrl(url);
      })
      .finally(() => {
        if (!cancelled) setFullBoxLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cards, selectedSeed]);

  const chosenCard = cards.find((c) => c.seed === selectedSeed) || cards[0];

  const handleDownloadContactSheet = async () => {
    if (!cards.length) return;
    const cols = 4;
    const rows = 3;
    const cardW = 240;
    const imgH = 340;
    const labelH = 74;
    const gap = 20;
    const pad = 28;

    const sheetW = pad * 2 + cols * cardW + (cols - 1) * gap;
    const sheetH = pad * 2 + 54 + rows * (imgH + labelH) + (rows - 1) * gap;

    const out = document.createElement("canvas");
    out.width = sheetW;
    out.height = sheetH;
    const ctx = out.getContext("2d");

    ctx.fillStyle = "#FAF9F5";
    ctx.fillRect(0, 0, sheetW, sheetH);

    ctx.fillStyle = "#0B4635";
    ctx.font = "bold 22px sans-serif";
    ctx.fillText(
      `PackForge AI — Variety Contact Sheet (${selectedStyle}, Seeds 1–12)`,
      pad,
      pad + 22
    );

    await Promise.all(
      cards.map(
        (card, idx) =>
          new Promise((resolve) => {
            const col = idx % cols;
            const row = Math.floor(idx / cols);
            const x = pad + col * (cardW + gap);
            const y = pad + 48 + row * (imgH + labelH + gap);

            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(x, y, cardW, imgH + labelH);
            ctx.strokeStyle = "#CBD5E1";
            ctx.strokeRect(x, y, cardW, imgH + labelH);

            const drawText = () => {
              ctx.fillStyle = "#0B4635";
              ctx.font = "bold 12px sans-serif";
              ctx.fillText(
                `Seed ${card.seed} • ${card.style} (${card.paletteLabel})`,
                x + 8,
                y + imgH + 18
              );
              ctx.fillStyle = "#334155";
              ctx.font = "10px monospace";
              ctx.fillText(
                `${card.layoutSpec.frontArchetype} | ${card.layoutSpec.patternId}`,
                x + 8,
                y + imgH + 35
              );
              ctx.fillText(
                `${card.layoutSpec.wordmarkStyle} | ${card.layoutSpec.sideStyleLeft} | ${card.layoutSpec.backStyle}`,
                x + 8,
                y + imgH + 51
              );
              resolve();
            };

            if (!card.dataUrl) {
              drawText();
              return;
            }
            const img = new Image();
            img.onload = () => {
              ctx.drawImage(img, x + 10, y + 8, cardW - 20, imgH - 16);
              drawText();
            };
            img.onerror = drawText;
            img.src = card.dataUrl;
          })
      )
    );

    const link = document.createElement("a");
    link.href = out.toDataURL("image/png");
    link.download = `packforge-contact-sheet-${selectedStyle.toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-bg text-ink p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-[12px] border border-primary/15 shadow-sm">
          <div>
            <h1 className="text-xl font-bold text-primary">
              Dev Variety Contact Sheet (Seeds 1–12)
            </h1>
            <p className="text-xs text-ink/70">
              Click any front-only card to inspect its full-box die-cut below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["Mixed", "Premium", "Festive", "Modern", "Minimal", "Kids"].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setSelectedStyle(st)}
                className={`px-3 py-1.5 rounded-[10px] text-xs font-semibold border cursor-pointer ${
                  selectedStyle === st
                    ? "bg-primary text-white border-primary"
                    : "bg-panel text-ink border-primary/15"
                }`}
              >
                {st}
              </button>
            ))}

            <button
              type="button"
              disabled={rendering || cards.length === 0}
              onClick={handleDownloadContactSheet}
              className="px-4 py-2 rounded-[12px] bg-accent text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              Download contact sheet (PNG)
            </button>

            <Link
              href="/editor"
              className="px-3 py-2 rounded-[12px] bg-panel text-primary text-xs font-semibold hover:bg-primary hover:text-white transition"
            >
              Back to Editor
            </Link>
          </div>
        </header>

        {/* Front-Only 3x4 Contact Sheet */}
        {rendering ? (
          <div className="bg-white rounded-[12px] p-12 text-center text-sm text-ink/70 border border-primary/10">
            Rendering 12 seeded thumbnails...
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {cards.map((card) => {
              const isSelected = chosenCard?.seed === card.seed;
              const archLabel =
                FRONT_ARCHETYPE_LABELS[card.layoutSpec.frontArchetype] ||
                card.layoutSpec.frontArchetype;

              return (
                <button
                  key={card.seed}
                  type="button"
                  onClick={() => setSelectedSeed(card.seed)}
                  className={`text-left bg-white rounded-[12px] p-3 border shadow-sm space-y-2 transition cursor-pointer ${
                    isSelected
                      ? "border-primary ring-2 ring-primary/30"
                      : "border-primary/15 hover:border-primary/50"
                  }`}
                >
                  <div className="bg-panel rounded-lg p-2 flex items-center justify-center">
                    {card.dataUrl && (
                      <img
                        src={card.dataUrl}
                        alt={`Seed ${card.seed}`}
                        className="w-full h-auto rounded object-contain"
                      />
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-primary">
                      Seed {card.seed} &middot; {archLabel}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-panel text-primary font-semibold">
                      {card.style}
                    </span>
                  </div>

                  <pre className="text-[10px] leading-tight bg-bg p-2 rounded border border-primary/10 overflow-x-auto text-ink/80">
                    {JSON.stringify(card.layoutSpec, null, 2)}
                  </pre>
                </button>
              );
            })}
          </div>
        )}

        {/* Full-Box View Derived From Chosen Front */}
        {chosenCard && (
          <section className="bg-white rounded-[14px] p-5 border border-primary/15 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-primary">
                  Full-Box View &mdash; Chosen Front: Seed {chosenCard.seed} (
                  {FRONT_ARCHETYPE_LABELS[chosenCard.layoutSpec.frontArchetype]})
                </h2>
                <p className="text-xs text-ink/70">
                  Derived sides &amp; back sharing {chosenCard.paletteLabel}, pattern{" "}
                  <code>{chosenCard.layoutSpec.patternId}</code>, wordmark{" "}
                  <code>{chosenCard.layoutSpec.wordmarkStyle}</code>, and mirrored=
                  {String(chosenCard.layoutSpec.mirrored)}.
                </p>
              </div>
            </div>

            <div className="bg-panel rounded-[12px] p-4 flex items-center justify-center min-h-[340px]">
              {fullBoxLoading ? (
                <span className="text-xs text-ink/60">Building full box...</span>
              ) : fullBoxUrl ? (
                <img
                  src={fullBoxUrl}
                  alt={`Full box view for Seed ${chosenCard.seed}`}
                  className="max-h-[460px] w-auto rounded bg-white shadow-sm"
                />
              ) : null}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
