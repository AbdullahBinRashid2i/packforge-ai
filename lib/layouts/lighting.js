import * as fabric from "fabric";

// Apply non-destructive Fabric lighting & color-match filters to a product/logo image
export function applyLightingFiltersToImage(imgObj, lighting = {}) {
  if (!imgObj || imgObj.type !== "image") return;
  const b = Number(lighting.brightness || 0);
  const c = Number(lighting.contrast || 0);
  const s = Number(lighting.saturation || 0);
  const h = Number(lighting.hue || 0);

  const filters = [];
  if (b !== 0) filters.push(new fabric.filters.Brightness({ brightness: b }));
  if (c !== 0) filters.push(new fabric.filters.Contrast({ contrast: c }));
  if (s !== 0) filters.push(new fabric.filters.Saturation({ saturation: s }));
  if (h !== 0) filters.push(new fabric.filters.HueRotation({ rotation: h }));

  imgObj.set({
    lightingBrightness: b,
    lightingContrast: c,
    lightingSaturation: s,
    lightingHue: h,
  });
  imgObj.filters = filters;
  imgObj.applyFilters();
}
