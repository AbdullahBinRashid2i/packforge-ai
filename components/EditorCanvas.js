"use client";

import {
  useEffect,
  useRef,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from "react";
import * as fabric from "fabric";

const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;

// Custom properties we want Fabric to keep when saving/restoring undo history
const CUSTOM_PROPS = [
  "id",
  "layerName",
  "isDieCut",
  "isArtworkBg",
  "isBoxBg",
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
        const result = selectedShape.svgText
          ? await fabric.loadSVGFromString(selectedShape.svgText)
          : await fabric.loadSVGFromURL(selectedShape.svgUrl);
        if (cancelled || !fabricRef.current) return;

        const objects = (result.objects || []).filter(Boolean);
        if (objects.length === 0) {
          onError?.("Could not read this box shape. Please try another one.");
          return;
        }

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

        // Remove any previous die-cut shape before adding the new one
        const oldDieCuts = canvas
          .getObjects()
          .filter((obj) => obj.isDieCut === true);
        oldDieCuts.forEach((obj) => canvas.remove(obj));

        const group = fabric.util.groupSVGElements(objects, result.options);

        // Scale the shape to fit nicely inside 800x600 with padding
        const padding = 60;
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

        // Create or update the box background rect sized to the die-cut area
        const boxW = group.getScaledWidth();
        const boxH = group.getScaledHeight();
        let boxBg = canvas.getObjects().find((obj) => obj.isBoxBg === true);
        if (!boxBg) {
          boxBg = new fabric.Rect({
            id: makeId(),
            layerName: "Box background",
            isBoxBg: true,
            left: group.left,
            top: group.top,
            originX: "center",
            originY: "center",
            width: boxW,
            height: boxH,
            fill: boxBgColorRef.current || "#FFFFFF",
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
          });
          canvas.add(boxBg);
        } else {
          boxBg.set({
            left: group.left,
            top: group.top,
            width: boxW,
            height: boxH,
            scaleX: 1,
            scaleY: 1,
          });
        }

        // Re-fit and re-clip any existing AI artwork to match the new die-cut bounds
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
            clipPath: new fabric.Rect({
              left: group.left,
              top: group.top,
              originX: "center",
              originY: "center",
              width: boxW,
              height: boxH,
              absolutePositioned: true,
            }),
          });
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
    addText() {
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
        boxBg.set("fill", color);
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

        // Fit and clip to the die-cut box area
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
          clipPath: new fabric.Rect({
            left: centerX,
            top: centerY,
            originX: "center",
            originY: "center",
            width: targetW,
            height: targetH,
            absolutePositioned: true,
          }),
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
      const restoredColor = boxBg?.fill || "#FFFFFF";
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
      const restoredColor = boxBg?.fill || "#FFFFFF";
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
