"use client";

import {
  useEffect,
  useRef,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from "react";
import * as fabric from "fabric";
import {
  buildDieCutMaskSvg,
  extractDieCutPanels,
  getSvgUnitScale,
} from "../lib/dieCutMask";

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;

// Custom properties we want Fabric to keep when saving/restoring undo history
const CUSTOM_PROPS = [
  "id",
  "layerName",
  "isDieCut",
  "isArtworkBg",
  "isBoxBg",
  "isAiLayer",
  "fontLabel",
  "locked",
  "selectable",
  "evented",
  "lockMovementX",
  "lockMovementY",
  "lockRotation",
  "lockScalingX",
  "lockScalingY",
  "hasControls",
  "hasBorders",
];

function applyFillRecursive(obj, color) {
  if (!obj) return;
  if (typeof obj.getObjects === "function") {
    obj.getObjects().forEach((child) => applyFillRecursive(child, color));
  } else {
    obj.set({ fill: color, stroke: null });
  }
}

function readFillRecursive(obj) {
  if (!obj) return "#FFFFFF";
  if (typeof obj.getObjects === "function") {
    const first = obj.getObjects()[0];
    return typeof first?.fill === "string" ? first.fill : "#FFFFFF";
  }
  return typeof obj.fill === "string" ? obj.fill : "#FFFFFF";
}

function isDarkHex(hex) {
  if (typeof hex !== "string") return false;
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

function makeId() {
  return `layer_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// Resolve next/font CSS variable names so Fabric IText renders Poppins and Inter
function resolveFontFamily(label) {
  if (typeof window === "undefined") return label;
  const styles = getComputedStyle(document.documentElement);
  if (label === "Poppins") {
    const val = styles.getPropertyValue("--font-poppins").trim();
    return val || "Poppins, sans-serif";
  }
  if (label === "Inter") {
    const val = styles.getPropertyValue("--font-inter").trim();
    return val || "Inter, sans-serif";
  }
  return label;
}

// Client-only Fabric.js canvas component (must be loaded with ssr: false)
const EditorCanvas = forwardRef(function EditorCanvas(
  {
    selectedShape,
    zoom,
    onShapeLoaded,
    onError,
    onLayersChange,
    onSelectionChange,
    onHistoryChange,
    onBoxBgChange,
  },
  ref
) {
  const wrapperRef = useRef(null);
  const canvasElRef = useRef(null);
  const fabricRef = useRef(null);
  const boxBgColorRef = useRef("#FFFFFF");
  const maskTemplateRef = useRef(null);
  const dieCutMetaRef = useRef(null);
  const lastDesignPackRef = useRef(null);

  const createDieCutClipPath = useCallback(async () => {
    const tpl = maskTemplateRef.current;
    if (!tpl) return null;
    const clip = await tpl.clone();
    clip.set({
      absolutePositioned: true,
      selectable: false,
      evented: false,
    });
    return clip;
  }, []);

  // Place all AI-generated layers (background, hero product, logo, panel-oriented text) inside the die-cut
  const renderFullAIDesign = useCallback(
    async (canvas, designPack) => {
      if (!canvas || !designPack) return;
      const { backgroundUrl, heroUrl, logoUrl, plan } = designPack;
      const colors = plan?.colors || {};

      // 1. Replace any previous AI-generated layers
      const prevAi = canvas
        .getObjects()
        .filter((obj) => obj.isArtworkBg === true || obj.isAiLayer === true);
      prevAi.forEach((obj) => canvas.remove(obj));

      // 2. Update exact-shape Box background color
      if (colors.bg) {
        boxBgColorRef.current = colors.bg;
        const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
        if (boxBg) applyFillRecursive(boxBg, colors.bg);
        onBoxBgChange?.(colors.bg);
      }

      const dieCut = canvas.getObjects().find((obj) => obj.isDieCut === true);
      const boxW = dieCut ? dieCut.getScaledWidth() : CANVAS_WIDTH;
      const boxH = dieCut ? dieCut.getScaledHeight() : CANVAS_HEIGHT;
      const boxCX = dieCut ? dieCut.left : CANVAS_WIDTH / 2;
      const boxCY = dieCut ? dieCut.top : CANVAS_HEIGHT / 2;

      // 3. Full-bleed AI Background clipped strictly inside the die-cut outline
      if (backgroundUrl) {
        const bgImg = await fabric.FabricImage.fromURL(backgroundUrl);
        const bgScale = Math.max(
          boxW / (bgImg.width || boxW),
          boxH / (bgImg.height || boxH)
        );
        bgImg.scale(bgScale);
        bgImg.set({
          id: makeId(),
          layerName: "AI Background",
          isArtworkBg: true,
          left: boxCX,
          top: boxCY,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          locked: true,
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
          dirty: true,
        });
        canvas.add(bgImg);
      }

      // Helper to map raw SVG panel bounds (accounting for viewBox origin & pt/mm unit scaling) to canvas coordinates
      const meta = dieCutMetaRef.current;
      const u = meta?.unitScale || 1;
      const vx = meta?.panels?.viewBox?.minX || 0;
      const vy = meta?.panels?.viewBox?.minY || 0;
      const mapPanel = (panel) => {
        if (!panel || !meta) return null;
        return {
          cx:
            CANVAS_WIDTH / 2 +
            ((panel.x + panel.width / 2 - vx) * u - meta.svgCenterX) * meta.scale,
          cy:
            CANVAS_HEIGHT / 2 +
            ((panel.y + panel.height / 2 - vy) * u - meta.svgCenterY) * meta.scale,
          w: panel.width * u * meta.scale,
          h: panel.height * u * meta.scale,
        };
      };

      const front = mapPanel(meta?.panels?.front) || {
        cx: boxCX,
        cy: boxCY,
        w: boxW * 0.45,
        h: boxH * 0.6,
      };
      const back = mapPanel(meta?.panels?.back);
      const leftSide = mapPanel(meta?.panels?.leftSide);
      const rightSide = mapPanel(meta?.panels?.rightSide);
      const topFlap = mapPanel(meta?.panels?.topFlap);

      // Soft translucent card behind text/logo groups so text stays super readable over busy patterns.
      // Guarantee card color contrasts sharply with textColor!
      const titleIsDark = isDarkHex(colors.titleColor || "#1B1B1B");
      const safeCardFill = titleIsDark
        ? "#FAF9F5"
        : isDarkHex(colors.bg)
        ? colors.bg
        : "#0B4635";
      const safeTitleFill = titleIsDark
        ? colors.titleColor || "#1B1B1B"
        : colors.titleColor || "#FAF9F5";
      const safeBrandFill = titleIsDark
        ? isDarkHex(colors.accentBg)
          ? colors.accentBg
          : "#0B4635"
        : !isDarkHex(colors.accentBg)
        ? colors.accentBg
        : "#F2D07B";
      const safeSubtitleFill = titleIsDark
        ? isDarkHex(colors.subtitleColor)
          ? colors.subtitleColor
          : "#1B1B1B"
        : !isDarkHex(colors.subtitleColor)
        ? colors.subtitleColor
        : "#FAF9F5";

      const addBackingCard = async ({ layerName, x, y, w, h, angle = 0, opacity = 0.88 }) => {
        const card = new fabric.Rect({
          id: makeId(),
          layerName,
          isAiLayer: true,
          left: x,
          top: y,
          originX: "center",
          originY: "center",
          width: w,
          height: h,
          rx: 10,
          ry: 10,
          fill: safeCardFill,
          opacity,
          angle,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(card);
      };

      const addPanelText = async (
        text,
        { layerName, x, y, maxW, fontSize, fontLabel, fill, fontWeight = "normal", angle = 0 }
      ) => {
        if (!text) return;
        const tObj = new fabric.IText(text, {
          id: makeId(),
          layerName,
          isAiLayer: true,
          left: x,
          top: y,
          originX: "center",
          originY: "center",
          fontFamily: resolveFontFamily(fontLabel),
          fontLabel,
          fontSize,
          fill,
          fontWeight,
          textAlign: "center",
          angle,
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        if (maxW && tObj.width > maxW) {
          const fitScale = maxW / tObj.width;
          tObj.set("fontSize", Math.max(8, Math.floor(fontSize * fitScale)));
        }
        canvas.add(tObj);
      };

      // 4. Front Panel: Soft backdrop, Brand Logo, Brand Name, Product Title, Hero Illustration, Tagline
      await addBackingCard({
        layerName: "Front Backdrop",
        x: front.cx,
        y: front.cy,
        w: front.w * 0.9,
        h: front.h * 0.9,
        opacity: 0.78,
      });

      if (logoUrl) {
        const logoImg = await fabric.FabricImage.fromURL(logoUrl);
        const maxLogoW = Math.min(front.w * 0.34, front.h * 0.2);
        const lScale = Math.min(
          maxLogoW / (logoImg.width || maxLogoW),
          maxLogoW / (logoImg.height || maxLogoW)
        );
        logoImg.scale(lScale);
        logoImg.set({
          id: makeId(),
          layerName: "AI Brand Logo",
          isAiLayer: true,
          left: front.cx,
          top: front.cy - front.h * 0.34,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(logoImg);
      }

      await addPanelText(plan?.brandName, {
        layerName: `Brand: ${plan?.brandName}`,
        x: front.cx,
        y: front.cy - front.h * (logoUrl ? 0.19 : 0.32),
        maxW: front.w * 0.84,
        fontSize: Math.max(12, Math.round(front.w * 0.115)),
        fontLabel: "Poppins",
        fill: safeBrandFill,
        fontWeight: "bold",
      });

      await addPanelText(plan?.productName, {
        layerName: `Title: ${plan?.productName}`,
        x: front.cx,
        y: front.cy - front.h * (logoUrl ? 0.08 : 0.18),
        maxW: front.w * 0.84,
        fontSize: Math.max(14, Math.round(front.w * 0.135)),
        fontLabel: "Poppins",
        fill: safeTitleFill,
        fontWeight: "bold",
      });

      if (heroUrl) {
        const heroImg = await fabric.FabricImage.fromURL(heroUrl);
        const maxHeroW = front.w * 0.76;
        const maxHeroH = front.h * 0.42;
        const hScale = Math.min(
          maxHeroW / (heroImg.width || maxHeroW),
          maxHeroH / (heroImg.height || maxHeroH)
        );
        heroImg.scale(hScale);
        heroImg.set({
          id: makeId(),
          layerName: `AI Product: ${plan?.productName || "Hero"}`,
          isAiLayer: true,
          left: front.cx,
          top: front.cy + front.h * 0.16,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          locked: false,
        });
        canvas.add(heroImg);
      }

      await addPanelText(plan?.tagline, {
        layerName: "Front: Tagline",
        x: front.cx,
        y: front.cy + front.h * 0.4,
        maxW: front.w * 0.84,
        fontSize: Math.max(9, Math.round(front.w * 0.072)),
        fontLabel: "Inter",
        fill: safeSubtitleFill,
      });

      // 5. Left & Right Side Panels: rotated -90 and +90 so they read upright when box is folded
      if (leftSide && leftSide.w >= 24) {
        await addBackingCard({
          layerName: "Left Side Backdrop",
          x: leftSide.cx,
          y: leftSide.cy,
          w: leftSide.w * 0.74,
          h: leftSide.h * 0.82,
          opacity: 0.78,
        });
        await addPanelText(plan?.sideText || plan?.brandName, {
          layerName: "Left Side Text",
          x: leftSide.cx,
          y: leftSide.cy,
          maxW: leftSide.h * 0.72,
          fontSize: Math.max(9, Math.round(leftSide.w * 0.22)),
          fontLabel: "Poppins",
          fill: safeTitleFill,
          fontWeight: "bold",
          angle: -90,
        });
      }

      if (rightSide && rightSide.w >= 24) {
        await addBackingCard({
          layerName: "Right Side Backdrop",
          x: rightSide.cx,
          y: rightSide.cy,
          w: rightSide.w * 0.74,
          h: rightSide.h * 0.82,
          opacity: 0.78,
        });
        await addPanelText(plan?.sideText || plan?.brandName, {
          layerName: "Right Side Text",
          x: rightSide.cx,
          y: rightSide.cy,
          maxW: rightSide.h * 0.72,
          fontSize: Math.max(9, Math.round(rightSide.w * 0.22)),
          fontLabel: "Poppins",
          fill: safeTitleFill,
          fontWeight: "bold",
          angle: 90,
        });
      }

      // 6. Back Panel: readable story card + headline + body + badge
      if (back && back.w >= 65) {
        await addBackingCard({
          layerName: "Back Backdrop",
          x: back.cx,
          y: back.cy,
          w: back.w * 0.88,
          h: back.h * 0.72,
          opacity: 0.84,
        });

        await addPanelText(plan?.backHeadline, {
          layerName: "Back: Headline",
          x: back.cx,
          y: back.cy - back.h * 0.18,
          maxW: back.w * 0.8,
          fontSize: Math.max(11, Math.round(back.w * 0.105)),
          fontLabel: "Poppins",
          fill: safeTitleFill,
          fontWeight: "bold",
        });

        await addPanelText(plan?.backBody, {
          layerName: "Back: Story",
          x: back.cx,
          y: back.cy + back.h * 0.04,
          maxW: back.w * 0.8,
          fontSize: Math.max(9, Math.round(back.w * 0.068)),
          fontLabel: "Inter",
          fill: safeSubtitleFill,
        });

        await addPanelText(plan?.badgeText, {
          layerName: "Back: Badge",
          x: back.cx,
          y: back.cy + back.h * 0.25,
          maxW: back.w * 0.78,
          fontSize: Math.max(9, Math.round(back.w * 0.072)),
          fontLabel: "Poppins",
          fill: safeBrandFill,
          fontWeight: "bold",
        });
      }

      // 7. Top Tuck Flap: centered with padding, rotated 180 deg for lid folding
      if (topFlap && topFlap.h >= 24) {
        await addBackingCard({
          layerName: "Top Flap Backdrop",
          x: topFlap.cx,
          y: topFlap.cy + topFlap.h * 0.08,
          w: topFlap.w * 0.74,
          h: topFlap.h * 0.52,
          opacity: 0.84,
        });
        await addPanelText(plan?.flapText || plan?.brandName, {
          layerName: "Top Flap Text",
          x: topFlap.cx,
          y: topFlap.cy + topFlap.h * 0.08,
          maxW: topFlap.w * 0.66,
          fontSize: Math.max(8, Math.round(topFlap.h * 0.21)),
          fontLabel: "Poppins",
          fill: safeTitleFill,
          fontWeight: "bold",
          angle: 180,
        });
      }
    },
    [createDieCutClipPath, onBoxBgChange]
  );

  // Undo / Redo history stacks
  const historyRef = useRef([]);
  const historyIndexRef = useRef(-1);
  const isRestoringRef = useRef(false);

  // Keep stacking order: box background at bottom, AI artwork above it, die-cut lines on top
  const keepDieCutOnTop = useCallback((canvas) => {
    if (!canvas) return;
    const objects = canvas.getObjects();
    const artworks = objects.filter((obj) => obj.isArtworkBg === true);
    const boxBgs = objects.filter((obj) => obj.isBoxBg === true);
    const dieCuts = objects.filter((obj) => obj.isDieCut === true);

    artworks.forEach((obj) => canvas.sendObjectToBack(obj));
    boxBgs.forEach((obj) => canvas.sendObjectToBack(obj));
    dieCuts.forEach((obj) => canvas.bringObjectToFront(obj));
  }, []);

  // Build a clean array of layers for the Right Panel (top layer first)
  const syncLayers = useCallback(
    (canvas) => {
      if (!canvas) return;
      const objects = canvas.getObjects().filter((obj) => !obj.isBoxBg);
      const list = [...objects].reverse().map((obj) => ({
        id: obj.id,
        layerName: obj.layerName || (obj.type === "i-text" ? "Text" : "Layer"),
        type: obj.type,
        isDieCut: Boolean(obj.isDieCut),
        locked: Boolean(obj.locked || obj.isDieCut),
        visible: obj.visible !== false,
      }));
      onLayersChange?.(list);
    },
    [onLayersChange]
  );

  // Send currently selected object properties to the Right Panel
  const syncSelection = useCallback(
    (canvas) => {
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.isBoxBg) {
        onSelectionChange?.(null);
        return;
      }

      onSelectionChange?.({
        id: active.id,
        type: active.type,
        layerName: active.layerName || "Item",
        fontFamily: active.fontLabel || active.fontFamily || "Inter",
        fontSize: active.fontSize || 28,
        fill: typeof active.fill === "string" ? active.fill : "#1B1B1B",
        fontWeight: active.fontWeight || "normal",
        opacity: active.opacity ?? 1,
        locked: Boolean(active.locked),
      });
    },
    [onSelectionChange]
  );

  // Save a snapshot for Undo / Redo
  const saveHistory = useCallback(
    (canvas) => {
      if (!canvas || isRestoringRef.current) return;

      const snapshot = canvas.toObject(CUSTOM_PROPS);
      const nextHistory = historyRef.current.slice(
        0,
        historyIndexRef.current + 1
      );
      nextHistory.push(snapshot);

      // Keep up to 30 undo steps so memory stays light
      if (nextHistory.length > 30) {
        nextHistory.shift();
      }

      historyRef.current = nextHistory;
      historyIndexRef.current = nextHistory.length - 1;

      onHistoryChange?.({
        canUndo: historyIndexRef.current > 0,
        canRedo: historyIndexRef.current < historyRef.current.length - 1,
      });
    },
    [onHistoryChange]
  );

  // 1. Initialize Fabric.js canvas once when component mounts
  useEffect(() => {
    if (!canvasElRef.current) return;

    const canvas = new fabric.Canvas(canvasElRef.current, {
      width: CANVAS_WIDTH,
      height: CANVAS_HEIGHT,
      preserveObjectStacking: true,
      selection: true,
      backgroundColor: null,
    });

    fabricRef.current = canvas;

    // Keep the 800x600 canvas responsive on smaller screens without breaking mouse clicks
    const updateDisplaySize = () => {
      if (!wrapperRef.current || !fabricRef.current) return;
      const availableWidth = wrapperRef.current.clientWidth;
      if (!availableWidth) return;

      const displayWidth = Math.min(CANVAS_WIDTH, availableWidth);
      const displayHeight = Math.round(
        (displayWidth / CANVAS_WIDTH) * CANVAS_HEIGHT
      );

      fabricRef.current.setDimensions(
        { width: displayWidth, height: displayHeight },
        { cssOnly: true }
      );
    };

    updateDisplaySize();
    const observer = new ResizeObserver(updateDisplaySize);
    if (wrapperRef.current) {
      observer.observe(wrapperRef.current);
    }

    // Canvas events for selection, layers, and undo history
    const handleSelection = () => syncSelection(canvas);
    const handleModified = () => {
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    };
    const handleTextChanged = (e) => {
      if (e.target && e.target.type === "i-text") {
        const preview = (e.target.text || "").trim().slice(0, 18);
        e.target.layerName = preview ? `Text: ${preview}` : "Text";
        syncLayers(canvas);
      }
    };

    canvas.on("selection:created", handleSelection);
    canvas.on("selection:updated", handleSelection);
    canvas.on("selection:cleared", handleSelection);
    canvas.on("object:modified", handleModified);
    canvas.on("text:changed", handleTextChanged);
    canvas.on("text:editing:exited", handleModified);

    // Delete key shortcut (only when user is not typing in an input or editing text)
    const handleKeyDown = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;

      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked || active.isEditing) {
        return;
      }

      e.preventDefault();
      canvas.remove(active);
      canvas.discardActiveObject();
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      observer.disconnect();
      canvas.dispose();
      fabricRef.current = null;
    };
  }, [saveHistory, syncLayers, syncSelection]);

  // 2. Load the selected SVG box shape (from URL or raw SVG text) into the center of the canvas
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas || (!selectedShape?.svgUrl && !selectedShape?.svgText)) return;

    let cancelled = false;

    async function loadShape() {
      try {
        let rawSvgText = selectedShape.svgText;
        if (!rawSvgText && selectedShape.svgUrl) {
          const resp = await fetch(selectedShape.svgUrl);
          rawSvgText = await resp.text();
        }
        if (!rawSvgText) {
          onError?.("Could not read this box shape. Please try another one.");
          return;
        }

        const result = await fabric.loadSVGFromString(rawSvgText);
        if (cancelled || !fabricRef.current) return;

        const objects = (result.objects || []).filter(Boolean);
        if (objects.length === 0) {
          onError?.("Could not read this box shape. Please try another one.");
          return;
        }

        // Compute raw SVG bounding box before grouping so we can map panels & clip masks accurately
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
        const svgCenterX = (minX + maxX) / 2;
        const svgCenterY = (minY + maxY) / 2;

        // Normalize real Dielines API SVG strokes so cut/fold lines are crisp and match the legend
        objects.forEach((obj) => {
          const s = typeof obj.stroke === "string" ? obj.stroke.toUpperCase() : "";
          if (s === "#00FF00") {
            obj.set({
              stroke: "#0B4635",
              strokeDashArray: [6, 4],
            });
          } else if (s === "#FF0000" || s === "#000000") {
            obj.set({
              stroke: "#1B1B1B",
            });
          }
          obj.set({
            strokeUniform: true,
            strokeWidth: Math.max(obj.strokeWidth || 1.5, 1.5),
          });
        });

        // Remove any previous die-cut shape & box background before adding the new one
        const oldDieCuts = canvas
          .getObjects()
          .filter((obj) => obj.isDieCut === true || obj.isBoxBg === true);
        oldDieCuts.forEach((obj) => canvas.remove(obj));

        const group = fabric.util.groupSVGElements(objects, result.options);

        // Scale the shape to fit nicely inside 800x600 with padding
        const padding = 50;
        const maxW = CANVAS_WIDTH - padding * 2;
        const maxH = CANVAS_HEIGHT - padding * 2;
        const scale = Math.min(
          maxW / (group.width || 1),
          maxH / (group.height || 1)
        );

        group.scale(scale);
        group.set({
          id: makeId(),
          left: CANVAS_WIDTH / 2,
          top: CANVAS_HEIGHT / 2,
          originX: "center",
          originY: "center",
          // Lock the die-cut shape by default so users cannot accidentally move it
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
          isDieCut: true,
          locked: true,
          layerName: `Die-cut: ${selectedShape.name}`,
        });

        canvas.add(group);

        const boxW = group.getScaledWidth();
        const boxH = group.getScaledHeight();

        // Build exact silhouette mask from the cut lines
        const panels = extractDieCutPanels(rawSvgText);
        const unitScale = getSvgUnitScale(panels.viewBox.rawWidthAttr);
        const maskSvg = buildDieCutMaskSvg(rawSvgText);
        let maskGroup = null;

        if (maskSvg) {
          try {
            const maskRes = await fabric.loadSVGFromString(maskSvg);
            const maskObjs = (maskRes.objects || []).filter(Boolean);
            if (maskObjs.length > 0) {
              let mMinX = Infinity;
              let mMinY = Infinity;
              let mMaxX = -Infinity;
              let mMaxY = -Infinity;
              maskObjs.forEach((o) => {
                const br = o.getBoundingRect();
                mMinX = Math.min(mMinX, br.left);
                mMinY = Math.min(mMinY, br.top);
                mMaxX = Math.max(mMaxX, br.left + br.width);
                mMaxY = Math.max(mMaxY, br.top + br.height);
              });
              const mCenterX = (mMinX + mMaxX) / 2;
              const mCenterY = (mMinY + mMaxY) / 2;

              maskGroup = fabric.util.groupSVGElements(maskObjs, maskRes.options);
              // Match exact scaled bounds of the die-cut group (handles single-path pt->px ungrouped SVGs!)
              const maskScaleX = boxW / (maskGroup.width || 1);
              const maskScaleY = boxH / (maskGroup.height || 1);
              maskGroup.set({
                scaleX: maskScaleX,
                scaleY: maskScaleY,
                left: CANVAS_WIDTH / 2 + (mCenterX - svgCenterX) * scale,
                top: CANVAS_HEIGHT / 2 + (mCenterY - svgCenterY) * scale,
                originX: "center",
                originY: "center",
              });
            }
          } catch {
            maskGroup = null;
          }
        }

        if (!maskGroup) {
          maskGroup = new fabric.Rect({
            left: group.left,
            top: group.top,
            originX: "center",
            originY: "center",
            width: boxW,
            height: boxH,
          });
        }

        maskTemplateRef.current = maskGroup;
        dieCutMetaRef.current = {
          scale,
          unitScale,
          svgCenterX,
          svgCenterY,
          boxW,
          boxH,
          centerX: group.left,
          centerY: group.top,
          panels,
        };

        // Create exact-shape box background filled with the chosen box color
        const boxBg = await maskGroup.clone();
        applyFillRecursive(boxBg, boxBgColorRef.current || "#FFFFFF");
        boxBg.set({
          id: makeId(),
          layerName: "Box background",
          isBoxBg: true,
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
          locked: true,
          dirty: true,
        });
        canvas.add(boxBg);

        // If user already generated an AI box design, re-layout it cleanly onto the new shape/size!
        if (lastDesignPackRef.current) {
          await renderFullAIDesign(canvas, lastDesignPackRef.current);
        } else {
          // Re-fit and re-clip any manually placed artwork or layers to match the new silhouette
          const existingArt = canvas
            .getObjects()
            .find((obj) => obj.isArtworkBg === true);
          if (existingArt) {
            const artScale = Math.max(
              boxW / (existingArt.width || boxW),
              boxH / (existingArt.height || boxH)
            );
            existingArt.set({
              left: group.left,
              top: group.top,
              scaleX: artScale,
              scaleY: artScale,
              clipPath: await createDieCutClipPath(),
              dirty: true,
            });
          }

          const allClipped = canvas
            .getObjects()
            .filter((obj) => !obj.isDieCut && !obj.isBoxBg);
          for (const layerObj of allClipped) {
            layerObj.set({
              clipPath: await createDieCutClipPath(),
              dirty: true,
            });
          }
        }

        keepDieCutOnTop(canvas);
        canvas.renderAll();

        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);

        onError?.(null);
        onShapeLoaded?.(selectedShape);
      } catch (err) {
        if (!cancelled) {
          onError?.("Could not load the box shape. Please try again.");
        }
      }
    }

    loadShape();

    return () => {
      cancelled = true;
    };
  }, [
    selectedShape,
    onShapeLoaded,
    onError,
    keepDieCutOnTop,
    syncLayers,
    syncSelection,
    saveHistory,
    createDieCutClipPath,
    renderFullAIDesign,
  ]);

  // 3. Apply zoom level (+, -, Fit)
  useEffect(() => {
    const canvas = fabricRef.current;
    if (!canvas) return;

    if (zoom === 1) {
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    } else {
      const center = new fabric.Point(CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
      canvas.zoomToPoint(center, zoom);
    }
    canvas.renderAll();
  }, [zoom]);

  // 4. Expose simple editor actions to the parent workspace
  useImperativeHandle(ref, () => ({
    async addText() {
      const canvas = fabricRef.current;
      if (!canvas) return;

      const textObj = new fabric.IText("Your text", {
        id: makeId(),
        layerName: "Text: Your text",
        left: CANVAS_WIDTH / 2,
        top: CANVAS_HEIGHT / 2,
        originX: "center",
        originY: "center",
        fontFamily: resolveFontFamily("Inter"),
        fontLabel: "Inter",
        fontSize: 32,
        fill: "#1B1B1B",
        fontWeight: "normal",
        clipPath: await createDieCutClipPath(),
        locked: false,
      });

      canvas.add(textObj);
      keepDieCutOnTop(canvas);
      canvas.setActiveObject(textObj);
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    async addLogo(dataUrl, fileName) {
      const canvas = fabricRef.current;
      if (!canvas) return;

      try {
        const img = await fabric.FabricImage.fromURL(dataUrl);
        // Scale down large logos so they fit comfortably on the box
        const maxLogoSize = 180;
        const scale = Math.min(
          maxLogoSize / (img.width || maxLogoSize),
          maxLogoSize / (img.height || maxLogoSize),
          1
        );

        img.scale(scale);
        img.set({
          id: makeId(),
          layerName: `Logo: ${fileName.slice(0, 18)}`,
          left: CANVAS_WIDTH / 2,
          top: CANVAS_HEIGHT / 2,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          locked: false,
        });

        canvas.add(img);
        keepDieCutOnTop(canvas);
        canvas.setActiveObject(img);
        canvas.renderAll();
        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch {
        onError?.("Could not add that logo image. Please try another file.");
      }
    },

    updateSelectedProp(prop, value) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked) return;

      if (prop === "fontFamily") {
        active.set({
          fontLabel: value,
          fontFamily: resolveFontFamily(value),
        });
      } else {
        active.set(prop, value);
      }
      canvas.renderAll();
      syncSelection(canvas);
      syncLayers(canvas);
      saveHistory(canvas);
    },

    deleteSelected() {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const active = canvas.getActiveObject();
      if (!active || active.isDieCut || active.locked) return;

      canvas.remove(active);
      canvas.discardActiveObject();
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    deleteLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut) return;

      canvas.remove(target);
      if (canvas.getActiveObject() === target) {
        canvas.discardActiveObject();
      }
      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    selectLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut || target.locked) return;

      canvas.setActiveObject(target);
      canvas.renderAll();
      syncSelection(canvas);
    },

    toggleLockLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut) return;

      const nextLocked = !target.locked;
      target.set({
        locked: nextLocked,
        selectable: !nextLocked,
        evented: !nextLocked,
        lockMovementX: nextLocked,
        lockMovementY: nextLocked,
        lockRotation: nextLocked,
        lockScalingX: nextLocked,
        lockScalingY: nextLocked,
        hasControls: !nextLocked,
        hasBorders: !nextLocked,
      });

      if (nextLocked && canvas.getActiveObject() === target) {
        canvas.discardActiveObject();
      }

      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    toggleVisibleLayer(id) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target) return;

      const nextVisible = target.visible === false;
      target.set("visible", nextVisible);
      if (!nextVisible && canvas.getActiveObject() === target) {
        canvas.discardActiveObject();
      }

      canvas.renderAll();
      syncLayers(canvas);
      syncSelection(canvas);
      saveHistory(canvas);
    },

    moveLayer(id, direction) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      const target = canvas.getObjects().find((obj) => obj.id === id);
      if (!target || target.isDieCut) return;

      if (direction === "up") {
        canvas.bringObjectForward(target);
      } else {
        canvas.sendObjectBackwards(target);
      }

      keepDieCutOnTop(canvas);
      canvas.renderAll();
      syncLayers(canvas);
      saveHistory(canvas);
    },

    setBackgroundColor(color) {
      const canvas = fabricRef.current;
      if (!canvas) return;
      boxBgColorRef.current = color;
      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      if (boxBg) {
        applyFillRecursive(boxBg, color);
      }
      canvas.renderAll();
      saveHistory(canvas);
    },

    async setArtworkBackground(imageUrl) {
      const canvas = fabricRef.current;
      if (!canvas || !imageUrl) return;

      try {
        const img = await fabric.FabricImage.fromURL(imageUrl);

        // Remove any previous AI artwork background so it replaces cleanly
        const oldBg = canvas
          .getObjects()
          .filter((obj) => obj.isArtworkBg === true);
        oldBg.forEach((obj) => canvas.remove(obj));

        // Fit and clip to the exact die-cut silhouette
        const dieCut = canvas.getObjects().find((obj) => obj.isDieCut === true);
        const targetW = dieCut ? dieCut.getScaledWidth() : CANVAS_WIDTH;
        const targetH = dieCut ? dieCut.getScaledHeight() : CANVAS_HEIGHT;
        const centerX = dieCut ? dieCut.left : CANVAS_WIDTH / 2;
        const centerY = dieCut ? dieCut.top : CANVAS_HEIGHT / 2;

        const scale = Math.max(
          targetW / (img.width || targetW),
          targetH / (img.height || targetH)
        );

        img.scale(scale);
        img.set({
          id: makeId(),
          layerName: "AI Artwork",
          isArtworkBg: true,
          left: centerX,
          top: centerY,
          originX: "center",
          originY: "center",
          clipPath: await createDieCutClipPath(),
          // Locked by default so users do not drag the background by mistake
          locked: true,
          selectable: false,
          evented: false,
          lockMovementX: true,
          lockMovementY: true,
          lockRotation: true,
          lockScalingX: true,
          lockScalingY: true,
          hasControls: false,
          hasBorders: false,
        });

        canvas.add(img);
        keepDieCutOnTop(canvas);
        canvas.renderAll();

        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch {
        onError?.("Could not place that artwork on the canvas.");
      }
    },

    async applyFullAIDesign(designPack) {
      const canvas = fabricRef.current;
      if (!canvas || !designPack) return;

      try {
        lastDesignPackRef.current = designPack;
        await renderFullAIDesign(canvas, designPack);

        keepDieCutOnTop(canvas);
        canvas.renderAll();

        syncLayers(canvas);
        syncSelection(canvas);
        saveHistory(canvas);
      } catch (err) {
        console.error("[EditorCanvas] Failed to apply AI design:", err);
        onError?.("Could not place the generated design on the canvas.");
      }
    },

    async undo() {
      const canvas = fabricRef.current;
      if (!canvas || historyIndexRef.current <= 0) return;

      isRestoringRef.current = true;
      historyIndexRef.current -= 1;
      await canvas.loadFromJSON(historyRef.current[historyIndexRef.current]);
      keepDieCutOnTop(canvas);
      canvas.renderAll();
      isRestoringRef.current = false;

      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      const restoredColor = readFillRecursive(boxBg);
      boxBgColorRef.current = restoredColor;
      onBoxBgChange?.(restoredColor);

      syncLayers(canvas);
      syncSelection(canvas);
      onHistoryChange?.({
        canUndo: historyIndexRef.current > 0,
        canRedo: historyIndexRef.current < historyRef.current.length - 1,
      });
    },

    async redo() {
      const canvas = fabricRef.current;
      if (
        !canvas ||
        historyIndexRef.current >= historyRef.current.length - 1
      ) {
        return;
      }

      isRestoringRef.current = true;
      historyIndexRef.current += 1;
      await canvas.loadFromJSON(historyRef.current[historyIndexRef.current]);
      keepDieCutOnTop(canvas);
      canvas.renderAll();
      isRestoringRef.current = false;

      const boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
      const restoredColor = readFillRecursive(boxBg);
      boxBgColorRef.current = restoredColor;
      onBoxBgChange?.(restoredColor);

      syncLayers(canvas);
      syncSelection(canvas);
      onHistoryChange?.({
        canUndo: historyIndexRef.current > 0,
        canRedo: historyIndexRef.current < historyRef.current.length - 1,
      });
    },

    exportDataURL(includeDieCut = true, multiplier = 2) {
      const canvas = fabricRef.current;
      if (!canvas) return null;

      // Save current zoom/pan and selection so export is clean and full-size
      const savedVpt = [...canvas.viewportTransform];
      const prevBg = canvas.backgroundColor;
      canvas.discardActiveObject();
      canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
      canvas.backgroundColor = "#FFFFFF";

      const dieCuts = canvas.getObjects().filter((obj) => obj.isDieCut === true);
      const prevVis = dieCuts.map((obj) => obj.visible);

      if (!includeDieCut) {
        dieCuts.forEach((obj) => obj.set("visible", false));
      }

      canvas.renderAll();
      const dataUrl = canvas.toDataURL({
        format: "png",
        multiplier,
      });

      // Restore die-cut visibility, background, and user zoom
      dieCuts.forEach((obj, idx) => obj.set("visible", prevVis[idx]));
      canvas.backgroundColor = prevBg;
      canvas.setViewportTransform(savedVpt);
      canvas.renderAll();

      return dataUrl;
    },
  }));

  return (
    <div ref={wrapperRef} className="w-full flex items-center justify-center">
      {/* Light grid background behind the Fabric canvas */}
      <div
        className="rounded-[12px] border border-primary/15 shadow-sm overflow-hidden bg-white"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(11, 70, 53, 0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(11, 70, 53, 0.06) 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        <canvas ref={canvasElRef} />
      </div>
    </div>
  );
});

export default EditorCanvas;
