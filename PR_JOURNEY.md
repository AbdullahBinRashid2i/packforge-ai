# PackForge AI — Pull Request (PR) Journey

**Repository:** `https://github.com/AbdullahBinRashid2i/packforge-ai`  
**Project:** PackForge AI — AI-Powered Die-Cut Packaging Designer  
**Tech Stack:** Next.js, React, Fabric.js, Tailwind CSS, `svg2pdf.js`, Dielines API, OpenAI & Gemini AI Services  

> **Note on Branching:** Commits PR-01 through PR-07 below were committed directly to `main`. Stage 3 (PR-08) is currently in the local working tree ready for branch/PR submission.

---

## Summary Timeline

| Milestone | Date | Commit / Status | Scope |
| :--- | :--- | :--- | :--- |
| **PR-01** | 2026-10-30 | `6068e6f` (on `main`) | Repository initialization & `README.md` |
| **PR-02** | 2026-11-28 | `b5ca780`, `37ac01e`, `07fd440` (on `main`) | Core Phases 0–5: Die-Cut API, Editor Canvas, AI Artwork & Gemini SVG Fallback |
| **PR-03** | 2026-11-28 | `8c67042` (on `main`) | Multi-Layer AI Packaging Designer, Exact Die-Cut Clipping & Panel Orientation |
| **PR-04** | 2026-11-28 | `e1a8e57` (on `main`) | True Vector PDF/SVG Export, Swiss-Grid Golden Ratio Layout, `/create` Wizard, Lighting & Canvas Tools |
| **PR-05** | 2026-11-30 | `39a2b51` (on `main`) | Stage 1 & 1B: Packaging Palettes, Google Font Pairings, Gold Wordmark, Loose Hero & 3D Mockup API |
| **PR-06** | 2026-12-05 | `c67b6a6` (on `main`) | Stage 1C: Main Color Swatches, Prompt Keyword Color Detection & Contrast Guards |
| **PR-07** | 2026-12-05 | `1741b5c`, `f8ffadf` (on `main`) | Image Model Update (`gpt-image-2.5-flare`), Hero Safe-Slot Sizing & Feathered Footer Gradient |
| **PR-08** | 2026-12-06 | Working Tree (Uncommitted) | Stage 3 (Part A & B): Real Die-Cut Template, 6-Panel Safe Zones, No-Truncation Text, Orientation Controls & Print Preflight Check |

---

## Detailed PR Breakdown

### PR-01: Repository Initialization
- **Commit:** `6068e6f` (`2026-10-30`)
- **Goal:** Initialize the `packforge-ai` repository with project overview documentation.
- **Changes:**
  - Created `README.md` defining the application scope (custom die-cut packaging design, artwork editing, mockup preview, and print-ready export).

---

### PR-02: Core Application (Phases 0–5) & Hybrid AI Artwork Pipeline
- **Commits:** `b5ca780`, `37ac01e`, `07fd440` (`2026-11-28`)
- **Goal:** Build the foundational Next.js packaging editor, real Dielines API integration, and AI artwork generation with automatic fallback.
- **Key Changes:**
  - Implemented Phases 0–5 across 38 files (`7,331` insertions) including `app/api/ai/route.js`, `app/api/diecut/`, `lib/dieCutService.js`, `lib/aiService.js`, `components/EditorCanvas.js`, `components/EditorWorkspace.js`, `components/LayersPanel.js`, `components/PreviewModal.js`, and `components/ExportModal.js`.
  - Integrated real Dielines API (`POST /api/diecut`) with local caching in `.cache/diecuts/`.
  - Added OpenAI image generation (`gpt-image-1` -> `gpt-image-1-mini`) with automatic Gemini SVG pattern fallback (`extractSafeSvg` sanitization) and 12 local sample SVG patterns (`public/samples/`).
- **Verification:** `npm run build` passed; live `/editor` canvas, die-cut loading, and `/api/ai` verified.

---

### PR-03: Multi-Layer AI Packaging Designer & Exact Die-Cut Clipping
- **Commit:** `8c67042` (`2026-11-28`)
- **Files Changed:** `lib/dieCutMask.js`, `lib/aiService.js`, `app/api/ai/route.js`, `components/EditorCanvas.js`, `components/EditorWorkspace.js`, `SESSION_SUMMARY.md` (`6 files, +1574 / -310`)
- **Goal:** Upgrade from flat background generation to a multi-layer, panel-aware packaging layout clipped strictly inside the die-cut silhouette.
- **Key Changes:**
  - Built planar wall-following silhouette extractor (`buildDieCutMaskSvg`), panel detector (`extractDieCutPanels`), and SVG unit/viewBox mapper (`getSvgUnitScale`) in `lib/dieCutMask.js`.
  - Clipped `Box background`, `AI Background`, `AI Product`, `AI Brand Logo`, and all panel texts strictly to the die-cut perimeter.
  - Added panel-specific orientation: Front, Back, rotated Sides (`-90°` / `+90°`), and inverted Top Flap (`180°`).
  - Added `AI Designer` / `Edit Mode` switcher in `EditorWorkspace.js` for manual layer editing.

---

### PR-04: Vector PDF/SVG Export, Swiss-Grid Layout, `/create` Wizard & Canvas Tools
- **Commit:** `e1a8e57` (`2026-11-28`)
- **Files Changed:** `app/create/page.js`, `app/page.js`, `app/api/relight/route.js`, `app/api/ai/route.js`, `components/CreateWizard.js`, `components/EditorCanvas.js`, `components/EditorWorkspace.js`, `components/ExportModal.js`, `components/LayersPanel.js`, `lib/aiService.js`, `package.json`, `package-lock.json`, `SESSION_SUMMARY.md` (`13 files, +2143 / -319`)
- **Goal:** Deliver print-grade vector exports, structured editorial layouts, guided onboarding, and Photoshop-style canvas navigation.
- **Key Changes:**
  - Integrated `svg2pdf.js` (`exportVectorSVG`) in `ExportModal.js` & `EditorCanvas.js` for true vector PDF and raw `.svg` exports (alongside 3x HD PNG), keeping text, cut/fold lines, vector tables, and barcodes sharp at any zoom.
  - Redesigned packaging layout using Swiss Grid + Golden Ratio (`38.2% / 61.8%`) zones, flush color-blocked bands, Nutrition Facts / Specifications vector table, and vector barcode.
  - Built `/create` 3-step onboarding wizard (`CreateWizard.js`) supporting optional user Logo & Product photo uploads and Magic Prompt expansion.
  - Added non-destructive Fabric lighting filters (`Brightness`, `Contrast`, `Saturation`, `Hue`) + `/api/relight` endpoint, and `Select (V)`, `Hand (H / Spacebar)`, `Zoom (Z / Ctrl+Scroll)` canvas tools.

---

### PR-05: Stage 1 & 1B — Rich Palettes, Typography Pairings, Gold Wordmark & 3D Mockup API
- **Commit:** `39a2b51` (`2026-11-30`)
- **Files Changed:** `DESIGN_AUDIT.md`, `STAGE1_REPORT.md`, `lib/fonts.js`, `app/layout.js`, `app/api/mockup3d/route.js`, `app/api/ai/route.js`, `lib/aiService.js`, `lib/dieCutService.js`, `components/EditorCanvas.js`, `components/EditorWorkspace.js`, `components/LayersPanel.js`, `components/PreviewModal.js`, plus `backups/*.v1.js` (`16 files, +5288 / -434`)
- **Goal:** Elevate visual design quality based on `DESIGN_AUDIT.md` with curated typography, luxury packaging aesthetics, and 3D mockup rendering.
- **Key Changes:**
  - Added `lib/fonts.js` and Google Font pairings in `app/layout.js` mapped to packaging styles (`Premium`, `Festive`, `Modern`, `Minimal`, `Kids`).
  - Implemented gold wordmark styling, loose/organic hero placement, and `app/api/mockup3d/route.js` integrated into `PreviewModal.js`.

---

### PR-06: Stage 1C — Color Control Swatches, Keyword Matching & Contrast Guards
- **Commit:** `c67b6a6` (`2026-12-05`)
- **Files Changed:** `lib/palettes.js`, `lib/aiService.js`, `app/api/ai/route.js`, `components/CreateWizard.js`, `components/EditorCanvas.js`, `components/EditorWorkspace.js`, `STAGE1_REPORT.md`, `SESSION_SUMMARY.md`, plus `backups/*.v2.js` (`11 files, +3116 / -235`)
- **Goal:** Give users deterministic color control and enforce accessible text-to-background contrast.
- **Key Changes:**
  - Created `lib/palettes.js` with 13 curated packaging palettes and `resolvePalette(colorChoice, prompt, aiPaletteId, style)` priority (`swatch` -> English/Roman Urdu prompt keyword -> AI `paletteId` -> style default).
  - Added the `"Main color"` round swatch row (`Auto` + 13 palettes) to `CreateWizard.js` and `EditorWorkspace.js` with `"Color: <Label> (<source>)"` readout.
  - Enforced `>= 4.5` contrast guards for light/bright palettes (yellow, orange, cream).
- **Verification:** Verified in browser across `/create`, `/editor`, `PNG (3x HD)` export, and Mock Mode.

---

### PR-07: Image Model Migration & Front Panel Hero/Footer Polish
- **Commits:** `1741b5c`, `f8ffadf` (`2026-12-05`)
- **Files Changed:** `lib/aiService.js`, `components/EditorCanvas.js`, `SESSION_SUMMARY.md`
- **Goal:** Replace retired image model and fix hero-to-title overlap and footer seam on the front panel.
- **Key Changes:**
  - Switched `OPENAI_IMAGE_MODEL` from retired `gpt-image-1-mini` to `gpt-image-2.5-flare` (`OPENAI_IMAGE_QUALITY=low` for testing).
  - Measured `titleObj`'s real bottom Y in `EditorCanvas.js` to size and center the hero product strictly between the title and footer, preventing overlap on 2-line titles.
  - Contained `Hero Glow` inside the front hero slot and replaced the hard-edged `Front Footer Band` with a feathered linear gradient.
- **Verification:** `npm run build` passed (exit code `0`); verified live in browser on `/editor`.

---

### PR-08: Stage 3 — Safe Zones, Real Die-Cut Template, Text Controls & Print Preflight Check
- **Status:** Uncommitted in local working tree (documented in `STAGE3_REPORT.md`)
- **Files Modified/Added:** `STAGE3_REPORT.md`, `STAGE1_REPORT.md`, `public/templates/tuck-top-api.svg`, `lib/dieCutMask.js`, `lib/aiService.js`, `components/EditorCanvas.js`, `components/EditorWorkspace.js`, `components/ExportModal.js`, `components/LayersPanel.js`, plus `backups/*.v3.js` and `backups/*.v4.js`
- **Goal:** Eliminate uneven demo flaps, text truncation, and fold-line collisions, and add automated print preflight validation before export.
- **Key Changes:**
  - **Part A (Safe Layout & Shapes):**
    - Saved real `becf-11101` (`100 x 50 x 150 mm`) die-cut to `public/templates/tuck-top-api.svg` (`313 x 250 mm`) and updated `extractDieCutPanels()` to detect all 6 panels including `bottomFlap`.
    - Added `getPanelSafeRect(panel, insetPx)` (5 mm inset) and a non-exported **"Show guides"** toggle drawing dotted blue safe rectangles and panel labels.
    - Removed `"..."` truncation in `addPanelText()` and added word-boundary `shortenWords()` in `lib/aiService.js`.
    - Added `0°`, `90°`, `180°`, and `Flip 180°` text orientation buttons in `LayersPanel.js`, plus an `accent` contrast band for Minimal style.
  - **Part B (Preflight Check):**
    - Added `runPreflight()` in `EditorCanvas.js` checking text size (`< 6 pt` warning, `< 4.5 pt` error), cut-off text, fold-line crossings, 5 mm safe-zone violations, image DPI (`< 200` warning, `< 100` error), and contrast ratio (`< 4.5:1`).
    - Integrated automatic preflight checks and **"Check print readiness"** into `ExportModal.js` with clickable issue rows that jump to and select the offending layer in Edit Mode.
- **Verification (from `STAGE3_REPORT.md`):**
  - Part A: 7/7 checks **PASS** (real 6-panel die-cut, 3 custom mm sizes via `POST /api/diecut`, zero `"..."` truncation, clean exports without guides, orientation buttons).
  - Part B: 3/3 checks **PASS** (clean design `Errors: 0 · Warnings: 0 · OK: 6`; deliberate fold-line & 51 DPI logo test caught all errors; click-to-select verified).
