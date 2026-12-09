"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import LayersPanel from "./LayersPanel";
import PreviewModal from "./PreviewModal";
import ExportModal from "./ExportModal";
import ChooseFrontModal from "./ChooseFrontModal";
import { PALETTES } from "../lib/palettes";
import { getFontPairing } from "../lib/fonts";
import { mulberry32, makeSeed } from "../lib/random";
import {
  chooseThreeFrontSpecs,
  FRONT_ARCHETYPE_LABELS,
} from "../lib/layouts/chooseLayoutSpec";
import { renderFrontOnly } from "../lib/layouts/front";
import { getSupabaseAuthHeaders, getSupabaseBrowserClient } from "../lib/supabase/browser";

// Load Fabric.js canvas only in the browser (never on the server)
const EditorCanvas = dynamic(() => import("./EditorCanvas"), {
  ssr: false,
  loading: () => (
    <div className="w-full max-w-[800px] h-[400px] sm:h-[600px] rounded-[12px] bg-panel border border-primary/15 flex items-center justify-center text-sm text-ink/70">
      Loading canvas...
    </div>
  ),
});

// Built-in box shapes from public/templates/ (real API die-cut + 2 rough demo shapes)
const BOX_SHAPES = [
  {
    id: "tuck-top-box",
    name: "Tuck-Top Box (real die-cut)",
    subtitle: "100 x 50 x 150 mm • Engineered flaps",
    svgUrl: "/templates/tuck-top-api.svg",
    flatDimensions: { width: 313, height: 250, unit: "mm" },
  },
  {
    id: "sleeve-box",
    name: "Sleeve Box",
    subtitle: "Rough demo shape",
    svgUrl: "/templates/sleeve-box.svg",
    flatDimensions: { width: 290, height: 150, unit: "mm" },
  },
  {
    id: "flat-pouch",
    name: "Flat Pouch",
    subtitle: "Rough demo shape",
    svgUrl: "/templates/flat-pouch.svg",
    flatDimensions: { width: 180, height: 220, unit: "mm" },
  },
];

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/svg+xml"];
const AI_STYLES = ["Modern", "Festive", "Minimal", "Kids", "Premium"];

export default function EditorWorkspace() {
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
  const userLogoInputRef = useRef(null);
  const userProductInputRef = useRef(null);
  const pendingSetupRef = useRef(null);

  // Custom box size (die-cut by size) state
  const [boxLength, setBoxLength] = useState("100");
  const [boxWidth, setBoxWidth] = useState("50");
  const [boxHeight, setBoxHeight] = useState("150");
  const [dieCutLoading, setDieCutLoading] = useState(false);
  const [dielineId, setDielineId] = useState(null);
  const [flatDimensions, setFlatDimensions] = useState(
    BOX_SHAPES[0].flatDimensions
  );

  // Preview, Export & Choose Your Front modals
  const [previewOpen, setPreviewOpen] = useState(false);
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
  const [saving, setSaving] = useState(false);
  const [savedProjectId, setSavedProjectId] = useState(null);
  const pendingProjectRef = useRef(null);

  const applyLoadedProject = useCallback((project) => {
    const snapshot = project?.canvas_json?.fabric || project?.canvas_json;
    if (!snapshot) return false;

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
          setStatusMsg(`Loaded saved project: ${project.name}`);
        }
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
      setStatusMsg(`Loaded saved project: ${project.name}`);
    });
    return true;
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setUser(data.session?.user || null);
    });

    const projectId = new URLSearchParams(window.location.search).get("project");
    if (projectId) {
      supabase
        .from("projects")
        .select("id,name,canvas_json")
        .eq("id", projectId)
        .single()
        .then(({ data, error }) => {
          if (!active) return;
          if (error || !data) {
            setErrorMsg("Could not load that project.");
            return;
          }
          setSavedProjectId(data.id);
          if (!applyLoadedProject(data)) pendingProjectRef.current = data;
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
        ...(projectJson ? { projectJson } : {}),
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
    setStatusMsg("Project saved just now");
  };

  const handleLogout = async () => {
    await getSupabaseBrowserClient()?.auth.signOut();
    setUser(null);
    setStatusMsg("Logged out");
  };

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(Number((prev + 0.2).toFixed(2)), 4));
  };

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(Number((prev - 0.2).toFixed(2)), 0.4));
  };

  const handleZoomFit = () => {
    setZoom(1);
    canvasRef.current?.resetView();
  };

  // Keyboard shortcuts V (Select), H (Hand), Z (Zoom)
  useEffect(() => {
    const onKey = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      const k = e.key.toLowerCase();
      if (k === "v") setToolMode("select");
      if (k === "h") setToolMode("hand");
      if (k === "z") setToolMode("zoom");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleOpenPreview = () => {
    const flatUrl = canvasRef.current?.exportDataURL(true, 1.5);
    const boxUrl = canvasRef.current?.exportDataURL(false, 1.5);
    setPreviewFlatUrl(flatUrl || null);
    setPreviewBoxUrl(boxUrl || null);
    setPreviewOpen(true);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    // Reset input so user can re-upload the same file if needed
    e.target.value = "";
    if (!file) return;

    const ext = file.name.split(".").pop()?.toLowerCase();
    const validExt = ["png", "jpg", "jpeg", "svg"].includes(ext);

    if (!ALLOWED_TYPES.includes(file.type) && !validExt) {
      setErrorMsg("Please choose a PNG, JPG, or SVG file for your logo.");
      return;
    }

    if (file.size > MAX_LOGO_BYTES) {
      setErrorMsg("That file is too big. Please pick a logo under 2 MB.");
      return;
    }

    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        canvasRef.current?.addLogo(reader.result, file.name);
        setStatusMsg(`Added logo: ${file.name}`);
      }
    };
    reader.onerror = () => {
      setErrorMsg("Could not read that file. Please try another logo.");
    };
    reader.readAsDataURL(file);
  };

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
      if (setup.flatDimensions) setFlatDimensions(setup.flatDimensions);

      pendingSetupRef.current = setup;
      if (setup.selectedShape) {
        setSelectedShape(setup.selectedShape);
      }
    } catch {
      // Ignore invalid setup payload
    }
  }, []);

  const handleShapeLoaded = useCallback(
    (shape) => {
      setStatusMsg(`Loaded ${shape.name}`);
      if (pendingProjectRef.current) {
        const project = pendingProjectRef.current;
        pendingProjectRef.current = null;
        applyLoadedProject(project);
      }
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
    e.preventDefault();
    const l = Number(boxLength);
    const w = Number(boxWidth);
    const h = Number(boxHeight);

    if (
      !Number.isFinite(l) ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      l < 20 ||
      l > 500 ||
      w < 20 ||
      w > 500 ||
      h < 20 ||
      h > 500
    ) {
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
        setErrorMsg(
          data?.error || "Could not get the die-cut shape. Please try again."
        );
        return;
      }

      setSelectedShape({
        id: `custom-${l}x${w}x${h}`,
        name: `Custom ${l}x${w}x${h} mm`,
        svgText: data.svgText,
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
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      {/* Top Bar */}
      <header className="w-full border-b border-primary/15 bg-white/90 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="text-lg sm:text-xl font-bold text-primary tracking-tight"
            style={{ fontFamily: "var(--font-poppins)" }}
          >
            PackForge AI
          </Link>
          <input
            type="text"
            value={projectName}
            onChange={(e) => {
              setProjectName(e.target.value);
              setStatusMsg("Unsaved changes");
            }}
            maxLength={60}
            aria-label="Project name"
            className="text-xs sm:text-sm px-3 py-1 rounded-[12px] bg-panel text-ink/90 font-medium border border-transparent focus:border-primary focus:bg-white focus:outline-none w-36 sm:w-48"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Link
            href="/create"
            className="hidden sm:inline-block px-3 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary hover:border-primary transition"
          >
            New Setup
          </Link>

          {/* Prompt-first AI Mode vs Full Edit Mode switch */}
          <div className="flex items-center bg-panel rounded-[12px] p-1 border border-primary/10">
            <button
              type="button"
              onClick={() => setWorkspaceMode("ai")}
              aria-pressed={workspaceMode === "ai"}
              aria-label="Use AI Designer mode"
              className={`px-3 py-1 rounded-[10px] text-xs font-semibold transition cursor-pointer ${
                workspaceMode === "ai"
                  ? "bg-primary text-white shadow-sm"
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
              className={`px-3 py-1 rounded-[10px] text-xs font-semibold transition cursor-pointer ${
                workspaceMode === "edit"
                  ? "bg-primary text-white shadow-sm"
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
            className="px-4 py-2 rounded-[12px] bg-panel text-primary text-sm font-semibold hover:bg-primary hover:text-white transition cursor-pointer"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            aria-label="Export packaging design"
            className="px-4 py-2 rounded-[12px] bg-accent text-white text-sm font-semibold hover:opacity-90 transition cursor-pointer"
          >
            Export
          </button>
          <button
            type="button"
            onClick={handleSaveProject}
            disabled={saving}
            aria-label={saving ? "Saving project" : "Save project"}
            className="px-4 py-2 rounded-[12px] bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition cursor-pointer"
          >
            {saving ? "Saving…" : "Save project"}
          </button>
          {user ? (
            <>
              <Link href="/projects" className="px-3 py-2 rounded-[12px] bg-panel text-primary text-sm font-semibold">Projects</Link>
              <button type="button" onClick={handleLogout} className="px-3 py-2 rounded-[12px] bg-white border border-primary/15 text-primary text-sm font-semibold">Log out</button>
            </>
          ) : (
            <Link href="/login" className="px-3 py-2 rounded-[12px] bg-white border border-primary/15 text-primary text-sm font-semibold">Log in</Link>
          )}
        </div>
      </header>

      {/* Main Workspace: AI Designer (2 cols) or Full Edit Mode (3 cols) */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT PANEL */}
        <aside
          className={`${
            workspaceMode === "ai" ? "lg:col-span-4" : "lg:col-span-3"
          } order-2 lg:order-1 bg-panel rounded-[12px] p-4 shadow-sm border border-primary/10 space-y-5`}
        >
          {/* Box shapes */}
          <div>
            <h2 className="text-base font-semibold text-primary mb-1">
              Box shapes
            </h2>
            <p className="text-xs text-ink/70 mb-3">
              Click a shape to place its cut and fold lines.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5">
              {BOX_SHAPES.map((shape) => {
                const isSelected = selectedShape?.id === shape.id;
                return (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => {
                      setDielineId(null);
                      setFlatDimensions(shape.flatDimensions || null);
                      setSelectedShape(shape);
                    }}
                    className={`w-full text-left p-2.5 rounded-[12px] border transition flex items-center gap-3 cursor-pointer ${
                      isSelected
                        ? "bg-white border-primary ring-2 ring-primary/20 shadow-sm"
                        : "bg-white/80 border-primary/10 hover:border-primary/40"
                    }`}
                  >
                    <div className="w-14 h-12 rounded-lg bg-bg border border-primary/10 flex items-center justify-center p-1 shrink-0">
                      <img
                        src={shape.svgUrl}
                        alt={shape.name}
                        className="max-w-full max-h-full object-contain"
                      />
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

          {/* Box size (custom mm) */}
          <form
            onSubmit={handleGetDieCut}
            className="border-t border-primary/10 pt-4 space-y-2.5"
          >
            <h2 className="text-base font-semibold text-primary">
              Box size (mm)
            </h2>
            <p className="text-[11px] text-ink/65">
              Enter 20 to 500 mm for each side.
            </p>

            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] text-ink/75">
                Length
                <input
                  type="number"
                  min={20}
                  max={500}
                  value={boxLength}
                  onChange={(e) => setBoxLength(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-primary/20 bg-white px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-primary"
                />
              </label>
              <label className="text-[11px] text-ink/75">
                Width
                <input
                  type="number"
                  min={20}
                  max={500}
                  value={boxWidth}
                  onChange={(e) => setBoxWidth(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-primary/20 bg-white px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-primary"
                />
              </label>
              <label className="text-[11px] text-ink/75">
                Height
                <input
                  type="number"
                  min={20}
                  max={500}
                  value={boxHeight}
                  onChange={(e) => setBoxHeight(e.target.value)}
                  className="mt-1 w-full rounded-[12px] border border-primary/20 bg-white px-2.5 py-1.5 text-xs text-ink focus:outline-none focus:border-primary"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={dieCutLoading}
              className="w-full py-2.5 px-4 rounded-[12px] bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 cursor-pointer disabled:cursor-wait"
            >
              {dieCutLoading && (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              {dieCutLoading ? "Getting die-cut..." : "Get die-cut"}
            </button>
          </form>

          {/* AI Full Box Generator */}
          <div className="border-t border-primary/10 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-primary">
                AI Full Box Design
              </h2>
              <span className="text-[11px] text-ink/60">
                {aiPrompt.length}/300
              </span>
            </div>
            <p className="text-[11px] text-ink/70">
              AI creates the background, product art, logo, and all panel text
              automatically.
            </p>

            <textarea
              rows={3}
              maxLength={400}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Describe your product box (e.g. Golden butter biscuit box for Mama's Bakery with chocolate chips)"
              className="w-full rounded-[12px] border border-primary/20 bg-white px-3 py-2 text-xs text-ink placeholder:text-ink/45 focus:outline-none focus:border-primary resize-none"
            />

            {/* Optional Logo & Product Upload right inside AI Designer */}
            <div className="grid grid-cols-2 gap-2">
              <input
                ref={userLogoInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.size > 2 * 1024 * 1024) {
                    setErrorMsg("Logo must be under 2 MB.");
                    return;
                  }
                  const r = new FileReader();
                  r.onload = () => typeof r.result === "string" && setUserLogoUrl(r.result);
                  r.readAsDataURL(f);
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() =>
                  userLogoUrl ? setUserLogoUrl(null) : userLogoInputRef.current?.click()
                }
                className={`py-1.5 px-2 rounded-[10px] text-[11px] font-semibold border cursor-pointer truncate ${
                  userLogoUrl
                    ? "bg-primary/10 border-primary text-primary"
                    : "bg-white border-primary/15 text-ink/80 hover:border-primary"
                }`}
              >
                {userLogoUrl ? "Logo Ready (Clear)" : "+ Your Logo"}
              </button>

              <input
                ref={userProductInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  if (f.size > 3 * 1024 * 1024) {
                    setErrorMsg("Product photo must be under 3 MB.");
                    return;
                  }
                  const r = new FileReader();
                  r.onload = () => typeof r.result === "string" && setUserProductUrl(r.result);
                  r.readAsDataURL(f);
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() =>
                  userProductUrl ? setUserProductUrl(null) : userProductInputRef.current?.click()
                }
                className={`py-1.5 px-2 rounded-[10px] text-[11px] font-semibold border cursor-pointer truncate ${
                  userProductUrl
                    ? "bg-primary/10 border-primary text-primary"
                    : "bg-white border-primary/15 text-ink/80 hover:border-primary"
                }`}
              >
                {userProductUrl ? "Product Ready (Clear)" : "+ Product Photo"}
              </button>
            </div>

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
                  <textarea
                    rows={3}
                    value={enhancedPrompt}
                    onChange={(e) => setEnhancedPrompt(e.target.value)}
                    className="w-full rounded-lg border border-primary/20 bg-bg px-2 py-1.5 text-[11px] text-ink resize-none focus:outline-none focus:border-primary"
                  />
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

            <button
              type="button"
              disabled={aiLoading}
              onClick={() => handleGenerateArtwork(0)}
              className="w-full py-2.5 px-4 rounded-[12px] bg-accent text-white text-sm font-semibold hover:opacity-90 disabled:opacity-60 transition flex items-center justify-center gap-2 cursor-pointer disabled:cursor-wait"
            >
              {aiLoading && (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )}
              {aiLoading ? "Designing options..." : "Generate"}
            </button>

            {hasGeneratedDesign && (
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
                    Switch front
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

            {/* Standalone AI Vector Element (SVG) generator */}
            <div className="border-t border-primary/10 pt-3 space-y-2">
              <div className="text-xs font-semibold text-primary">
                + Add AI Vector Element (SVG)
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={vectorPrompt}
                  onChange={(e) => setVectorPrompt(e.target.value)}
                  placeholder="e.g. gold seal, milk splash, stars"
                  maxLength={120}
                  className="flex-1 min-w-0 rounded-[10px] border border-primary/20 bg-white px-2.5 py-1.5 text-xs text-ink placeholder:text-ink/45 focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  disabled={vectorLoading}
                  onClick={handleAddVectorElement}
                  className="px-3 py-1.5 rounded-[10px] bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {vectorLoading ? "..." : "Add"}
                </button>
              </div>
            </div>
          </div>

          {/* Manual tools only shown in Edit Mode so AI Designer stays clean */}
          {workspaceMode === "edit" && (
            <>
              {/* Text & Logo tools */}
              <div className="border-t border-primary/10 pt-4 space-y-3">
                <h2 className="text-base font-semibold text-primary">
                  Text &amp; Logo
                </h2>

                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    canvasRef.current?.addText();
                    setStatusMsg("Added text (double-click to edit)");
                  }}
                  className="w-full py-2.5 px-4 rounded-[12px] bg-primary text-white text-sm font-semibold hover:opacity-90 transition cursor-pointer"
                >
                  Add text
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,image/png,image/jpeg,image/svg+xml"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-[12px] bg-white border border-primary/25 text-primary text-sm font-semibold hover:bg-primary hover:text-white transition cursor-pointer"
                >
                  Upload logo
                </button>
                <p className="text-[11px] text-ink/65">
                  PNG, JPG, or SVG up to 2 MB.
                </p>
              </div>

              {/* Box background color */}
              <div className="border-t border-primary/10 pt-4">
                <h2 className="text-base font-semibold text-primary mb-2">
                  Background color
                </h2>
                <div className="flex items-center justify-between bg-white rounded-[12px] p-2.5 border border-primary/10">
                  <span className="text-xs text-ink/75">Box color</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={bgColor}
                      onChange={(e) => handleBackgroundChange(e.target.value)}
                      className="w-9 h-8 rounded cursor-pointer border border-primary/20"
                      aria-label="Box background color"
                    />
                    <button
                      type="button"
                      onClick={() => handleBackgroundChange("#FFFFFF")}
                      className="text-xs text-primary hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </aside>

        {/* CENTER: Canvas + Zoom & Undo/Redo controls */}
        <section
          className={`${
            workspaceMode === "ai" ? "lg:col-span-8" : "lg:col-span-6"
          } order-1 lg:order-2 flex flex-col items-center gap-3`}
        >
          {/* Toolbar: Photoshop Tools (Select / Hand / Zoom) + Undo/Redo + Zoom */}
          <div className="w-full flex flex-wrap items-center justify-between gap-2 bg-panel rounded-[12px] px-4 py-2.5 border border-primary/10">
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
                className="px-2.5 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary hover:bg-primary hover:text-white disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-primary transition cursor-pointer disabled:cursor-not-allowed"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() => canvasRef.current?.redo()}
                disabled={!historyState.canRedo}
                className="px-2.5 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs font-semibold text-primary hover:bg-primary hover:text-white disabled:opacity-40 disabled:hover:bg-white disabled:hover:text-primary transition cursor-pointer disabled:cursor-not-allowed"
              >
                Redo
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
              <span aria-live="polite" className="hidden xl:inline text-xs text-ink/70 ml-1 truncate max-w-[180px]">
                {statusMsg || "Ready"}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleZoomOut}
                className="px-3 py-1.5 rounded-[12px] bg-white border border-primary/15 text-sm font-semibold text-primary hover:bg-primary hover:text-white transition cursor-pointer"
                aria-label="Zoom out"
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
              >
                +
              </button>
              <button
                type="button"
                onClick={handleZoomFit}
                className="px-3 py-1.5 rounded-[12px] bg-white border border-primary/15 text-xs sm:text-sm font-semibold text-primary hover:bg-primary hover:text-white transition cursor-pointer"
              >
                Fit
              </button>
            </div>
          </div>

          {errorMsg && (
            <div role="alert" className="flex w-full items-start justify-between gap-3 rounded-[12px] border border-error/30 bg-error/10 px-4 py-2.5 text-sm text-error">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 font-semibold underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label="Dismiss error">Dismiss</button>
            </div>
          )}

          {/* Fabric.js Canvas */}
          <EditorCanvas
            ref={canvasRef}
            selectedShape={selectedShape}
            zoom={zoom}
            toolMode={toolMode}
            showGuides={showGuides}
            showTexture={showTexture}
            flatDimensions={flatDimensions}
            onZoomChange={setZoom}
            onShapeLoaded={handleShapeLoaded}
            onError={setErrorMsg}
            onLayersChange={setLayers}
            onSelectionChange={setSelectedItem}
            onHistoryChange={setHistoryState}
            onBoxBgChange={setBgColor}
          />

          {/* Legend + Flat size info */}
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

            {/* Standalone AI Vector Element (SVG) generator */}
            <div className="border-t border-primary/10 pt-3 space-y-2">
              <div className="text-xs font-semibold text-primary">
                + Add AI Vector Element (SVG)
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={vectorPrompt}
                  onChange={(e) => setVectorPrompt(e.target.value)}
                  placeholder="e.g. gold seal, milk splash, stars"
                  maxLength={120}
                  className="flex-1 min-w-0 rounded-[10px] border border-primary/20 bg-white px-2.5 py-1.5 text-xs text-ink placeholder:text-ink/45 focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  disabled={vectorLoading}
                  onClick={handleAddVectorElement}
                  className="px-3 py-1.5 rounded-[10px] bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {vectorLoading ? "..." : "Add"}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT PANEL: Properties + Layers (shown in Edit Mode) */}
        {workspaceMode === "edit" && (
          <LayersPanel
            layers={layers}
            selectedItem={selectedItem}
            onUpdateProp={(prop, val) =>
              canvasRef.current?.updateSelectedProp(prop, val)
            }
            onApplyEffects={(effects) =>
              canvasRef.current?.applyEffects(effects)
            }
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
        )}
      </main>

      <PreviewModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        flatImageUrl={previewFlatUrl}
        boxImageUrl={previewBoxUrl}
        dielineId={dielineId}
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
