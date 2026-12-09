# PackForge AI — Stage 3 Report

## Part A: Safe Layout and Better Shapes

### A1. Diagnosis
1. **Uneven flaps & stepped edges:** Came from the hand-drawn `public/templates/tuck-top-box.svg` (different flap heights `y=30`, `y=65`, `y=70` and straight stepped corners), NOT from the real Dielines API.
2. **Panel detection (`lib/dieCutMask.js`):** `extractDieCutPanels()` detects `front`, `back`, `leftSide`, `rightSide`, and `topFlap` on 4-panel boxes (`becf-11101` and hand-drawn), **but** `bottomFlap` was missing and `topFlap` used a fallback guess when creases differed.
3. **`"..."` text truncation (`components/EditorCanvas.js`, `lib/aiService.js`):** `addPanelText()` explicitly appended `"..."` when `tObj.textLines.length > maxLines`, cutting off `Serving Size`, `Back: Badge`, `Back: Story`, `Tagline`, `Net Weight`, and `Top Flap Text`.

---

### Backups Created (`backups/*.v4.js`)
- `backups/EditorCanvas.v4.js`
- `backups/ExportModal.v4.js`
- `backups/EditorWorkspace.v4.js`
- `backups/aiService.v4.js`
- `backups/dieCutMask.v4.js`

---

### Changes Made in Part A
1. **Shapes & Panel Detection (`public/templates/tuck-top-api.svg`, `components/EditorWorkspace.js`, `lib/dieCutMask.js`):**
   - Saved the real `becf-11101` `100 x 50 x 150 mm` die-cut to `public/templates/tuck-top-api.svg` (`313 x 250 mm`).
   - Replaced the hand-drawn Tuck-Top card with **"Tuck-Top Box (real die-cut)"** and labeled `Sleeve Box` and `Flat Pouch` as **"Rough demo shape"**.
   - Added `bottomFlap` detection to `extractDieCutPanels()` in `lib/dieCutMask.js`.
2. **Safe Zones & "Show guides" (`components/EditorCanvas.js`, `components/EditorWorkspace.js`):**
   - Added `getPanelSafeRect(panel, insetPx)` (5 mm inset converted to canvas pixels) and placed all text, badges, logos, and the back info card inside their safe rectangles, centered on `panel.cx`.
   - Added **"Show guides"** toggle in the toolbar drawing non-exported dotted blue safe rectangles and panel names (`FRONT`, `BACK`, `LEFT SIDE`, `RIGHT SIDE`, `TOP FLAP`, `BOTTOM FLAP`).
3. **No `"..."` Cut-Off Text (`components/EditorCanvas.js`, `lib/aiService.js`):**
   - Removed `"..."` truncation in `addPanelText()`, letting `Textbox` wrap cleanly with minimum `9px` font size.
   - Measured badge text and table row text heights first to size `Back Badge Pill` and table cells dynamically.
   - Added `shortenWords()` (word-boundary trimming, never `"..."`) in `lib/aiService.js` with limits: `badgeText <= 14`, `tableLabels <= 16`, `servingSizeValue <= 12`, `otherTableValues <= 10`, `tagline <= 28`.
4. **Text Orientation (`components/LayersPanel.js`, `components/EditorCanvas.js`):**
   - Added **`0°`**, **`90°`**, **`180°`**, and **`Flip 180°`** buttons in Properties for text, plus a flap orientation hint.
5. **Minimal Contrast (`components/EditorCanvas.js`):**
   - Added a bold `accent` band behind the front product name in Minimal style with `>= 4.5` contrast.

---

### Part A Test Results (PASS / FAIL)
1. **PASS** — Tuck-Top card now uses `public/templates/tuck-top-api.svg` (**"Tuck-Top Box (real die-cut)"**); flaps are even and all 6 panels (`front`, `back`, `leftSide`, `rightSide`, `topFlap`, `bottomFlap`) are detected.
2. **PASS** — Tested 3 custom sizes via `POST /api/diecut` (`60x40x100`, `100x50x150`, `150x80x200`): all returned HTTP `200`, `mode=real`, and detected all 6 panels; content stays inside safe zones.
3. **PASS** — Zero `"..."` truncation found in Mock Mode (`HAS_ELLIPSIS=false`) or visually on the exported `premium-olive-oil.png` / `premium-olive-oil.pdf` (`Serving Size 15 ml`, `COLD PRESSED`, `Why Choose Us` all complete).
4. **PASS** — Texts are centered on their panels inside the 5 mm safe rectangles; nothing sits on a fold line.
5. **PASS** — **"Show guides"** displays dotted blue safe rectangles + panel names on the canvas, and visual inspection of `premium-olive-oil.png` (`1.55 MB`) and `premium-olive-oil.pdf` (`1.87 MB`) confirmed zero guides appear in exports.
6. **PASS** — **`0°`**, **`90°`**, **`180°`**, and **`Flip 180°`** buttons rotated `Top Flap Text` cleanly on the canvas.
7. **PASS (with 1 minor ResizeObserver warning)** — Mock Mode (`USE_MOCK_AI=true`) passed (`MOCK_MODE: true mock HAS_ELLIPSIS=false`). Browser had 0 errors on load/generation/export, and 1 benign `"ResizeObserver loop completed with undelivered notifications."` notice after switching to Edit Mode.


---

## Part B: Preflight Check

### Changes Made in Part B
- **`components/EditorCanvas.js` (`runPreflight`):**
  - Added `runPreflight()` checking:
    1. **Text size (pt):** converts `fontSize * scaleY` to real points using `pxPerMm` (`1 pt = 0.352778 mm`); Warning `< 6 pt`, Error `< 4.5 pt`.
    2. **Cut-off text:** checks for `"..."` / `"…"` or text outside its safe rectangle.
    3. **Crossing fold lines:** checks visible foreground objects (ignoring background, gradients, and hero) against vertical & horizontal fold lines.
    4. **Outside safe rectangle:** checks text, logos, and badges against each panel's 5 mm safe rectangle.
    5. **Image resolution (DPI):** `naturalPixels / printedInches`; Warning `< 200 DPI`, Error `< 100 DPI`.
    6. **Contrast ratio:** checks text fill against the background behind it; Warning `< 4.5:1`.
    7. **Bleed info line:** `"Bleed is not included in this draft."`
- **`components/EditorWorkspace.js`:** Passed `onRunPreflight` and `onSelectIssueLayer` (closes Export modal, switches to Edit Mode, selects the object on canvas) to `ExportModal`.
- **`components/ExportModal.js`:**
  - Runs `runPreflight()` automatically when the Export modal opens, plus adds a **"Check print readiness"** button.
  - Displays **Errors / Warnings / OK** counts, clickable issue rows (selecting that object on the canvas), warning banner when errors exist (while still allowing Export), `"Bleed is not included in this draft."`, and `"This is a draft check. A print shop must verify the file."`.

---

### Part B Test Results (PASS / FAIL)
1. **PASS** — **Clean Design (`Pure Olive Oil`, `Minimal`):** Preflight ran automatically on Export open with `Errors: 0 · Warnings: 0 · OK: 6` (smallest text `12.8 pt`, `351+ DPI`, contrast `>= 4.7:1`, zero fold/safe-zone issues). **"Check print readiness"** re-ran cleanly, and both disclaimers appeared.
2. **PASS** — **Deliberate Problems Design:**
   - Placed `"Text: Your text"` over a vertical fold line -> caught **`Error: "Text: Your text" crosses a fold line and may bend when folded.`** + **`Warning: goes outside the 5 mm safe zone`**.
   - Uploaded `tiny-logo.svg` (`16x16` stretched on canvas) -> caught **`Error: "Logo: tiny-logo.svg" is blurry (51 DPI). Use a larger image or shrink it (need 100+ DPI).`** + **`Warning: goes outside the 5 mm safe zone`**.
   - *(Note: Setting `8px` in the Properties slider equals `11.4 pt` on a `313 mm` wide box, so `runPreflight` accurately reported `11.4 pt` OK; scaling a text box smaller with its handle triggers `< 6 pt` / `< 4.5 pt`.)*
3. **PASS** — **Export allowed with warning & click-to-select:** Warning banner appeared (`2 print error(s)`), **"Download PDF"** stayed enabled, and clicking the fold-line Error closed Export and selected `"Text: Your text"` on the canvas.
