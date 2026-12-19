"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import LayersPanel from "./LayersPanel";
import ShapeThumb from "./ui/ShapeThumb";
import PreviewModal from "./PreviewModal";
import ExportModal from "./ExportModal";
import ChooseFrontModal from "./ChooseFrontModal";
import BoxSizeDesigner, { buildLocalDieCut, checkBoxSize } from "./BoxSizeDesigner";
import UploadDieCut from "./UploadDieCut";
import EditModeOverlay from "./EditModeOverlay";
import ProductPhotoStudio from "./ProductPhotoStudio";
import PosterStudio from "./PosterStudio";
import ImageDropZone, { useImageTake, useImagePasteTarget } from "./ui/ImageDropZone";
import SamplePicker from "./ui/SamplePicker";
import VoiceButton from "./ui/VoiceButton";
import { LogoMark } from "./site/Logo";
import { PALETTES } from "../lib/palettes";
import { getFontPairing } from "../lib/fonts";
import { mulberry32, makeSeed } from "../lib/random";
import {
  chooseThreeFrontSpecs,
  FRONT_ARCHETYPE_LABELS,
} from "../lib/layouts/chooseLayoutSpec";
import { renderFrontOnly } from "../lib/layouts/front";
import { getSafeSession, getSupabaseAuthHeaders, getSupabaseBrowserClient } from "../lib/supabase/browser";
import { BOX_SHAPES, SHAPE_GROUPS, getBoxShapeById, getShapesInGroup } from "../lib/boxShapes";
import NutritionLabelForm from "./NutritionLabelForm";
import { defaultNutrition } from "../lib/nutritionLabel";
import { buildEditorState, readEditorState } from "../lib/projectState";

// Load Fabric.js canvas only in the browser (never on the server)
import GeneratingOverlay from "./GeneratingOverlay";
import PlanBadge from "./site/PlanBadge";
const EditorCanvas = dynamic(() => import("./EditorCanvas"), {
  ssr: false,
  loading: () => (
    <div className="w-full max-w-[800px] h-[400px] sm:h-[600px] rounded-[12px] bg-panel border border-primary/15 flex items-center justify-center text-sm text-ink/70">
      Loading canvas...
    </div>
  ),
});

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const AI_STYLES = ["Modern", "Festive", "Minimal", "Kids", "Premium", "Vintage", "Organic", "Pop", "Fresh"];

export default function EditorWorkspace() {
  const router = useRouter();
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  const [projectName, setProjectName] = useState("Untitled Box");
  const [selectedShape, setSelectedShape] = useState(BOX_SHAPES[0]);
  const [zoom, setZoom] = useState(1);
  const [bgColor, setBgColor] = useState("#FFFFFF");
  const [layers, setLayers] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [historyState, setHistoryState] = useState({
    canUndo: false,
    canRedo: false,
  });
  const [errorMsg, setErrorMsg] = useState(null);
  const [statusMsg, setStatusMsg] = useState(null);

  // Workspace mode: "ai" (prompt-first result view) or "edit" (full manual layer editor)
  const [workspaceMode, setWorkspaceMode] = useState("ai");
  // Left panel tab in AI Designer: "ai" (describe + generate) or "box" (shape + size)
  const [sideTab, setSideTab] = useState("ai");
  const [hasGeneratedDesign, setHasGeneratedDesign] = useState(false);
  const [toolMode, setToolMode] = useState("select"); // "select" | "hand" | "zoom"
  const [showGuides, setShowGuides] = useState(false);
  const [showTexture, setShowTexture] = useState(true);

  // AI artwork & Magic Prompt state
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiStyle, setAiStyle] = useState("Modern");
  const [aiColorChoice, setAiColorChoice] = useState("auto");
  const [aiColorInfo, setAiColorInfo] = useState(null);
  const [useMagicPrompt, setUseMagicPrompt] = useState(true);
  const [enhancedPrompt, setEnhancedPrompt] = useState("");
  const [showEnhancedPrompt, setShowEnhancedPrompt] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiPreviewUrl, setAiPreviewUrl] = useState(null);
  const [aiDesignPack, setAiDesignPack] = useState(null);
  const [aiAttempt, setAiAttempt] = useState(0);
  const [vectorPrompt, setVectorPrompt] = useState("");
  const [vectorLoading, setVectorLoading] = useState(false);

  // Optional user-uploaded brand assets & lighting
  const [userLogoUrl, setUserLogoUrl] = useState(null);
  const [userProductUrl, setUserProductUrl] = useState(null);
  const [userLighting, setUserLighting] = useState(null);
  const [relighting, setRelighting] = useState(false);
  // Product photo studio (remove background, match light, angles)
  const [photoStudioOpen, setPhotoStudioOpen] = useState(false);
  const userLogoInputRef = useRef(null);
  const userProductInputRef = useRef(null);
  const pendingSetupRef = useRef(null);
  // Nutrition label values (null = none). From /create it waits until the design is built.
  const [nutrition, setNutrition] = useState(null);
  const pendingNutritionRef = useRef(null);

  // Custom box size (die-cut by size) state
  // Custom size (mm) for the picked die-cut. baseShape = the preset it is based on.
  const [baseShape, setBaseShape] = useState(BOX_SHAPES[0]);
  const [sizeDims, setSizeDims] = useState(BOX_SHAPES[0].defaultSize);
  // Edit Mode: live 3D box with the design on it
  const [show3D, setShow3D] = useState(true);
  // Phones and small tablets: Edit Mode panels become a bottom sheet
  const [isSmallScreen, setIsSmallScreen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [boxFaces, setBoxFaces] = useState(null);
  const [vectorOpen, setVectorOpen] = useState(false);
  const [dieCutLoading, setDieCutLoading] = useState(false);
  const [dielineId, setDielineId] = useState(null);
  const [flatDimensions, setFlatDimensions] = useState(
    BOX_SHAPES[0].flatDimensions
  );

  // Preview, Export & Choose Your Front modals
  const [previewOpen, setPreviewOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterFaces, setPosterFaces] = useState(null);
  const [previewFlatUrl, setPreviewFlatUrl] = useState(null);
  const [previewBoxUrl, setPreviewBoxUrl] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [chooseFrontOpen, setChooseFrontOpen] = useState(false);
  const [frontOptions, setFrontOptions] = useState([]);
  const [frontOptionsLoading, setFrontOptionsLoading] = useState(false);
  const [frontAspect, setFrontAspect] = useState(0.67);
  const [frontBatch, setFrontBatch] = useState(0);
  const [pendingUserAssets, setPendingUserAssets] = useState(null);
  const [pendingAiMode, setPendingAiMode] = useState(null);
  const [user, setUser] = useState(null);
  // The plan badge re-reads the credits left once an AI design is done
  useEffect(() => {
    if (!aiLoading) window.dispatchEvent(new Event("pf-credits"));
  }, [aiLoading]);
  const [saving, setSaving] = useState(false);
  const [savedProjectId, setSavedProjectId] = useState(null);
  // True when the design has changes that are not saved yet
  const [dirty, setDirty] = useState(false);
  const [projectLoadFailed, setProjectLoadFailed] = useState(false);
  const loadingProjectRef = useRef(false);
  const pendingProjectRef = useRef(null);
  const loadedShapeIdRef = useRef(null); // id of the die-cut now on the canvas
  // Opened from the Post page's "Create post": open the poster maker once the design is in
  const fromPostRef = useRef(false);
  const [shapeReady, setShapeReady] = useState(false);
  const savedPosterRef = useRef(null); // { image, caption } for the Post page, saved with the project

  // After a saved project finishes loading, the canvas reports history changes.
  // Those are not user edits, so mark the design as saved once they settle.
  const markCleanSoon = () => {
    loadingProjectRef.current = true;
    setTimeout(() => {
      loadingProjectRef.current = false;
      setDirty(false);
    }, 300);
  };

  const applyLoadedProject = useCallback((project) => {
    const snapshot = project?.canvas_json?.fabric || project?.canvas_json;
    if (!snapshot) return false;
    savedPosterRef.current = project.canvas_json.poster || null;

    if (project?.canvas_json?.projectJson && canvasRef.current?.loadProjectJSON) {
      setProjectName(project.name || "Untitled Box");
      if (project.canvas_json?.flatDimensions) {
        setFlatDimensions(project.canvas_json.flatDimensions);
      }
      if (project.canvas_json?.bgColor) {
        setBgColor(project.canvas_json.bgColor);
      }
      canvasRef.current.loadProjectJSON(project.canvas_json.projectJson).then((ok) => {
        if (ok) {
          setHasGeneratedDesign(true);
          setNutrition(canvasRef.current?.getNutritionLabel() || null);
          setStatusMsg(`Loaded saved project: ${project.name}`);
        }
        markCleanSoon();
      });
      return true;
    }

    if (!canvasRef.current?.loadCanvasJSON) return false;
    setProjectName(project.name || "Untitled Box");
    if (project.canvas_json?.flatDimensions) {
      setFlatDimensions(project.canvas_json.flatDimensions);
    }
    if (project.canvas_json?.bgColor) {
      setBgColor(project.canvas_json.bgColor);
    }
    canvasRef.current.loadCanvasJSON(snapshot).then(() => {
      setHasGeneratedDesign(true);
      setNutrition(canvasRef.current?.getNutritionLabel() || null);
      setStatusMsg(`Loaded saved project: ${project.name}`);
      markCleanSoon();
    });
    return true;
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    getSafeSession().then((session) => {
      if (active) setUser(session?.user || null);
    });

    const params = new URLSearchParams(window.location.search);
    const projectId = params.get("project");
    fromPostRef.current = Boolean(projectId) && params.get("poster") === "1";
    if (projectId) {
      supabase
        .from("projects")
        .select("id,name,canvas_json")
        .eq("id", projectId)
        .single()
        .then(({ data, error }) => {
          if (!active) return;
          if (error || !data) {
            setProjectLoadFailed(true);
            return;
          }
          setSavedProjectId(data.id);
          // Put back the box, size, prompt and style picks first. The canvas is
          // filled only once that box's die-cut has loaded, or the box would
          // swap under the saved design.
          const saved = readEditorState(data.canvas_json);
          if (saved) {
            setAiPrompt(saved.prompt);
            if (saved.style) setAiStyle(saved.style);
            if (saved.colorChoice) setAiColorChoice(saved.colorChoice);
            setUseMagicPrompt(saved.useMagicPrompt);
            setEnhancedPrompt(saved.enhancedPrompt);
            if (saved.enhancedPrompt) setShowEnhancedPrompt(true);
            if (saved.lighting) setUserLighting(saved.lighting);
            if (saved.baseShape) setBaseShape(saved.baseShape);
            if (saved.sizeDims) setSizeDims(saved.sizeDims);
            setDielineId(saved.dielineId);
          }
          const shapeId = saved?.shape?.id || null;
          if (shapeId && loadedShapeIdRef.current !== shapeId) {
            pendingProjectRef.current = { ...data, shapeId };
            setSelectedShape(saved.shape);
          } else if (!applyLoadedProject(data)) {
            pendingProjectRef.current = data;
          }
        });
    }

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user || null);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [applyLoadedProject]);

  const handleSaveProject = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !user) {
      setErrorMsg("Please log in before saving a project.");
      return;
    }
    const fabric = canvasRef.current?.getCanvasJSON();
    if (!fabric) {
      setErrorMsg("The editor is still loading. Please try again.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setStatusMsg("Saving project…");
    const projectJson = canvasRef.current?.getProjectJSON?.() || null;
    const payload = {
      name: projectName.trim() || "Untitled Box",
      user_id: user.id,
      canvas_json: {
        fabric,
        flatDimensions,
        bgColor,
        editor: buildEditorState({
          selectedShape, baseShape, sizeDims, dielineId, flatDimensions,
          aiPrompt, aiStyle, aiColorChoice, useMagicPrompt, enhancedPrompt, userLighting,
        }),
        ...(projectJson ? { projectJson } : {}),
        ...(savedPosterRef.current ? { poster: savedPosterRef.current } : {}),
      },
      thumbnail:
        canvasRef.current?.getThumbnailDataUrl?.() ||
        canvasRef.current?.exportDataURL(false, 1) ||
        null,
      updated_at: new Date().toISOString(),
    };
    const query = savedProjectId
      ? supabase.from("projects").update(payload).eq("id", savedProjectId).select("id").single()
      : supabase.from("projects").insert(payload).select("id").single();
    const { data, error } = await query;
    setSaving(false);
    if (error) {
      setErrorMsg(error.message || "Could not save this project.");
      return;
    }
    setSavedProjectId(data.id);
    setDirty(false);
    setStatusMsg("Project saved just now");
    return data.id;
  };

  const handleLogout = async () => {
    await getSupabaseBrowserClient()?.auth.signOut();
    setUser(null);
    setStatusMsg("Logged out");
  };

  // Zoom steps: x1.25 each click, between 20% and 800%
  const zoomInStep = (prev) => Math.min(Number((prev * 1.25).toFixed(3)), 8);
  const zoomOutStep = (prev) => Math.max(Number((prev / 1.25).toFixed(3)), 0.2);
  const handleZoomIn = () => setZoom(zoomInStep);
  const handleZoomOut = () => setZoom(zoomOutStep);

  const handleZoomFit = () => {
    setZoom(1);
    canvasRef.current?.resetView();
  };

  // Keyboard shortcuts:
  // Ctrl+Z undo, Ctrl+Y / Ctrl+Shift+Z redo, Ctrl+= / Ctrl+- zoom, Ctrl+0 fit
  // V (Select), H (Hand), Z (Zoom) tools
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      // Typing in a form field or editing text on the canvas: let the browser handle it
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === "z" && !e.shiftKey) {
          e.preventDefault();
          canvasRef.current?.undo();
        } else if (k === "y" || (k === "z" && e.shiftKey)) {
          e.preventDefault();
          canvasRef.current?.redo();
        } else if (k === "=" || k === "+") {
          e.preventDefault();
          setZoom(zoomInStep);
        } else if (k === "-") {
          e.preventDefault();
          setZoom(zoomOutStep);
        } else if (k === "0") {
          e.preventDefault();
          setZoom(1);
          canvasRef.current?.resetView();
        }
        return;
      }
      if (e.altKey) return;
      if (k === "v") setToolMode("select");
      if (k === "h") setToolMode("hand");
      if (k === "z") setToolMode("zoom");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Any canvas change (add, move, delete, undo...) means unsaved work
  useEffect(() => {
    if (historyState.canUndo && !loadingProjectRef.current) setDirty(true);
  }, [historyState]);

  // Warn before leaving the editor with unsaved work:
  // closing the tab, reloading, or clicking a link to another page.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onLinkClick = (e) => {
      const link = e.target?.closest?.("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      if (!window.confirm("You have unsaved changes. Leave the editor and lose them?")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onLinkClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onLinkClick, true);
    };
  }, [dirty]);

  const handleOpenPreview = () => {
    const flatUrl = canvasRef.current?.exportDataURL(true, 1.5);
    const boxUrl = canvasRef.current?.exportDataURL(false, 1.5);
    setPreviewFlatUrl(flatUrl || null);
    setPreviewBoxUrl(boxUrl || null);
    setBoxFaces(canvasRef.current?.getBoxFaces?.(560) || null);
    setPreviewOpen(true);
  };

  // Poster studio: the finished box (as a real 3D model) in an advert poster
  const handleOpenPoster = () => {
    setPosterFaces(canvasRef.current?.getBoxFaces?.(900) || null);
    setPosterOpen(true);
  };

  // Wait for both the box shape and the saved design, so the poster gets the real box
  useEffect(() => {
    if (!fromPostRef.current || !shapeReady || !hasGeneratedDesign) return;
    const t = setTimeout(() => {
      fromPostRef.current = false;
      setPosterFaces(canvasRef.current?.getBoxFaces?.(900) || null);
      setPosterOpen(true);
    }, 300);
    return () => clearTimeout(t);
  }, [shapeReady, hasGeneratedDesign]);

  const handleClosePoster = () => {
    setPosterOpen(false);
    // Came from the Post page: closing goes back there, not into the editor
    if (new URLSearchParams(window.location.search).get("poster") === "1" && savedProjectId) router.push(`/post?project=${savedProjectId}`);
  };

  const handleUseInPost = async (poster) => {
    savedPosterRef.current = poster;
    const id = await handleSaveProject();
    if (id) router.push(`/post?project=${id}`);
    return Boolean(id);
  };

  const isEdit = workspaceMode === "edit";

  // Keep the 3D box in sync with the design (Edit Mode), a moment after each change
  useEffect(() => {
    if (!isEdit || !show3D) return;
    const t = setTimeout(() => {
      setBoxFaces(canvasRef.current?.getBoxFaces?.() || null);
    }, 450);
    return () => clearTimeout(t);
  }, [isEdit, show3D, historyState, layers, bgColor, selectedShape, showTexture]);

  // Track small screens. On a phone the 3D card starts closed so the canvas is visible.
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setIsSmallScreen(query.matches);
    update();
    if (query.matches) setShow3D(false);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // Open the properties sheet on phones when something is selected
  useEffect(() => {
    if (isSmallScreen && selectedItem) setPanelOpen(true);
  }, [isSmallScreen, selectedItem]);

  // Space the floating cards take, so "Fit" centres the box in the free area
  const editInsets = useMemo(
    () =>
      isSmallScreen
        ? { top: 108, right: 0, bottom: 76, left: 0 }
        : { top: 64, right: 306, bottom: 76, left: show3D ? 312 : 0 },
    [show3D, isSmallScreen]
  );

  // Logo on the box (Edit Mode "Logo" tool, or paste / drop onto the canvas).
  // Same rules as before: PNG, JPG or SVG up to 2 MB.
  const canvasLogoInput = useImageTake({
    rules: { types: ["png", "jpeg", "svg"], maxMb: MAX_LOGO_BYTES / 1024 / 1024, what: "logo" },
    onImage: async (url, name) => {
      // Cut away a plain background (white card etc.) and light the logo
      // like the box, the same way as product photos (lib/logoCleanup.js).
      setStatusMsg(`Cleaning up logo: ${name}...`);
      let finalUrl = url;
      let message = "";
      try {
        const [{ cleanUpLogo }, { boxLightingFor }] = await Promise.all([import("../lib/logoCleanup"), import("../lib/productPhoto")]);
        const lighting = boxLightingFor(canvasRef.current?.getSceneLighting?.() || null, canvasRef.current?.getBoxLighting?.() || null);
        const res = await cleanUpLogo(url, { lighting });
        finalUrl = res.url;
        message = res.message;
      } catch {
        finalUrl = url;
      }
      canvasRef.current?.addLogo(finalUrl, name);
      setStatusMsg(message ? `Added logo: ${name}. ${message}.` : `Added logo: ${name}`);
    },
    onError: setErrorMsg,
  });
  const handleLogoUpload = canvasLogoInput.fromInput;

  // In Edit Mode, Ctrl+V of an image (or dropping an image file anywhere) adds it as a logo.
  // A logo / product slot under the mouse, or an open photo studio, wins over this.
  useImagePasteTarget({ take: canvasLogoInput.take, enabled: isEdit, fallback: true });

  // AI Designer slots: logo PNG/JPG/SVG up to 2 MB, product photo PNG/JPG up to 3 MB
  const aiLogoInput = useImageTake({
    rules: { types: ["png", "jpeg", "svg"], maxMb: 2, what: "logo" },
    onImage: async (url) => {
      // Background off now; the AI design lights the whole front later.
      try {
        const { cleanUpLogo } = await import("../lib/logoCleanup");
        const res = await cleanUpLogo(url, { relight: false });
        setUserLogoUrl(res.url);
        if (res.removed) setStatusMsg("Logo ready: removed its background.");
      } catch {
        setUserLogoUrl(url);
      }
    },
    onError: setErrorMsg,
  });
  const aiProductInput = useImageTake({
    rules: { types: ["png", "jpeg"], maxMb: 3, what: "product photo" },
    onImage: (url) => setUserProductUrl(url),
    onError: setErrorMsg,
  });

  const handleBackgroundChange = (color) => {
    setBgColor(color);
    canvasRef.current?.setBackgroundColor(color);
  };

  const buildFrontOptionsBatch = useCallback(
    async (pack, userAssetsObj, baseSeed, prevSpecs = []) => {
      if (!pack?.plan) return;
      setFrontOptionsLoading(true);
      try {
        const aspects = canvasRef.current?.getPanelAspects?.() || {
          frontAspect: 0.67,
        };
        const aspect = Math.min(2.2, Math.max(0.35, aspects.frontAspect || 0.67));
        setFrontAspect(aspect);

        const cardH = aspect > 1.05 ? Math.round(250 / aspect) : 300;
        const cardW = Math.round(cardH * aspect);
        const fonts = getFontPairing(
          pack.plan.fontPairing,
          pack.plan.style || "Modern"
        );
        const specs = chooseThreeFrontSpecs(
          pack.plan.style || "Modern",
          aspects,
          baseSeed,
          prevSpecs
        );

        const mergedAssets = {
          ...(userAssetsObj || {}),
          heroUrl: userAssetsObj?.productDataUrl || pack.heroUrl,
          logoUrl: userAssetsObj?.logoDataUrl || pack.logoUrl,
        };

        const rendered = [];
        for (const spec of specs) {
          const previewUrl = await renderFrontOnly({
            width: cardW,
            height: cardH,
            palette: pack.plan.colors,
            fonts,
            plan: pack.plan,
            assets: mergedAssets,
            layoutSpec: spec,
            rng: mulberry32(spec.seed),
            showTexture,
          });
          rendered.push({
            seed: spec.seed,
            layoutSpec: spec,
            previewUrl,
          });
        }
        setFrontOptions(rendered);
      } finally {
        setFrontOptionsLoading(false);
      }
    },
    [showTexture]
  );

  const runFullGeneration = useCallback(
    async ({
      promptText,
      styleChoice,
      colorChoice = "auto",
      nextAttempt = 0,
      magic = true,
      customEnhanced = "",
      logoUrl = null,
      productUrl = null,
      lighting = null,
    }) => {
      const cleanPrompt = (promptText || "").trim();
      if (!cleanPrompt) {
        setErrorMsg("Please describe your design first.");
        return;
      }
      if (cleanPrompt.length > 500) {
        setErrorMsg("Your description is too long. Keep it under 500 characters.");
        return;
      }

      setErrorMsg(null);
      setAiLoading(true);

      try {
        const panelAspects = canvasRef.current?.getPanelAspects?.() || {
          frontAspect: 0.67,
        };
        const res = await fetch("/api/ai", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
          body: JSON.stringify({
            prompt: cleanPrompt,
            style: styleChoice,
            colorChoice,
            attempt: nextAttempt,
            useMagicPrompt: magic,
            customEnhancedPrompt: customEnhanced,
            hasUserLogo: Boolean(logoUrl),
            hasUserProduct: Boolean(productUrl),
            panelAspects,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(
            data?.error || "AI is busy. You can still design with your own images."
          );
          return;
        }

        const userAssetsObj = {
          logoDataUrl: logoUrl,
          productDataUrl: productUrl,
          lighting,
        };

        setAiPreviewUrl(data.imageUrl);
        setAiDesignPack(data.designPack || null);
        setPendingUserAssets(userAssetsObj);
        setPendingAiMode({ mode: data.mode, provider: data.provider });
        setEnhancedPrompt(data.enhancedPrompt || "");
        setAiColorInfo(
          data.colorInfo ||
            (data.designPack?.plan?.paletteLabel
              ? {
                  id: data.designPack.plan.paletteId,
                  label: data.designPack.plan.paletteLabel,
                  source: data.designPack.plan.paletteSource,
                  sourceLabel: data.designPack.plan.paletteSourceLabel,
                }
              : null)
        );
        setAiAttempt(nextAttempt);

        if (data.designPack) {
          setFrontBatch(0);
          setChooseFrontOpen(true);
          await buildFrontOptionsBatch(
            data.designPack,
            userAssetsObj,
            data.designPack.seed || makeSeed(),
            []
          );
          setStatusMsg("Pick a front layout to build your box");
        } else if (data.imageUrl) {
          await canvasRef.current?.setArtworkBackground(data.imageUrl);
          setHasGeneratedDesign(true);
          setStatusMsg("AI artwork placed inside die-cut");
        }
      } catch {
        setErrorMsg("AI is busy. You can still design with your own images.");
      } finally {
        setAiLoading(false);
      }
    },
    [buildFrontOptionsBatch]
  );

  const handleMoreFrontOptions = async () => {
    if (!aiDesignPack) return;
    const nextBatch = frontBatch + 1;
    setFrontBatch(nextBatch);
    const nextSeed = (Number(aiDesignPack.seed) || 1) + nextBatch * 503;
    await buildFrontOptionsBatch(
      aiDesignPack,
      pendingUserAssets,
      nextSeed,
      frontOptions.map((o) => o.layoutSpec)
    );
  };

  const handleUseFront = async (option) => {
    if (!aiDesignPack || !option) return;
    const chosenPack = {
      ...aiDesignPack,
      seed: option.seed,
      layoutSpec: option.layoutSpec,
    };
    setChooseFrontOpen(false);
    setAiDesignPack(chosenPack);
    await canvasRef.current?.applyFullAIDesign(chosenPack, pendingUserAssets);
    setHasGeneratedDesign(true);
    if (pendingNutritionRef.current) {
      await canvasRef.current?.setNutritionLabel(pendingNutritionRef.current);
      pendingNutritionRef.current = null;
    }
    if (chosenPack.plan?.productName) {
      setProjectName(chosenPack.plan.productName);
    }
    const label =
      FRONT_ARCHETYPE_LABELS[option.layoutSpec?.frontArchetype] || "Front";
    setStatusMsg(
      pendingAiMode?.mode === "mock"
        ? `Built ${label} box (sample mode)`
        : `Built ${label} full ${pendingAiMode?.provider || "AI"} box`
    );
  };

  // Pick up guided setup from /create if the user came from there
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("packforge_setup");
      if (!raw) return;
      sessionStorage.removeItem("packforge_setup");
      const setup = JSON.parse(raw);

      if (setup.prompt) setAiPrompt(setup.prompt);
      if (setup.style) setAiStyle(setup.style);
      if (setup.colorChoice) setAiColorChoice(setup.colorChoice);
      if (typeof setup.useMagicPrompt === "boolean") {
        setUseMagicPrompt(setup.useMagicPrompt);
      }
      if (setup.logoDataUrl) setUserLogoUrl(setup.logoDataUrl);
      if (setup.productDataUrl) setUserProductUrl(setup.productDataUrl);
      if (setup.lighting) setUserLighting(setup.lighting);
      if (setup.nutrition) {
        setNutrition(setup.nutrition);
        pendingNutritionRef.current = setup.nutrition;
      }
      // Built-in shapes are looked up by id, so /create and /editor always
      // load the exact same die-cut file. Custom sizes keep their own SVG.
      // Preserve an uploaded complete design (artUrl) on top of either.
      const builtIn = getBoxShapeById(setup.selectedShape?.id);
      const base = builtIn || (setup.selectedShape?.svgText ? setup.selectedShape : BOX_SHAPES[0]);
      const artUrl = setup.designDataUrl || setup.selectedShape?.artUrl || null;
      const shape = artUrl ? { ...base, artUrl } : base;
      setFlatDimensions(
        builtIn ? builtIn.flatDimensions : setup.flatDimensions || shape.flatDimensions || null
      );

      pendingSetupRef.current = setup;
      setSelectedShape(shape);
      const preset =
        builtIn || BOX_SHAPES.find((s) => s.boxType && s.boxType === shape.boxType) || BOX_SHAPES[0];
      setBaseShape(preset);
      setSizeDims(shape.defaultSize || preset.defaultSize);
    } catch {
      // Ignore invalid setup payload
    }
  }, []);

  const handleShapeLoaded = useCallback(
    (shape) => {
      setStatusMsg(`Loaded ${shape.name}`);
      setShapeReady(true);
      loadedShapeIdRef.current = shape?.id || null;
      // A saved project waits for its own box, not whichever box loaded first
      const waitingFor = pendingProjectRef.current?.shapeId;
      let artReady = null;
      if (pendingProjectRef.current && (!waitingFor || waitingFor === shape?.id)) {
        const project = pendingProjectRef.current;
        pendingProjectRef.current = null;
        applyLoadedProject(project);
      }
      // Uploaded die-cut with its own design: put the design on the canvas
      // (not when a saved project is opening: its own canvas already has it)
      else if (shape.artUrl) artReady = canvasRef.current?.setArtworkBackground(shape.artUrl);
      const pending = pendingSetupRef.current;
      if (pending && pending.prompt) {
        pendingSetupRef.current = null;
        runFullGeneration({
          promptText: pending.prompt,
          styleChoice: pending.style || "Modern",
          colorChoice: pending.colorChoice || "auto",
          nextAttempt: 0,
          magic: pending.useMagicPrompt !== false,
          logoUrl: pending.logoDataUrl || null,
          productUrl: pending.productDataUrl || null,
          lighting: pending.lighting || null,
        });
      } else if (pending) {
        pendingSetupRef.current = null;
        if (shape.artUrl) {
          setHasGeneratedDesign(true);
          // No AI run here, so put the nutrition label on once the design is in
          const label = pendingNutritionRef.current;
          pendingNutritionRef.current = null;
          if (label) Promise.resolve(artReady).then(() => canvasRef.current?.setNutritionLabel(label));
        }
      }
    },
    [runFullGeneration, applyLoadedProject]
  );

  const handleGenerateArtwork = async (nextAttempt = 0, customEnhanced = "") => {
    await runFullGeneration({
      promptText: aiPrompt,
      styleChoice: aiStyle,
      colorChoice: aiColorChoice,
      nextAttempt,
      magic: useMagicPrompt,
      customEnhanced,
      logoUrl: userLogoUrl,
      productUrl: userProductUrl,
      lighting: userLighting,
    });
  };

  const handleAddVectorElement = async () => {
    const clean = vectorPrompt.trim();
    if (!clean) {
      setErrorMsg("Describe the vector element you want (e.g. gold ribbon seal).");
      return;
    }
    setErrorMsg(null);
    setVectorLoading(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({
          action: "vector",
          prompt: clean,
          style: aiStyle,
          colorChoice: aiColorChoice,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.svgText) {
        setErrorMsg(data?.error || "Could not create that vector element.");
        return;
      }
      await canvasRef.current?.addVectorSvg(data.svgText, `Vector: ${clean}`);
      setVectorPrompt("");
      setStatusMsg(`Added vector element (${data.provider})`);
    } catch {
      setErrorMsg("Could not create that vector element.");
    } finally {
      setVectorLoading(false);
    }
  };

  const handleRelightSelected = async () => {
    if (!userProductUrl && !selectedItem) return;
    const sourceUrl = userProductUrl;
    if (!sourceUrl) {
      setErrorMsg(
        "AI relighting works on your uploaded product photo. Use the Lighting sliders above for any image on the canvas."
      );
      return;
    }
    setErrorMsg(null);
    setRelighting(true);
    try {
      const res = await fetch("/api/relight", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await getSupabaseAuthHeaders()) },
        body: JSON.stringify({
          imageDataUrl: sourceUrl,
          style: aiStyle,
          lighting: "Studio Bright",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data?.error || "Could not match lighting right now.");
        return;
      }
      setUserProductUrl(data.imageUrl);
      await canvasRef.current?.replaceSelectedImage(data.imageUrl);
      setStatusMsg("Matched product lighting to box style");
    } catch {
      setErrorMsg("Could not match lighting right now.");
    } finally {
      setRelighting(false);
    }
  };

  const handleUseArtwork = () => {
    if (aiDesignPack) {
      canvasRef.current?.applyFullAIDesign(aiDesignPack);
      setStatusMsg("Applied full multi-layer AI design");
      return;
    }
    if (!aiPreviewUrl) return;
    canvasRef.current?.setArtworkBackground(aiPreviewUrl);
    setStatusMsg("Placed artwork inside die-cut lines");
  };

  const handleGetDieCut = async (e) => {
    e?.preventDefault?.();
    const sizeError = checkBoxSize(baseShape, sizeDims);
    if (sizeError) {
      setErrorMsg(sizeError);
      return;
    }
    const l = Number(sizeDims.length);
    const w = Number(sizeDims.width);
    const h = Number(sizeDims.height);

    // Shapes PackForge draws itself: make the die-cut right here, no server call
    const local = buildLocalDieCut(baseShape, sizeDims);
    if (local) {
      setErrorMsg(null);
      setDielineId(null);
      setSelectedShape(local.shape);
      setFlatDimensions(local.flatDimensions);
      setStatusMsg(`Die-cut ready: ${l}x${w}x${h} mm`);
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
        setErrorMsg(
          data?.error || "Could not get the die-cut shape. Please try again."
        );
        return;
      }

      setSelectedShape({
        id: `custom-${l}x${w}x${h}`,
        name: `Custom ${l}x${w}x${h} mm`,
        boxType: baseShape?.boxType,
        svgText: data.svgText,
        defaultSize: { length: l, width: w, height: h },
      });
      setDielineId(data.dielineId || null);
      setFlatDimensions(data.artworkDimensions || null);
      setStatusMsg(
        data.fromCache
          ? `Loaded ${l}x${w}x${h} mm (from cache)`
          : `Loaded ${l}x${w}x${h} mm (${data.mode} mode)`
      );
    } catch {
      setErrorMsg("Die-cut service is busy. Please try again.");
    } finally {
      setDieCutLoading(false);
    }
  };

  return (
    <div
      className={
        isEdit
          ? "fixed inset-0 overflow-hidden bg-bg text-ink"
          : "min-h-screen flex flex-col bg-bg text-ink"
      }
    >
      {/* Top Bar (AI Designer). Edit Mode uses floating cards instead. */}
      {!isEdit && (
      <header className="sticky top-0 z-30 w-full border-b border-primary/10 bg-white/85 backdrop-blur-xl px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/" aria-label="PackForge AI home" className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            <LogoMark />
            <span className="hidden md:inline text-base font-extrabold tracking-tight text-ink">PackForge</span>
          </Link>
          <span className="hidden md:inline h-6 w-px bg-primary/15" aria-hidden="true" />
          <input
            type="text"
            value={projectName}
            onChange={(e) => {
              setProjectName(e.target.value);
              setDirty(true);
              setStatusMsg("Unsaved changes");
            }}
            maxLength={60}
            aria-label="Project name"
            className="text-sm px-3 py-1.5 rounded-full bg-panel text-ink font-semibold border border-transparent hover:border-primary/20 focus:border-primary focus:bg-white focus:outline-none w-40 sm:w-56"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Link
            href="/create"
            className="hidden sm:inline-flex items-center gap-1 px-3.5 py-2 rounded-full text-sm font-semibold text-ink/70 hover:bg-panel hover:text-primary transition"
          >
            + New
          </Link>

          {/* Prompt-first AI Mode vs Full Edit Mode switch */}
          <div className="flex items-center bg-panel rounded-full p-1">
            <button
              type="button"
              onClick={() => setWorkspaceMode("ai")}
              aria-pressed={workspaceMode === "ai"}
              aria-label="Use AI Designer mode"
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                workspaceMode === "ai"
                  ? "bg-white text-primary shadow-sm"
                  : "text-ink/75 hover:text-primary"
              }`}
            >
              AI Designer
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode("edit")}
              aria-pressed={workspaceMode === "edit"}
              aria-label="Use Edit Mode"
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                workspaceMode === "edit"
                  ? "bg-white text-primary shadow-sm"
                  : "text-ink/75 hover:text-primary"
              }`}
            >
              Edit Mode
            </button>
          </div>

          <span aria-live="polite" className={`hidden xl:inline text-[11px] ${saving ? "text-accent" : statusMsg?.startsWith("Unsaved") ? "text-accent" : "text-ink/60"}`}>
            {saving ? "Saving project…" : statusMsg || "Ready to edit"}
          </span>
          <button
            type="button"
            onClick={handleOpenPreview}
            aria-label="Preview packaging design"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-primary/15 bg-white text-primary text-sm font-semibold hover:bg-primary/5 transition cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4l8-4.6zM4 7.4l8 4.6 8-4.6M12 12v9.2" /></svg>
            Preview 3D
          </button>
          <button
            type="button"
            onClick={handleOpenPoster}
            aria-label="Make a poster of this product"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-primary/15 bg-white text-primary text-sm font-semibold hover:bg-primary/5 transition cursor-pointer"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 17l3-4 2 2.5 2-3 3 4.5M8.5 8.5h.01" /></svg>
            Poster
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            aria-label="Export packaging design"
            className="pf-cta px-5 py-2 rounded-full text-sm font-bold cursor-pointer"
          >
            Export
          </button>
          <button
            type="button"
            onClick={handleSaveProject}
            disabled={saving}
            aria-label={saving ? "Saving project" : "Save project"}
            className="px-4 py-2 rounded-full bg-ink text-white text-sm font-semibold hover:bg-ink/85 disabled:opacity-60 transition cursor-pointer"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {user ? (
            <PlanBadge user={user} onLogout={handleLogout} compact />
          ) : (
            <Link href="/login" className="px-3 py-2 rounded-full text-ink/70 text-sm font-semibold hover:bg-panel hover:text-primary">Log in</Link>
          )}
        </div>
      </header>
      )}

      {/* Main Workspace: AI Designer (setup panel + canvas) or Edit Mode (big canvas + layers) */}
      <main
        className={
          isEdit
            ? "absolute inset-0"
            : "flex-1 w-full mx-auto p-3 sm:p-5 grid grid-cols-1 gap-5 items-start max-w-[1800px] lg:grid-cols-[360px_minmax(0,1fr)]"
        }
      >
        {/* LEFT PANEL: setup tools, only in AI Designer mode.
            Edit Mode hides it so the canvas gets the whole width. */}
        {workspaceMode === "ai" && (
        <aside className="order-2 lg:order-1 pf-card p-4 flex flex-col gap-5 lg:sticky lg:top-[76px] lg:max-h-[calc(100vh-92px)] lg:overflow-y-auto">
          {/* Two tabs so the panel is short: AI design, or box shape + size */}
          <div role="tablist" aria-label="Side panel" className="grid grid-cols-3 gap-1 rounded-full bg-panel p-1">
            {[
              ["ai", "AI design"],
              ["box", "Box & size"],
              ["nutrition", "Nutrition"],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={sideTab === id}
                onClick={() => setSideTab(id)}
                className={`rounded-full py-2 text-sm font-bold transition cursor-pointer ${
                  sideTab === id ? "bg-white text-primary shadow-sm" : "text-ink/60 hover:text-primary"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {sideTab === "nutrition" && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-primary">Nutrition label</h2>
                <p className="mt-1 text-sm text-ink/60">
                  For a real pack: add the nutrition facts and design how the label looks. It goes on the box as its own layer.
                </p>
              </div>
              {!nutrition ? (
                <button
                  type="button"
                  onClick={() => setNutrition(defaultNutrition())}
                  className="pf-cta w-full rounded-full px-5 py-3 text-sm font-bold cursor-pointer"
                >
                  Make a nutrition label
                </button>
              ) : (
                <>
                  <NutritionLabelForm compact value={nutrition} onChange={setNutrition} />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        pendingNutritionRef.current = null;
                        if (await canvasRef.current?.setNutritionLabel(nutrition)) {
                          setDirty(true);
                          setStatusMsg("Nutrition label placed on the box");
                        }
                      }}
                      className="pf-cta flex-1 rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer"
                    >
                      Put on box
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        canvasRef.current?.removeNutritionLabel();
                        pendingNutritionRef.current = null;
                        setNutrition(null);
                        setDirty(true);
                        setStatusMsg("Nutrition label removed");
                      }}
                      className="rounded-full px-4 py-2.5 text-sm font-semibold text-ink/70 hover:bg-panel cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {sideTab === "box" && (<>
          {/* Box shapes */}
          <div>
            <h2 className="text-base font-semibold text-primary mb-1">
              Pack shapes
            </h2>
            <p className="text-xs text-ink/70 mb-3">
              Click a shape to place its cut and fold lines.
            </p>

            {/* Boxes, then bottle / jar / can labels, then pouches and wrappers */}
            {SHAPE_GROUPS.map((group) => (
            <div key={group.id} className="mb-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50 mb-1.5">{group.label}</p>
            <div className="flex flex-col gap-2">
              {getShapesInGroup(group.id).map((shape) => {
                const isSelected = baseShape?.id === shape.id;
                return (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => {
                      setDielineId(null);
                      setFlatDimensions(shape.flatDimensions || null);
                      setSelectedShape(shape);
                      setBaseShape(shape);
                      if (shape.defaultSize) setSizeDims(shape.defaultSize);
                    }}
                    aria-pressed={isSelected}
                    className="pf-option w-full text-left p-2.5 rounded-2xl flex items-center gap-3"
                  >
                    <div className="w-14 h-12 rounded-xl bg-panel flex items-center justify-center p-1 shrink-0">
                      <ShapeThumb src={shape.svgUrl} className="w-full h-full" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-primary truncate">
                        {shape.name}
                      </div>
                      <div className="text-xs text-ink/65 truncate">
                        {shape.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            </div>
            ))}

            <div className="mb-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink/50 mb-1.5">Upload a die-cut</p>
              <UploadDieCut
                compact
                selectedId={selectedShape?.id}
                onError={setErrorMsg}
                onSelect={(shape) => {
                  const s = shape || BOX_SHAPES[0];
                  setDielineId(null);
                  setFlatDimensions(s.flatDimensions || null);
                  setSelectedShape(s);
                  setBaseShape(s);
                  setSizeDims(s.size || s.defaultSize);
                }}
              />
            </div>
          </div>

          {/* Box size (custom mm): sliders + exact mm + live 3D box */}
          <form
            onSubmit={handleGetDieCut}
            className="border-t border-primary/10 pt-4 space-y-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-primary">
                Box size (mm)
              </h2>
              <span className="text-[11px] text-ink/60">Drag or type exact mm</span>
            </div>

            <BoxSizeDesigner
              shape={baseShape}
              value={sizeDims}
              onChange={setSizeDims}
              compact
              boxSize={300}
            />

            <button
              type="submit"
              disabled={dieCutLoading}
              className="pf-press w-full py-2.5 px-4 rounded-[12px] bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 cursor-pointer disabled:cursor-wait"
            >
              {dieCutLoading && (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              {dieCutLoading ? "Getting die-cut..." : "Use this size"}
            </button>
          </form>
          </>)}

          {/* AI Full Box Generator */}
          {sideTab === "ai" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-primary">
                AI Full Box Design
              </h2>
              <span className="text-[11px] text-ink/60">
                {aiPrompt.length}/400
              </span>
            </div>

            <div className="relative">
              <textarea
                rows={3}
                maxLength={400}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Describe your product box (e.g. Golden butter biscuit box for Mama's Bakery with chocolate chips)"
                className="block w-full rounded-[12px] border border-primary/20 bg-white pl-3 pr-10 py-2 text-xs text-ink placeholder:text-ink/45 focus:outline-none focus:border-primary resize-none"
              />
              <VoiceButton size="sm" value={aiPrompt} maxLength={400} onText={setAiPrompt} className="absolute bottom-1.5 right-1.5" />
            </div>

            {/* Optional Logo & Product Upload right inside AI Designer */}
            <div className="grid grid-cols-2 gap-2">
              <input
                ref={userLogoInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                onChange={aiLogoInput.fromInput}
                className="hidden"
              />
              <ImageDropZone
                take={aiLogoInput.take}
                onError={setErrorMsg}
                what="logo"
                dropLabel="Drop logo"
                overlayClassName="rounded-[10px] text-[11px]"
              >
              <button
                type="button"
                onClick={() =>
                  userLogoUrl ? setUserLogoUrl(null) : userLogoInputRef.current?.click()
                }
                title="Click to pick a file, drag a file here, or point here and press Ctrl+V"
                className={`w-full py-1.5 px-2 rounded-[10px] text-[11px] font-semibold border cursor-pointer truncate ${
                  userLogoUrl
                    ? "bg-primary/10 border-primary text-primary"
                    : "bg-white border-primary/15 text-ink/80 hover:border-primary"
                }`}
              >
                {userLogoUrl ? "Logo Ready (Clear)" : "+ Your Logo"}
              </button>
              </ImageDropZone>

              <input
                ref={userProductInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={aiProductInput.fromInput}
                className="hidden"
              />
              <ImageDropZone
                take={aiProductInput.take}
                onError={setErrorMsg}
                what="product photo"
                dropLabel="Drop product photo"
                overlayClassName="rounded-[10px] text-[11px]"
              >
              <button
                type="button"
                onClick={() =>
                  userProductUrl ? setUserProductUrl(null) : userProductInputRef.current?.click()
                }
                title="Click to pick a file, drag a file here, or point here and press Ctrl+V"
                className={`w-full py-1.5 px-2 rounded-[10px] text-[11px] font-semibold border cursor-pointer truncate ${
                  userProductUrl
                    ? "bg-primary/10 border-primary text-primary"
                    : "bg-white border-primary/15 text-ink/80 hover:border-primary"
                }`}
              >
                {userProductUrl ? "Product Ready (Clear)" : "+ Product Photo"}
              </button>
              </ImageDropZone>
            </div>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => handleGenerateArtwork(0)}
              className="pf-cta w-full py-3 px-4 rounded-full text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:cursor-wait"
            >
              {aiLoading && (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              {aiLoading ? "Designing options..." : hasGeneratedDesign ? "Generate again" : "Generate design"}
            </button>

            {/* Shown as soon as an AI result exists, so closing "Choose your front"
                early never strands a paid AI design */}
            {(hasGeneratedDesign || aiDesignPack) && (
              <div className="space-y-1.5">
                <div className="bg-white rounded-[12px] p-2.5 border border-primary/15 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={aiLoading || !aiDesignPack}
                    onClick={async () => {
                      setChooseFrontOpen(true);
                      if (frontOptions.length === 0 && aiDesignPack) {
                        await buildFrontOptionsBatch(
                          aiDesignPack,
                          pendingUserAssets,
                          aiDesignPack.seed || makeSeed(),
                          []
                        );
                      }
                    }}
                    className="py-1.5 px-2 rounded-[12px] bg-panel text-primary text-xs font-semibold hover:bg-primary/10 cursor-pointer disabled:opacity-50"
                  >
                    {hasGeneratedDesign ? "Switch front" : "Choose front"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode("edit")}
                    className="py-1.5 px-2 rounded-[12px] bg-primary text-white text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Edit layers →
                  </button>
                </div>
                {aiColorInfo && (
                  <p className="text-[11px] text-ink/75 px-1">
                    Color: <strong className="text-ink">{aiColorInfo.label}</strong>{" "}
                    {aiColorInfo.sourceLabel}
                  </p>
                )}
              </div>
            )}
            <details className="group rounded-[12px] border border-primary/10 bg-white/70 open:bg-white">
              <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 text-xs font-semibold text-ink/75 hover:text-primary">
                <span>More options <span className="font-normal text-ink/50">· style, colour, samples</span></span>
                <svg viewBox="0 0 24 24" className="h-4 w-4 transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
              </summary>
              <div className="space-y-3 border-t border-primary/10 px-3 pb-3 pt-3">
            <SamplePicker compact kind="logo" take={aiLogoInput.take} onError={setErrorMsg} />
            <SamplePicker
              compact
              kind="product"
              take={aiProductInput.take}
              onError={setErrorMsg}
              onAiMakes={() => setUserProductUrl(null)}
              aiSelected={!userProductUrl}
            />
            <button
              type="button"
              onClick={() => setPhotoStudioOpen(true)}
              className="w-full py-1.5 px-2 rounded-[10px] text-[11px] font-semibold border border-primary/15 bg-white text-primary hover:border-primary cursor-pointer"
              title="Remove the background, match the box light and try other angles"
            >
              Product photo studio: clean, relight, angles
            </button>

            {/* Magic Prompt toggle + View AI Prompt */}
            <div className="bg-white rounded-[12px] p-2.5 border border-primary/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-primary">
                  Magic Prompt: {useMagicPrompt ? "ON" : "OFF"}
                </span>
                <div className="flex items-center gap-1.5">
                  {enhancedPrompt && (
                    <button
                      type="button"
                      onClick={() => setShowEnhancedPrompt((v) => !v)}
                      className="text-[11px] text-primary underline cursor-pointer"
                    >
                      {showEnhancedPrompt ? "Hide AI prompt" : "View AI prompt"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setUseMagicPrompt((v) => !v)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                      useMagicPrompt
                        ? "bg-primary text-white border-primary"
                        : "bg-panel text-ink border-primary/20"
                    }`}
                  >
                    {useMagicPrompt ? "Stop Magic" : "Use Magic"}
                  </button>
                </div>
              </div>
              <p className="text-[10px] text-ink/65 leading-snug">
                {useMagicPrompt
                  ? "Short prompts are expanded into a full creative brief so the box looks pro."
                  : "Using your exact prompt words without extra expansion."}
              </p>

              {showEnhancedPrompt && enhancedPrompt && (
                <div className="space-y-1.5 pt-1 border-t border-primary/10">
                  <div className="relative">
                    <textarea
                      rows={3}
                      value={enhancedPrompt}
                      onChange={(e) => setEnhancedPrompt(e.target.value)}
                      className="block w-full rounded-lg border border-primary/20 bg-bg pl-2 pr-10 py-1.5 text-[11px] text-ink resize-none focus:outline-none focus:border-primary"
                    />
                    <VoiceButton size="sm" value={enhancedPrompt} onText={setEnhancedPrompt} className="absolute bottom-1.5 right-1.5" />
                  </div>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => handleGenerateArtwork(aiAttempt + 1, enhancedPrompt)}
                    className="w-full py-1 rounded-lg bg-primary text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Re-run with this exact AI brief
                  </button>
                </div>
              )}
            </div>

            {/* 5 style buttons */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-primary">Style &amp; Fonts</div>
              <div className="flex flex-wrap gap-1.5">
                {AI_STYLES.map((style) => {
                  const active = aiStyle === style;
                  return (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setAiStyle(style)}
                      className={`px-2.5 py-1 rounded-[12px] text-xs font-medium border transition cursor-pointer ${
                        active
                          ? "bg-primary text-white border-primary"
                          : "bg-white text-ink/80 border-primary/15 hover:border-primary"
                      }`}
                    >
                      {style}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Main color round swatches */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-primary">Main color</span>
                <span className="text-ink/70">
                  {aiColorChoice === "auto"
                    ? "Auto"
                    : PALETTES.find((p) => p.id === aiColorChoice)?.label || aiColorChoice}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAiColorChoice("auto")}
                  title="Auto (from prompt, AI, or style)"
                  aria-label="Auto color"
                  className={`h-6 px-2 rounded-full text-[10px] font-semibold border transition cursor-pointer ${
                    aiColorChoice === "auto"
                      ? "bg-primary text-white border-primary ring-2 ring-primary/30"
                      : "bg-white text-ink/80 border-primary/20 hover:border-primary"
                  }`}
                >
                  Auto
                </button>
                {PALETTES.map((p) => {
                  const active = aiColorChoice === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setAiColorChoice(p.id)}
                      title={p.label}
                      aria-label={p.label}
                      aria-pressed={active}
                      className={`w-6 h-6 rounded-full border transition cursor-pointer relative flex items-center justify-center ${
                        active
                          ? "ring-2 ring-offset-1 ring-primary border-white scale-110"
                          : "border-black/20 hover:scale-105"
                      }`}
                      style={{ backgroundColor: p.colors.dominant }}
                    >
                      <span
                        className="w-2 h-2 rounded-full border border-white/60"
                        style={{ backgroundColor: p.colors.accent }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
              </div>
            </details>
          </div>
          )}

        </aside>
        )}

        {/* CENTER: Canvas + Zoom & Undo/Redo controls */}
        <section
          className={
            isEdit
              ? "absolute inset-0"
              : "relative order-1 lg:order-2 flex flex-col items-center gap-3 min-w-0"
          }
        >
          {/* Toolbar: Photoshop Tools (Select / Hand / Zoom) + Undo/Redo + Zoom (AI Designer only) */}
          {!isEdit && (
          <div className="w-full flex flex-wrap items-center justify-between gap-2 pf-card !rounded-full px-3 py-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Select / Hand / Zoom tools */}
              <div className="flex items-center bg-white rounded-[10px] p-0.5 border border-primary/15 mr-1">
                <button
                  type="button"
                  onClick={() => setToolMode("select")}
                  title="Select & Move (V)"
                  aria-label="Select and move tool"
                  aria-pressed={toolMode === "select"}
                  className={`px-2.5 py-1 rounded-[8px] text-xs font-semibold transition cursor-pointer ${
                    toolMode === "select"
                      ? "bg-primary text-white"
                      : "text-ink/80 hover:text-primary"
                  }`}
                >
                  Select
                </button>
                <button
                  type="button"
                  onClick={() => setToolMode("hand")}
                  title="Hand / Pan Tool (H or hold Spacebar)"
                  aria-label="Pan canvas tool"
                  aria-pressed={toolMode === "hand"}
                  className={`px-2.5 py-1 rounded-[8px] text-xs font-semibold transition cursor-pointer ${
                    toolMode === "hand"
                      ? "bg-primary text-white"
                      : "text-ink/80 hover:text-primary"
                  }`}
                >
                  Hand
                </button>
                <button
                  type="button"
                  onClick={() => setToolMode("zoom")}
                  title="Zoom Tool (Z — click to zoom in, Alt+click to zoom out)"
                  aria-label="Zoom canvas tool"
                  aria-pressed={toolMode === "zoom"}
                  className={`px-2.5 py-1 rounded-[8px] text-xs font-semibold transition cursor-pointer ${
                    toolMode === "zoom"
                      ? "bg-primary text-white"
                      : "text-ink/80 hover:text-primary"
                  }`}
                >
                  Zoom
                </button>
              </div>

              <button
                type="button"
                onClick={() => canvasRef.current?.undo()}
                disabled={!historyState.canUndo}
                title="Undo (Ctrl+Z)"
                aria-label="Undo (Ctrl+Z)"
                className="px-2.5 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary hover:bg-primary hover:text-white disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-primary transition cursor-pointer disabled:cursor-not-allowed"
              >
                ↶ Undo
              </button>
              <button
                type="button"
                onClick={() => canvasRef.current?.redo()}
                disabled={!historyState.canRedo}
                title="Redo (Ctrl+Y or Ctrl+Shift+Z)"
                aria-label="Redo (Ctrl+Y)"
                className="px-2.5 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary hover:bg-primary hover:text-white disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-primary transition cursor-pointer disabled:cursor-not-allowed"
              >
                Redo ↷
              </button>
              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showGuides}
                  onChange={(e) => setShowGuides(e.target.checked)}
                  className="accent-primary cursor-pointer"
                />
                Show guides
              </label>
              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showTexture}
                  onChange={(e) => setShowTexture(e.target.checked)}
                  className="accent-primary cursor-pointer"
                />
                Texture
              </label>
              <span aria-live="polite" className="hidden 2xl:inline text-xs text-ink/70 ml-1 truncate max-w-[160px]">
                {statusMsg || "Ready"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleZoomOut}
                className="px-3 py-1.5 rounded-[12px] bg-white border border-primary/15 text-sm font-semibold text-primary hover:bg-primary hover:text-white transition cursor-pointer"
                aria-label="Zoom out"
                title="Zoom out (Ctrl + -)"
              >
                -
              </button>
              <span className="text-xs font-semibold text-ink/80 min-w-[44px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                className="px-3 py-1.5 rounded-[12px] bg-white border border-primary/15 text-sm font-semibold text-primary hover:bg-primary hover:text-white transition cursor-pointer"
                aria-label="Zoom in"
                title="Zoom in (Ctrl + =)"
              >
                +
              </button>
              <button
                type="button"
                onClick={handleZoomFit}
                title="Fit the whole box on screen (Ctrl+0)"
                className="px-3 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs sm:text-sm font-semibold text-primary hover:bg-primary hover:text-white transition cursor-pointer"
              >
                Fit
              </button>
            </div>
          </div>
          )}

          {!isEdit && projectLoadFailed && (
            <div role="alert" className="flex w-full flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/30 bg-error/10 px-4 py-2.5 text-sm text-error">
              <span>
                Could not open that project. It may belong to another account, or you may need to log in.
              </span>
              <span className="flex shrink-0 gap-2">
                <Link href="/projects" className="font-semibold underline">My projects</Link>
                {!user && <Link href="/login" className="font-semibold underline">Log in</Link>}
                <button type="button" onClick={() => setProjectLoadFailed(false)} className="font-semibold underline cursor-pointer">Start a new design here</button>
              </span>
            </div>
          )}

          {!isEdit && errorMsg && (
            <div role="alert" className="flex w-full items-start justify-between gap-3 rounded-[12px] border border-error/30 bg-error/10 px-4 py-2.5 text-sm text-error">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label="Dismiss error">Dismiss</button>
            </div>
          )}

          {/* While the AI works: a light traces the die-cut, with status text */}
          {!isEdit && <GeneratingOverlay shape={selectedShape} active={aiLoading} />}

          {/* Fabric.js Canvas */}
          <EditorCanvas
            ref={canvasRef}
            selectedShape={selectedShape}
            zoom={zoom}
            toolMode={toolMode}
            showGuides={showGuides}
            showTexture={showTexture}
            flatDimensions={flatDimensions}
            fullscreen={isEdit}
            viewInsets={isEdit ? editInsets : null}
            onZoomChange={setZoom}
            onShapeLoaded={handleShapeLoaded}
            onError={setErrorMsg}
            onLayersChange={setLayers}
            onSelectionChange={setSelectedItem}
            onHistoryChange={setHistoryState}
            onBoxBgChange={setBgColor}
          />

          {/* Legend + Flat size info (AI Designer; Edit Mode shows it in a floating card) */}
          {!isEdit && (
          <div className="w-full flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-5 text-xs text-ink/70">
              <span className="flex items-center gap-2">
                <span className="inline-block w-5 border-t-2 border-ink" />
                Solid dark line = Cut line
              </span>
              <span className="flex items-center gap-2">
                <span className="inline-block w-5 border-t-2 border-dashed border-primary" />
                Dashed green line = Fold line
              </span>
            </div>

            {flatDimensions && (
              <div className="px-3 py-1.5 rounded-[12px] bg-panel border border-primary/15 text-xs font-semibold text-primary">
                Flat size: {flatDimensions.width} x {flatDimensions.height}{" "}
                {flatDimensions.unit || "mm"}
              </div>
            )}

          </div>
          )}
        </section>

        {/* RIGHT: Properties + Layers as a floating card (Edit Mode) */}
        {isEdit && (!isSmallScreen || panelOpen) && (
          <div
            className={
              isSmallScreen
                ? "absolute left-2 right-2 bottom-[68px] h-[45vh] z-30"
                : "absolute top-[68px] right-3 bottom-3 w-[290px] z-20"
            }
          >
          {isSmallScreen && (
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="absolute -top-3 right-3 z-10 rounded-full border border-primary/15 bg-white px-3 py-1 text-xs font-semibold text-primary shadow-sm"
            >
              Close panel
            </button>
          )}
          <LayersPanel
            floating
            layers={layers}
            selectedItem={selectedItem}
            onUpdateProp={(prop, val) =>
              canvasRef.current?.updateSelectedProp(prop, val)
            }
            onApplyEffects={(effects) =>
              canvasRef.current?.applyEffects(effects)
            }
            onMergeImage={(settings) => {
              canvasRef.current?.mergeImageIntoDesign(settings);
              setDirty(true);
            }}
            onApplyStyle={(style) => {
              canvasRef.current?.applyStyle(style);
              setDirty(true);
            }}
            onApplyLighting={(lighting) =>
              canvasRef.current?.applyImageLighting(lighting)
            }
            onRelightImage={handleRelightSelected}
            relighting={relighting}
            onDeleteSelected={() => canvasRef.current?.deleteSelected()}
            onSelectLayer={(id) => canvasRef.current?.selectLayer(id)}
            onToggleLock={(id) => canvasRef.current?.toggleLockLayer(id)}
            onToggleVisible={(id) => canvasRef.current?.toggleVisibleLayer(id)}
            onMoveLayer={(id, dir) => canvasRef.current?.moveLayer(id, dir)}
            onDeleteLayer={(id) => canvasRef.current?.deleteLayer(id)}
          />
          </div>
        )}
      </main>

      {isEdit && (
        <EditModeOverlay
          projectName={projectName}
          onProjectName={(v) => {
            setProjectName(v);
            setDirty(true);
            setStatusMsg("Unsaved changes");
          }}
          statusText={saving ? "Saving project…" : statusMsg || "Ready to edit"}
          onAiMode={() => setWorkspaceMode("ai")}
          onPreview={handleOpenPreview}
          onPoster={handleOpenPoster}
          onExport={() => setExportOpen(true)}
          onSave={handleSaveProject}
          saving={saving}
          user={user}
          onLogout={handleLogout}
          toolMode={toolMode}
          setToolMode={setToolMode}
          historyState={historyState}
          onUndo={() => canvasRef.current?.undo()}
          onRedo={() => canvasRef.current?.redo()}
          showGuides={showGuides}
          setShowGuides={setShowGuides}
          showTexture={showTexture}
          setShowTexture={setShowTexture}
          onAddText={() => {
            setErrorMsg(null);
            canvasRef.current?.addText();
            setStatusMsg("Added text (double-click to edit)");
          }}
          onAddLogo={() => fileInputRef.current?.click()}
          onAddProduct={() => setPhotoStudioOpen(true)}
          onNutrition={() => {
            setWorkspaceMode("ai");
            setSideTab("nutrition");
          }}
          onBoxLighting={(spec) => {
            canvasRef.current?.setBoxLighting(spec);
            setDirty(true);
          }}
          getBoxLighting={() => canvasRef.current?.getBoxLighting()}
          getSceneLighting={() => canvasRef.current?.getSceneLighting() || null}
          onSceneLighting={(l) => {
            canvasRef.current?.setSceneLighting(l);
            setDirty(true);
          }}
          bgColor={bgColor}
          onBgColor={handleBackgroundChange}
          vectorOpen={vectorOpen}
          setVectorOpen={setVectorOpen}
          vectorPrompt={vectorPrompt}
          setVectorPrompt={setVectorPrompt}
          vectorLoading={vectorLoading}
          onAddVector={handleAddVectorElement}
          zoom={zoom}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onZoomFit={handleZoomFit}
          flatDimensions={flatDimensions}
          show3D={show3D}
          setShow3D={setShow3D}
          isSmallScreen={isSmallScreen}
          panelOpen={panelOpen}
          onTogglePanel={() => setPanelOpen((open) => !open)}
          boxFaces={boxFaces}
          shape={selectedShape}
          boxType={selectedShape?.boxType || baseShape?.boxType}
          errorMsg={errorMsg}
          onDismissError={() => setErrorMsg(null)}
        />
      )}

      {/* Logo file picker (used by Edit Mode "Logo" tool) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
        onChange={handleLogoUpload}
        className="hidden"
      />

      <PreviewModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        flatImageUrl={previewFlatUrl}
        boxImageUrl={previewBoxUrl}
        dielineId={dielineId}
        faces={boxFaces}
        boxType={selectedShape?.boxType || baseShape?.boxType}
        shape={selectedShape}
        projectName={projectName || selectedShape?.name || "PackForge Box"}
      />

      <ChooseFrontModal
        isOpen={chooseFrontOpen}
        options={frontOptions}
        rendering={frontOptionsLoading}
        aiLoading={aiLoading}
        frontAspect={frontAspect}
        onUseFront={handleUseFront}
        onMoreOptions={handleMoreFrontOptions}
        onNewArtwork={() => handleGenerateArtwork(aiAttempt + 1)}
        onClose={() => setChooseFrontOpen(false)}
      />

      {posterOpen && (
        <PosterStudio
          onClose={handleClosePoster}
          faces={posterFaces}
          shape={selectedShape}
          boxType={selectedShape?.boxType || baseShape?.boxType}
          defaultStyle={aiStyle}
          plan={aiDesignPack?.plan || null}
          projectName={projectName}
          onUseInPost={handleUseInPost}
        />
      )}

      {photoStudioOpen && (
        <ProductPhotoStudio
          initialPhoto={userProductUrl}
          getLighting={() => ({
            scene: canvasRef.current?.getSceneLighting?.() || null,
            box: canvasRef.current?.getBoxLighting?.() || null,
          })}
          onClose={() => setPhotoStudioOpen(false)}
          onPlace={async (url, { merge }) => {
            setPhotoStudioOpen(false);
            setUserProductUrl(url);
            const replaced = await canvasRef.current?.addProductPhoto(url, "Your product", { merge });
            setDirty(true);
            setStatusMsg(
              replaced
                ? "Your product replaced the sample picture"
                : merge
                ? "Placed and blended your product"
                : "Placed your product"
            );
          }}
        />
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        onGetExportDataUrl={(includeDieCut, multiplier = 3) =>
          canvasRef.current?.exportDataURL(includeDieCut, multiplier)
        }
        onGetExportSvg={(includeDieCut, forPdf) =>
          canvasRef.current?.exportVectorSVG(includeDieCut, forPdf)
        }
        onGetDieCutSvg={() => canvasRef.current?.exportDieCutVectorSVG()}
        onGetDesignColors={() => canvasRef.current?.getDesignColors?.() || []}
        onRunPreflight={() => canvasRef.current?.runPreflight()}
        onSelectIssueLayer={(layerId) => {
          setExportOpen(false);
          setWorkspaceMode("edit");
          if (layerId) canvasRef.current?.selectLayer(layerId);
        }}
        flatDimensions={flatDimensions}
        projectName={projectName || selectedShape?.name || "packforge-design"}
      />
    </div>
  );
}
