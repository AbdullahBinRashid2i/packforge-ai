"use client";

// Poster studio: turns the user's finished box (the real 3D die-cut with their
// design on it) into an AI-made advertising poster.
// 1. Layout: the user sets style, size, angle, zoom and place of the box
//    (the stage shows the box on a plain backdrop, the "layout").
// 2. Generate: the layout and the flat front artwork go to the AI
//    (/api/poster), which paints the whole poster as ONE image: the scene,
//    the light, the words, and the box re-rendered into the scene.
// 3. The result is the poster. Download as PNG (or PDF for A sizes).
// In sample mode (no AI keys) a stand-in poster drawn in the browser is
// shown instead, clearly marked, so the flow can still be tested.
// - Style (Premium, Festive, Modern, Minimal, Kids) decides the whole look.
// - Size: square, circle, portrait, story, landscape, A5 / A4 / A3.
// - Angle: drag the little 3D box, or pick a ready angle.
// - Size of the product: zoom slider, with the % and real print size shown.
// - Drag the product on the poster to move it; the light on it follows.
// - Optional prompt ("dark gold Eid poster, 30% off"). "Generate poster"
//   works without one.
// Everything is drawn in the browser (lib/poster/), so it works in sample
// mode with no AI keys.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ModalShell from "./ui/ModalShell";
import VoiceButton from "./ui/VoiceButton";
import { getSupabaseAuthHeaders } from "../lib/supabase/browser";
import { getModelForShape, getSvgTextForShape } from "../lib/dielines/boxModel";
import { getBoxType } from "../lib/dielines/boxTypes";
import { guessContents } from "../lib/poster/contents";
import { POSTER_SIZES, resolvePosterSize, posterShape } from "../lib/poster/posterSizes";
import { POSTER_STYLES, planPoster, mix } from "../lib/poster/posterStyles";
import { computePlacement, lightForProduct, drawPoster, drawGuide, loadPosterFonts, describeLight } from "../lib/poster/renderPoster";
import { makeSeed } from "../lib/random";
import { captionFromPoster } from "../lib/poster/caption";
import { readImageAsDataUrl } from "../lib/uploads";

const ANGLES = [
  { id: "front", label: "Front", yaw: 0, pitch: 4 },
  { id: "left", label: "¾ left", yaw: -32, pitch: 14 },
  { id: "right", label: "¾ right", yaw: 32, pitch: 14 },
  { id: "high", label: "From above", yaw: -24, pitch: 38 },
  { id: "hero", label: "Low hero", yaw: 24, pitch: -6 },
  { id: "side", label: "Side", yaw: 72, pitch: 10 },
];

const STYLE_SWATCH = {
  Premium: ["#1B140C", "#D9B26A"],
  Festive: ["#C21F4B", "#FFD36E"],
  Modern: ["#2D5BFF", "#FF5E7E"],
  Minimal: ["#F3EFE8", "#B9A88F"],
  Kids: ["#5BC0F8", "#FFD23F"],
};

const PREVIEW_MAX = 1000;
const AI_GUIDE_MAX = 1024; // long side of the layout picture sent to the AI

function angleWords({ yaw, pitch }) {
  const a = Math.abs(yaw);
  const side = a < 8 ? "straight from the front" : a > 70 ? `mostly from the ${yaw < 0 ? "left" : "right"} side` : `from the front-${yaw < 0 ? "left" : "right"} (three-quarter view, the ${yaw < 0 ? "left" : "right"} side visible)`;
  const height = pitch > 22 ? "from above" : pitch < 0 ? "from slightly below (heroic low angle)" : "at eye level";
  return `${side}, ${height}`;
}

function placeWords(place, W, H) {
  const x = place.cx / W;
  const y = (place.floorY - place.h / 2) / H;
  const hx = x < 0.4 ? "left" : x > 0.6 ? "right" : "centre";
  const vy = y < 0.4 ? "upper" : y > 0.6 ? "lower" : "middle";
  return `in the ${vy} ${hx} of the poster`;
} // preview canvas long side (the export is full size)

function boxTarget({ shape, boxType, mm, dims }) {
  if (shape) return shape;
  const d = mm || dims;
  if (!d) return null;
  if (boxType) return { boxType, size: { length: Math.round(d.length), width: Math.round(d.width), height: Math.round(d.height) } };
  if (Math.round(d.length) === 100 && Math.round(d.width) === 50 && Math.round(d.height) === 150) {
    return { id: "tuck-top-box", svgUrl: "/templates/tuck-top-api.svg" };
  }
  return null;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Colours of the design itself, when there is no AI plan to read them from
async function colorsFromImage(url) {
  try {
    const img = await loadImage(url);
    const c = document.createElement("canvas");
    c.width = c.height = 24;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    let r = 0, g = 0, b = 0, n = 0, best = null, bestSat = -1;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
      const mx = Math.max(d[i], d[i + 1], d[i + 2]);
      const mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const sat = mx - mn;
      if (sat > bestSat) { bestSat = sat; best = [d[i], d[i + 1], d[i + 2]]; }
    }
    if (!n) return null;
    const hex = (a) => `#${a.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
    const avg = hex([r / n, g / n, b / n]);
    const accent = best ? hex(best) : avg;
    return { dominant: avg, dominantDark: mix(avg, "#000000", 0.5), dominantLight: mix(avg, "#FFFFFF", 0.35), accent, cream: mix(avg, "#FFFFFF", 0.85), ink: mix(avg, "#000000", 0.8) };
  } catch {
    return null;
  }
}

export default function PosterStudio({
  onClose,
  faces, // from EditorCanvas.getBoxFaces(): sheetUrl, images, dims, mm, frontText
  shape = null,
  boxType = null,
  defaultStyle = "Premium",
  plan = null, // AI design plan (product name, brand, colours) when there is one
  projectName = "",
  onUseInPost, // saves the project with this poster and opens the Post page; false when saving failed
}) {
  const [styleId, setStyleId] = useState(POSTER_STYLES.some((s) => s.id === defaultStyle) ? defaultStyle : "Premium");
  const [sizeId, setSizeId] = useState("portrait");
  const [orientation, setOrientation] = useState("portrait");
  const [view, setView] = useState({ yaw: -32, pitch: 14 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ dx: 0, dy: 0 });
  const [prompt, setPrompt] = useState("");
  const [seed, setSeed] = useState(() => makeSeed());
  const aiCopy = null;
  const [result, setResult] = useState(null); // { url, mode, provider, key }
  const [stageView, setStageView] = useState("layout"); // layout | poster
  const [handle, setHandle] = useState(null); // the 3D product, ready to render
  const [flatProduct, setFlatProduct] = useState(null); // fallback picture when there is no 3D model
  const [designColors, setDesignColors] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [note, setNote] = useState(null);
  const [frame, setFrame] = useState(null); // product box on the preview, for the size overlay
  const [showFrame, setShowFrame] = useState(true);
  const [lightText, setLightText] = useState("");
  const [fontsReady, setFontsReady] = useState(0);

  const posterRef = useRef(null);
  const angleRef = useRef(null);
  const wrapRef = useRef(null);
  const aspectRef = useRef(0.75);
  const dragRef = useRef(null);
  const [stage, setStage] = useState({ w: 600, h: 700 });

  const size = useMemo(() => resolvePosterSize(sizeId, orientation), [sizeId, orientation]);
  const shapeKind = posterShape(size);
  const scale = Math.min(1, PREVIEW_MAX / Math.max(size.w, size.h));
  const PW = Math.round(size.w * scale);
  const PH = Math.round(size.h * scale);

  const info = useMemo(
    () => ({
      productName: plan?.productName || (projectName && projectName !== "Untitled Box" ? projectName : "") || "Your Product",
      brandName: plan?.brandName || "",
      tagline: plan?.tagline || plan?.subLine || "",
      kicker: null,
      colors: plan?.colors || designColors || null,
      arabic: Boolean(plan?.fontLock || plan?.arabicName),
      arabicName: plan?.arabicName || "",
    }),
    [plan, projectName, designColors]
  );

  // What kind of pack this is (box, can, bottle, jar, pouch...) and what is
  // inside, so the AI can paint a real can end, real glass, real contents.
  const productInfo = useMemo(() => {
    const typeId = shape?.boxType || boxType || "";
    const t = typeId ? getBoxType(typeId) : null;
    let kind = "box";
    if (t?.vessel) kind = t.vessel;
    else if (typeId === "sachet") kind = "sachet";
    else if (typeId === "flow-wrap") kind = "flow-wrap";
    else if (t?.kind === "pouch") kind = "pouch";
    else if (t?.kind === "pillow") kind = "pillow";
    return {
      kind,
      name: info.productName,
      brand: info.brandName,
      tagline: info.tagline,
      theme: plan?.themeId || "",
      flavors: Array.isArray(plan?.flavorWords) ? plan.flavorWords.join(", ") : "",
      ingredients: plan?.ingredients || "",
      about: plan?.enhancedPrompt || "",
    };
  }, [shape, boxType, plan, info]);

  const spec = useMemo(
    () => planPoster({ style: styleId, prompt, info, seed, shape: shapeKind, aiCopy }),
    // prompt is read when "Generate" is pressed (seed changes), not on every key
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [styleId, info, seed, shapeKind]
  );

  // 1. Build the 3D product once
  useEffect(() => {
    let cancelled = false;
    let built = null;
    (async () => {
      const target = boxTarget({ shape, boxType, mm: faces?.mm, dims: faces?.dims });
      let model = null;
      try {
        model = target ? getModelForShape(target) : null;
      } catch {
        model = null;
      }
      if (faces?.images?.front && !plan?.colors) colorsFromImage(faces.images.front).then((c) => !cancelled && c && setDesignColors(c));
      if (!model) {
        // No folding model for this pack: use the front panel as a flat card
        if (faces?.images?.front) {
          const img = await loadImage(faces.images.front).catch(() => null);
          if (!cancelled && img) setFlatProduct(img);
        }
        setNote("This pack shape has no 3D model yet, so the poster uses the front panel and the angle stays straight on.");
        return;
      }
      // Bottles and jars: fill them with what the product is (lemon juice, honey...)
      if (model.kind === "wrap" && model.vessel !== "can") {
        const guess = guessContents({
          kind: model.vessel,
          name: plan?.productName || projectName,
          brand: plan?.brandName,
          tagline: plan?.subLine,
          flavors: Array.isArray(plan?.flavorWords) ? plan.flavorWords.join(" ") : "",
          about: plan?.enhancedPrompt,
        });
        if (guess.color) model = { ...model, fillColor: guess.color };
      }
      const svgText = await getSvgTextForShape(target);
      const { prepareProduct } = await import("../lib/poster/productRender");
      built = await prepareProduct({ model, svgText, artUrl: faces?.sheetUrl || null, finish: "matte" });
      if (cancelled) {
        built.dispose();
        return;
      }
      setHandle(built);
    })().catch(() => setNote("Could not build the 3D product. Try closing and opening the poster studio again."));
    return () => {
      cancelled = true;
      built?.dispose();
    };
  }, [faces, shape, boxType, plan, projectName]);

  // Fonts for this style
  useEffect(() => {
    let ok = true;
    loadPosterFonts(spec).then(() => ok && setFontsReady((n) => n + 1));
    return () => {
      ok = false;
    };
  }, [spec]);

  // Fit the preview in the free space
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setStage({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setStage({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // Render one poster at W x H. Returns { place, light }.
  // mode "guide" = the layout (box on a plain backdrop), "poster" = stand-in poster
  const renderAt = useCallback(
    async (canvas, W, H, mode = "guide") => {
      const ctx = canvas.getContext("2d");
      const user = { zoom, dx: offset.dx, dy: offset.dy };
      let place = computePlacement(spec, shapeKind, W, H, user, aspectRef.current);
      const light = lightForProduct(spec, W, H, place);
      let product = null;
      if (handle) {
        const { renderProductView } = await import("../lib/poster/productRender");
        const r = renderProductView(handle, { yaw: view.yaw, pitch: view.pitch, light, px: Math.min(2600, place.h * 1.9) });
        if (r) {
          product = r.canvas;
          aspectRef.current = r.width / r.height;
          place = computePlacement(spec, shapeKind, W, H, user, aspectRef.current);
        }
      } else if (flatProduct) {
        product = flatProduct;
        aspectRef.current = flatProduct.width / flatProduct.height;
        place = computePlacement(spec, shapeKind, W, H, user, aspectRef.current);
      }
      if (mode === "poster") drawPoster(ctx, W, H, spec, { product, place, light, shape: shapeKind });
      else drawGuide(ctx, W, H, spec, { product, place, light, shape: shapeKind });
      return { place, light };
    },
    [spec, shapeKind, zoom, offset, handle, flatProduct, view]
  );

  // 2. Live preview (a moment after each change)
  // Why this draws off-screen: setting canvas.width wipes the visible canvas at
  // once, and the new frame only arrives a moment later, so every drag move
  // showed a blank frame (the flicker). Now each frame is drawn on a hidden
  // canvas and copied over in one step, and older frames are dropped.
  const renderIdRef = useRef(0);
  useEffect(() => {
    const canvas = posterRef.current;
    if (!canvas) return;
    const id = ++renderIdRef.current;
    const raf = requestAnimationFrame(async () => {
      const off = document.createElement("canvas");
      off.width = PW;
      off.height = PH;
      const res = await renderAt(off, PW, PH, "guide");
      if (id !== renderIdRef.current) return; // a newer frame is on its way
      if (canvas.width !== PW || canvas.height !== PH) {
        canvas.width = PW;
        canvas.height = PH;
      }
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, PW, PH);
      ctx.drawImage(off, 0, 0);
      setFrame(res.place);
      setLightText(describeLight(spec, res.light));
    });
    return () => cancelAnimationFrame(raf);
  }, [renderAt, PW, PH, spec, fontsReady]);

  // The settings the current poster was made with
  const settingsKey = JSON.stringify([styleId, sizeId, orientation, view, zoom, offset]);
  useEffect(() => {
    setStageView("layout");
  }, [settingsKey]);

  // 3. Small 3D angle picker (same product, same light as the poster)
  useEffect(() => {
    const c = angleRef.current;
    if (!c || !handle) return;
    let cancelled = false;
    (async () => {
      const { renderProductView } = await import("../lib/poster/productRender");
      if (cancelled) return;
      const light = lightForProduct(spec, 1, 1, { cx: 0.5, floorY: 0.8, h: 0.5 });
      const r = renderProductView(handle, { yaw: view.yaw, pitch: view.pitch, light, px: 360 });
      const ctx = c.getContext("2d");
      ctx.clearRect(0, 0, c.width, c.height);
      if (!r) return;
      const k = Math.min((c.width * 0.8) / r.width, (c.height * 0.8) / r.height);
      ctx.drawImage(r.canvas, (c.width - r.width * k) / 2, (c.height - r.height * k) / 2, r.width * k, r.height * k);
    })();
    return () => {
      cancelled = true;
    };
  }, [handle, view, spec]);

  // Drag on the angle picker to turn the product
  const angleDrag = useRef(null);
  const onAngleDown = (e) => {
    if (!handle) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    angleDrag.current = { x: e.clientX, y: e.clientY, yaw: view.yaw, pitch: view.pitch };
  };
  const onAngleMove = (e) => {
    const d = angleDrag.current;
    if (!d) return;
    const yaw = Math.round(Math.max(-180, Math.min(180, d.yaw - (e.clientX - d.x) * 0.6)));
    const pitch = Math.round(Math.max(-15, Math.min(60, d.pitch + (e.clientY - d.y) * 0.4)));
    setView({ yaw, pitch });
  };
  const onAngleUp = () => {
    angleDrag.current = null;
  };

  // Drag the product on the poster; scroll on the poster to zoom
  const toPoster = (e) => {
    const r = posterRef.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * PW, y: ((e.clientY - r.top) / r.height) * PH, k: PW / r.width };
  };
  const onPosterDown = (e) => {
    if (!frame) return;
    const p = toPoster(e);
    const pad = 20 * p.k;
    if (p.x < frame.x - pad || p.x > frame.x + frame.w + pad || p.y < frame.y - pad || p.y > frame.floorY + pad) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: p.x, y: p.y, dx: offset.dx, dy: offset.dy };
  };
  const onPosterMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const p = toPoster(e);
    const clamp = (v) => Math.max(-0.45, Math.min(0.45, v));
    setOffset({ dx: clamp(d.dx + (p.x - d.x) / PW), dy: clamp(d.dy + (p.y - d.y) / PH) });
  };
  const onPosterUp = () => {
    dragRef.current = null;
  };
  useEffect(() => {
    const el = posterRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      setZoom((z) => Math.max(0.4, Math.min(2, +(z * (e.deltaY < 0 ? 1.06 : 1 / 1.06)).toFixed(3))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // "Generate poster": the AI paints the poster from the layout
  const generate = async () => {
    setBusy(true);
    setNote(null);
    const newSeed = makeSeed();
    try {
      const nextSpec = planPoster({ style: styleId, prompt, info, seed: newSeed, shape: shapeKind });
      // Layout picture at the poster's shape
      const gk = Math.min(1, AI_GUIDE_MAX / Math.max(size.w, size.h));
      const GW = Math.round(size.w * gk);
      const GH = Math.round(size.h * gk);
      const guide = document.createElement("canvas");
      guide.width = GW;
      guide.height = GH;
      const { place, light } = await renderAt(guide, GW, GH, "guide");
      const res = await fetch("/api/poster", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({
          guide: guide.toDataURL("image/jpeg", 0.9),
          front: faces?.images?.front || "",
          width: size.w,
          height: size.h,
          style: styleId,
          prompt,
          shape: shapeKind,
          lightWords: describeLight(spec, light),
          angle: { words: angleWords(view) },
          placement: { heightShare: Math.round((place.h / GH) * 100), where: placeWords(place, GW, GH) },
          text: nextSpec.text,
          product: productInfo,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The AI could not make the poster right now.");
      setSeed(newSeed);
      if (data.mode === "mock" || !data.imageUrl) {
        // Sample mode: a stand-in poster drawn in the browser
        const c = document.createElement("canvas");
        c.width = PW;
        c.height = PH;
        await renderAt(c, PW, PH, "poster");
        setResult({ url: c.toDataURL("image/png"), mode: "mock", key: settingsKey, seed: newSeed, caption: captionFromPoster(spec.text, faces?.frontText) });
        setNote("Sample mode: no AI key is set, so this is a stand-in poster drawn by the app. Add OPENAI_API_KEY (or GEMINI_API_KEY) and USE_MOCK_AI=false in .env.local to get the real AI poster.");
      } else {
        setResult({ url: data.imageUrl, mode: "real", provider: data.provider, key: settingsKey, seed: newSeed, caption: captionFromPoster(nextSpec.text, faces?.frontText) });
      }
      setStageView("poster");
    } catch (err) {
      setNote(err?.message || "The AI could not make the poster right now.");
    }
    setBusy(false);
    window.dispatchEvent(new Event("pf-credits"));
  };

  const fileBase = (info.productName || "poster").replace(/[^\w-]+/g, "-").toLowerCase();

  const download = async (kind) => {
    setExporting(true);
    try {
      const c = document.createElement("canvas");
      c.width = size.w;
      c.height = size.h;
      const ctx = c.getContext("2d");
      if (result?.mode === "real") {
        const img = await loadImage(result.url);
        const k = Math.max(size.w / img.width, size.h / img.height);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, (size.w - img.width * k) / 2, (size.h - img.height * k) / 2, img.width * k, img.height * k);
        if (size.circle) {
          ctx.globalCompositeOperation = "destination-in";
          ctx.beginPath();
          ctx.arc(size.w / 2, size.h / 2, Math.min(size.w, size.h) / 2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        await renderAt(c, size.w, size.h, "poster");
      }
      if (kind === "pdf" && size.mm) {
        const { jsPDF } = await import("jspdf");
        const [wmm, hmm] = size.mm;
        const pdf = new jsPDF({ orientation: wmm > hmm ? "landscape" : "portrait", unit: "mm", format: [wmm, hmm] });
        pdf.addImage(c.toDataURL("image/jpeg", 0.93), "JPEG", 0, 0, wmm, hmm);
        pdf.save(`${fileBase}-${size.id}.pdf`);
      } else {
        const blob = await new Promise((res) => c.toBlob(res, "image/png"));
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${fileBase}-${size.id}-poster.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
    } catch {
      setNote("Could not export the poster. Try a smaller size.");
    }
    setExporting(false);
  };

  // The finished poster as a JPEG small enough to upload
  const posterJpeg = async () => {
    const failed = "Could not prepare the poster. Generate it again and retry.";
    const img = await loadImage(result.url).catch(() => { throw new Error(failed); });
    const s = Math.min(1, 2048 / Math.max(size.w, size.h));
    const c = document.createElement("canvas");
    c.width = Math.round(size.w * s);
    c.height = Math.round(size.h * s);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#FFFFFF"; // JPEG has no transparency, so a circle poster sits on white
    ctx.fillRect(0, 0, c.width, c.height);
    if (size.circle) {
      ctx.beginPath();
      ctx.arc(c.width / 2, c.height / 2, Math.min(c.width, c.height) / 2, 0, Math.PI * 2);
      ctx.clip();
    }
    const fill = Math.max(c.width / img.width, c.height / img.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (c.width - img.width * fill) / 2, (c.height - img.height * fill) / 2, img.width * fill, img.height * fill);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.9));
    if (!blob) throw new Error(failed);
    return blob;
  };

  const sendToPost = async () => {
    setExporting(true);
    setNote(null);
    try {
      const image = await readImageAsDataUrl(await posterJpeg());
      if (!(await onUseInPost({ image, caption: result.caption }))) setNote("The project could not be saved, so the poster is not in Post yet. Check that you are logged in and that your account has room for another design.");
    } catch (err) {
      setNote(err.message);
    }
    setExporting(false);
  };

  // Preview size on screen
  const fit = Math.min((stage.w - 32) / PW, (stage.h - 110) / PH, 1.4);
  const cssW = Math.max(120, Math.round(PW * fit));
  const cssH = Math.max(120, Math.round(PH * fit));
  const k = cssW / PW;

  // How big the product is
  const heightShare = frame ? Math.round(((frame.floorY - frame.y) / PH) * 100) : 0;
  const printCm = frame && size.mm ? ((frame.h / PH) * size.mm[1]) / 10 : null;

  const angleId = ANGLES.find((a) => a.yaw === view.yaw && a.pitch === view.pitch)?.id;

  const resultFits = result && result.key === settingsKey;
  const canDownload = Boolean(resultFits);
  const showPoster = stageView === "poster" && result;

  return (
    <ModalShell onClose={onClose} labelledBy="poster-title" busy={exporting} overlayClassName="!p-0" panelClassName="w-screen h-screen">
      <div className="w-full h-full bg-[#F4F2FA] flex flex-col">
        {/* Top bar */}
        <div className="flex items-center gap-3 px-4 py-2.5 bg-white border-b border-primary/10">
          <h2 id="poster-title" className="text-base font-bold text-primary">Poster studio</h2>
          <span className="hidden md:inline text-xs text-ink/60">Set up your box, then the AI paints the poster</span>
          <span className="flex-1" />
          <button type="button" onClick={() => download("png")} disabled={exporting || !canDownload} title={canDownload ? "" : "Generate the poster first"} className="px-4 py-2 rounded-full border border-primary/15 bg-white text-primary text-sm font-semibold hover:bg-primary/5 disabled:opacity-60 cursor-pointer">
            {exporting ? "Exporting…" : `Download PNG (${size.w}×${size.h})`}
          </button>
          {size.mm && (
            <button type="button" onClick={() => download("pdf")} disabled={exporting || !canDownload} title={canDownload ? "" : "Generate the poster first"} className="px-4 py-2 rounded-full border border-primary/15 bg-white text-primary text-sm font-semibold hover:bg-primary/5 disabled:opacity-60 cursor-pointer">
              PDF ({size.label})
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close poster studio" className="w-9 h-9 rounded-full hover:bg-primary/10 text-ink/70 text-lg cursor-pointer">
            ✕
          </button>
        </div>

        <div className="flex-1 min-h-0 flex">
          {/* Controls */}
          <aside className="w-[340px] shrink-0 overflow-y-auto bg-white border-r border-primary/10 p-4 space-y-5 text-sm">
            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">1. Style</h3>
              <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Poster style">
                {POSTER_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={styleId === s.id}
                    title={s.hint}
                    onClick={() => {
                      setStyleId(s.id);
                      setOffset({ dx: 0, dy: 0 });
                    }}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${styleId === s.id ? "border-primary bg-primary/5 text-primary font-semibold" : "border-primary/10 hover:border-primary/40"}`}
                  >
                    <span className="w-5 h-5 rounded-full shrink-0" style={{ background: `linear-gradient(135deg, ${STYLE_SWATCH[s.id][0]} 50%, ${STYLE_SWATCH[s.id][1]} 50%)` }} />
                    <span>
                      <span className="block leading-tight">{s.label}</span>
                      <span className="block text-[10px] text-ink/50 font-normal leading-tight">{s.hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">2. Poster size</h3>
              {["Social", "Print"].map((group) => (
                <div key={group} className="mb-2">
                  <p className="text-[10px] font-semibold text-ink/45 mb-1">{group === "Print" ? "Print (300 dpi)" : "Social & screen"}</p>
                  <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={`${group} sizes`}>
                    {POSTER_SIZES.filter((s) => s.group === group).map((s) => {
                      const r = s.w / s.h;
                      const iw = r >= 1 ? 22 : 22 * r;
                      const ih = r >= 1 ? 22 / r : 22;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          role="radio"
                          aria-checked={sizeId === s.id}
                          title={s.hint}
                          onClick={() => {
                            setSizeId(s.id);
                            setOffset({ dx: 0, dy: 0 });
                          }}
                          className={`flex flex-col items-center gap-1 py-2 rounded-xl border transition cursor-pointer ${sizeId === s.id ? "border-primary bg-primary/5 text-primary font-semibold" : "border-primary/10 hover:border-primary/40"}`}
                        >
                          <span className="h-6 flex items-center">
                            <span className={`block border-2 border-current ${s.circle ? "rounded-full" : "rounded-[3px]"}`} style={{ width: iw, height: ih }} />
                          </span>
                          <span className="text-[11px] leading-none">{s.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              {size.mm && (
                <div className="flex items-center gap-1 bg-panel rounded-full p-0.5 w-max" role="radiogroup" aria-label="Paper orientation">
                  {["portrait", "landscape"].map((o) => (
                    <button key={o} type="button" role="radio" aria-checked={orientation === o} onClick={() => setOrientation(o)} className={`px-3 py-1 rounded-full text-xs font-semibold capitalize cursor-pointer ${orientation === o ? "bg-primary text-white" : "text-ink/70"}`}>
                      {o}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-[11px] text-ink/55 mt-1">{size.hint} · {size.w} × {size.h} px</p>
            </section>

            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">3. Product angle</h3>
              <canvas
                ref={angleRef}
                width={300}
                height={190}
                onPointerDown={onAngleDown}
                onPointerMove={onAngleMove}
                onPointerUp={onAngleUp}
                onPointerCancel={onAngleUp}
                className={`w-full h-[190px] rounded-xl bg-[#F6EEE2] ${handle ? "cursor-grab active:cursor-grabbing" : "opacity-50"}`}
                style={{ touchAction: "none" }}
                aria-label="Drag to turn the product"
              />
              <div className="grid grid-cols-3 gap-1.5 mt-2">
                {ANGLES.map((a) => (
                  <button key={a.id} type="button" disabled={!handle} aria-pressed={angleId === a.id} onClick={() => setView({ yaw: a.yaw, pitch: a.pitch })} className={`py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 ${angleId === a.id ? "border-primary bg-primary text-white" : "border-primary/10 hover:border-primary/40 text-ink/75"}`}>
                    {a.label}
                  </button>
                ))}
              </div>
              <label className="block mt-2 text-[11px] text-ink/60">
                Turn <span className="font-semibold text-primary tabular-nums">{view.yaw}°</span>
                <input type="range" min={-180} max={180} step={1} value={view.yaw} disabled={!handle} onChange={(e) => setView((v) => ({ ...v, yaw: Number(e.target.value) }))} className="w-full accent-primary" />
              </label>
              <label className="block text-[11px] text-ink/60">
                Tilt <span className="font-semibold text-primary tabular-nums">{view.pitch}°</span> <span className="text-ink/40">({view.pitch > 20 ? "seen from above" : view.pitch < 0 ? "seen from below, looks taller" : "eye level"})</span>
                <input type="range" min={-15} max={60} step={1} value={view.pitch} disabled={!handle} onChange={(e) => setView((v) => ({ ...v, pitch: Number(e.target.value) }))} className="w-full accent-primary" />
              </label>
              <p className="text-[11px] text-ink/50">Drag the box above to turn it, like the 3D preview.</p>
            </section>

            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">4. Product size</h3>
              <div className="flex items-center gap-2">
                <button type="button" aria-label="Make the product smaller" onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))} className="w-8 h-8 rounded-full border border-primary/15 text-primary font-bold cursor-pointer">−</button>
                <input type="range" min={0.4} max={2} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Product zoom" className="flex-1 accent-primary" />
                <button type="button" aria-label="Make the product bigger" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} className="w-8 h-8 rounded-full border border-primary/15 text-primary font-bold cursor-pointer">+</button>
              </div>
              <div className="mt-2 rounded-xl bg-primary/5 px-3 py-2 text-[12px] leading-snug" aria-live="polite">
                <p>
                  Zoom <b className="text-primary tabular-nums">{Math.round(zoom * 100)}%</b>{" "}
                  <span className="text-ink/55">{zoom > 1.02 ? "(zoomed in, bigger)" : zoom < 0.98 ? "(zoomed out, smaller)" : "(normal size)"}</span>
                </p>
                <p>
                  Product is <b className="text-primary tabular-nums">{heightShare}%</b> of the poster height
                  {printCm ? (
                    <>
                      {" "}· about <b className="text-primary tabular-nums">{printCm.toFixed(1)} cm</b> tall when printed
                    </>
                  ) : null}
                </p>
              </div>
              <div className="flex items-center justify-between mt-2">
                <label className="flex items-center gap-1.5 text-[11px] text-ink/65 cursor-pointer">
                  <input type="checkbox" checked={showFrame} onChange={(e) => setShowFrame(e.target.checked)} className="accent-primary" />
                  Show size frame
                </label>
                <button type="button" onClick={() => { setZoom(1); setOffset({ dx: 0, dy: 0 }); }} className="text-[11px] font-semibold text-primary hover:underline cursor-pointer">
                  Reset size & place
                </button>
              </div>
              <p className="text-[11px] text-ink/50 mt-1">Drag the product on the poster to move it. Scroll on the poster to zoom.</p>
            </section>

            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">5. Describe it (optional)</h3>
              <div className="relative">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  maxLength={400}
                  placeholder={'e.g. dark gold Eid poster, 30% off, headline "Taste of Gold"'}
                  className="block w-full rounded-xl border border-primary/15 pl-3 pr-12 py-2 text-[13px] focus:outline-none focus:border-primary"
                />
                <VoiceButton size="sm" value={prompt} maxLength={400} onText={setPrompt} className="absolute bottom-2 right-2" />
              </div>
              <button type="button" onClick={generate} disabled={busy} className="pf-cta w-full mt-2 py-2.5 rounded-full text-sm font-bold cursor-pointer">
                {busy ? "The AI is painting your poster…" : result ? "Generate a new poster" : "Generate poster"}
              </button>
              <p className="text-[11px] text-ink/50 mt-1">No prompt needed: the AI uses the style you picked, and your box exactly as set up in the layout. Press again for another look. Real AI posters take about 30 to 90 seconds.</p>
            </section>

            <section>
              <h3 className="text-xs font-bold uppercase tracking-wide text-ink/60 mb-2">6. Post it</h3>
              <button type="button" onClick={sendToPost} disabled={!canDownload || busy || exporting} className="w-full py-2.5 rounded-full bg-primary text-white text-sm font-bold disabled:opacity-60 cursor-pointer">
                Use in Post
              </button>
              <p className="text-[11px] text-ink/50 mt-1">Saves your project with this poster and opens the Post page. Nothing is posted yet.</p>
            </section>

            {lightText && (
              <p className="text-[11px] rounded-xl border border-primary/10 px-3 py-2 text-ink/70">
                <b className="text-primary">Lighting:</b> the AI lights your box with the scene's {lightText}, with matching shadow and reflections. It changes when you move the product.
              </p>
            )}
            {note && <p className="text-[11px] rounded-xl bg-accent/10 text-accent px-3 py-2">{note}</p>}
          </aside>

          {/* Stage: layout (set up) or the finished poster */}
          <div ref={wrapRef} className="flex-1 min-w-0 relative flex items-center justify-center overflow-hidden" style={{ background: "repeating-conic-gradient(#ECEAF3 0 25%, #F6F5FA 0 50%) 0 0 / 22px 22px" }}>
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 rounded-full bg-white/90 backdrop-blur border border-primary/10 shadow-sm p-0.5 text-xs font-semibold" role="tablist" aria-label="Stage view">
              <button type="button" role="tab" aria-selected={!showPoster} onClick={() => setStageView("layout")} className={`px-3 py-1 rounded-full cursor-pointer ${!showPoster ? "bg-primary text-white" : "text-primary hover:bg-primary/10"}`}>
                1. Layout
              </button>
              <button type="button" role="tab" aria-selected={Boolean(showPoster)} disabled={!result} onClick={() => setStageView("poster")} className={`px-3 py-1 rounded-full cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${showPoster ? "bg-primary text-white" : "text-primary hover:bg-primary/10"}`}>
                2. Poster{result && !resultFits ? " (older settings)" : ""}
              </button>
            </div>
            <div className="relative" style={{ width: cssW, height: cssH }}>
              <canvas
                ref={posterRef}
                onPointerDown={onPosterDown}
                onPointerMove={onPosterMove}
                onPointerUp={onPosterUp}
                onPointerCancel={onPosterUp}
                className={`block w-full h-full shadow-[0_24px_60px_-20px_rgba(30,20,80,0.45)] ${size.circle ? "rounded-full" : ""} ${showPoster ? "invisible" : ""}`}
                style={{ touchAction: "none", cursor: dragRef.current ? "grabbing" : "default" }}
                aria-label="Layout. Drag the product to move it."
                role="img"
              />
              {!showPoster && showFrame && frame && (
                <div
                  className="absolute pointer-events-none border border-dashed border-white/90 outline outline-1 outline-black/20"
                  style={{ left: frame.x * k, top: frame.y * k, width: frame.w * k, height: (frame.floorY - frame.y) * k }}
                >
                  <span className="absolute -top-6 left-0 whitespace-nowrap rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                    {Math.round(zoom * 100)}% · {heightShare}% of height{printCm ? ` · ${printCm.toFixed(1)} cm` : ""}
                  </span>
                </div>
              )}
              {!showPoster && (
                <p className="absolute -bottom-7 inset-x-0 text-center text-[11px] text-ink/55">
                  Layout: place and size your box here. The AI paints the scene, light and words around it.
                </p>
              )}
              {showPoster && (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={result.url}
                    alt="Your poster"
                    data-testid="poster-result"
                    className={`absolute inset-0 w-full h-full object-cover shadow-[0_24px_60px_-20px_rgba(30,20,80,0.45)] ${size.circle ? "rounded-full" : ""}`}
                  />
                  <span className="absolute -bottom-7 inset-x-0 text-center text-[11px] text-ink/60">
                    {result.mode === "real" ? `AI poster (${result.provider === "gemini" ? "Gemini" : "OpenAI"})` : "Sample mode stand-in: add an AI key for the real AI poster"}
                  </span>
                </>
              )}
              {busy && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/40 backdrop-blur-[2px]">
                  <span className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-primary shadow flex items-center gap-2">
                    <span className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    The AI is painting your poster…
                  </span>
                </div>
              )}
              {!handle && !flatProduct && !note && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-primary shadow">Building your 3D box…</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalShell>
  );
}
