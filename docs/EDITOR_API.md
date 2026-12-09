# PackForge AI — Editor Save / Load API

These three methods are exposed on the `EditorCanvas` ref (`canvasRef.current`) in `components/EditorCanvas.js` so saving/loading with Supabase can plug right in without touching canvas internals.

## 1. `getProjectJSON()`
Returns a plain JSON-serializable object containing everything needed to rebuild the project:
```js
{
  version: 1,
  seed: Number | null,
  layoutSpec: {
    seed, frontArchetype, sideStyleLeft, sideStyleRight,
    backStyle, patternId, wordmarkStyle, wordmarkOrientation,
    ornamentSet, mirrored
  } | null,
  designPack: { seed, layoutSpec, backgroundUrl, heroUrl, logoUrl, plan } | null,
  palette: { dominant, dominantDark, dominantLight, accent, accentDark, cream, ink } | null,
  style: "Modern" | "Festive" | "Minimal" | "Kids" | "Premium" | null,
  boxSize: { width, height, unit } | null,
  selectedShape: { id, name, svgUrl?, svgText? } | null,
  fixedFacts: Object | null,
  canvasObjects: Object | null // Full Fabric.js JSON including custom props
}
```

## 2. `await loadProjectJSON(json)`
Restores the project onto the canvas from the object returned by `getProjectJSON()`.
- First set `selectedShape` / `boxSize` in React state if the die-cut changed, wait for the shape to load, then call `await canvasRef.current.loadProjectJSON(json)`.
- Restores `designPack`, `layoutSpec`, `seed`, `fixedFacts`, `canvasObjects`, box background color, layers list, and undo history.
- Returns `true` if restored cleanly, `false` otherwise.

## 3. `getThumbnailDataUrl()`
Returns a small PNG data URL (`~360 x 270` px) of the current canvas (with guides hidden and clean white backdrop), ready to store in Supabase `projects.thumbnail`.
