"use client";

// Shared helpers so every image slot (logo, product photo) accepts the same
// three inputs: pick a file, drag and drop a file, or paste with Ctrl+V.
// The checks (type + size) are the same ones the old upload buttons used.

const TYPE_NAMES = { png: "PNG", jpeg: "JPG", svg: "SVG" };
const MIME_TO_KIND = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/jpg": "jpeg",
  "image/pjpeg": "jpeg",
  "image/svg+xml": "svg",
};
const EXT_TO_KIND = { png: "png", jpg: "jpeg", jpeg: "jpeg", svg: "svg" };

function kindOf(file) {
  if (MIME_TO_KIND[file.type]) return MIME_TO_KIND[file.type];
  const ext = (file.name || "").split(".").pop()?.toLowerCase();
  // Some systems give an empty type; fall back to the file extension
  if (!file.type && EXT_TO_KIND[ext]) return EXT_TO_KIND[ext];
  return null;
}

function listTypes(types) {
  const names = types.map((t) => TYPE_NAMES[t]);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0];
}

/**
 * Check a file. Returns an error message for the person, or null when it is fine.
 * @param {File} file
 * @param {{ types: ("png"|"jpeg"|"svg")[], maxMb: number, what: string }} rules
 */
export function checkImageFile(file, { types, maxMb, what }) {
  if (!file) return `No image found. Please try another ${what}.`;
  const kind = kindOf(file);
  if (!kind || !types.includes(kind)) {
    const sub = (file.type || "").split("/")[1] || "";
    const ext = (file.name || "").includes(".") ? file.name.split(".").pop() : "";
    const got = (sub.replace("+xml", "").replace("x-", "") || ext).toUpperCase();
    const label = got && got.length <= 6 ? `A ${got} file` : "That file";
    return `${label} can't be used here. Please use a ${listTypes(types)} image for your ${what}.`;
  }
  if (file.size > maxMb * 1024 * 1024) {
    return `That image is too big (${(file.size / 1024 / 1024).toFixed(1)} MB). Please use a ${what} under ${maxMb} MB.`;
  }
  return null;
}

/** Read a file as a data URL. */
export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => (typeof r.result === "string" ? resolve(r.result) : reject(new Error("read")));
    r.onerror = () => reject(r.error || new Error("read"));
    r.readAsDataURL(file);
  });
}

// Pasted screenshots have no real name; give them one
function nameFile(file) {
  if (file.name && file.name !== "image.png" && file.name !== "image.jpg") return file;
  const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/svg+xml" ? "svg" : "png";
  try {
    return new File([file], `pasted-image.${ext}`, { type: file.type });
  } catch {
    return file;
  }
}

/** The first file in a clipboard or drag data object, or null. */
export function fileFromDataTransfer(dt) {
  if (!dt) return null;
  const files = dt.files ? Array.from(dt.files) : [];
  const fromItems = dt.items
    ? Array.from(dt.items)
        .filter((it) => it.kind === "file")
        .map((it) => it.getAsFile())
        .filter(Boolean)
    : [];
  const all = files.length ? files : fromItems;
  // Prefer an image when several things were copied
  const file = all.find((f) => (f.type || "").startsWith("image/")) || all[0] || null;
  return file ? nameFile(file) : null;
}

function hasFiles(dt) {
  return !!dt && Array.from(dt.types || []).includes("Files");
}

/** Read an image with the Clipboard API (for a "Paste" button). */
export async function readClipboardImage() {
  if (!navigator.clipboard?.read) {
    return { error: "Your browser can't read the clipboard from a button. Press Ctrl+V instead." };
  }
  try {
    const items = await navigator.clipboard.read();
    for (const item of items) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (type) {
        const blob = await item.getType(type);
        return { file: nameFile(new File([blob], "image.png", { type })) };
      }
    }
    return { error: "There is no image on the clipboard. Copy an image first (or a screenshot), then try again." };
  } catch {
    return { error: "The browser blocked reading the clipboard. Press Ctrl+V instead." };
  }
}

// ---------------------------------------------------------------------------
// One shared paste / drop listener for the whole page.
// Each image slot registers itself. Ctrl+V goes to the slot under the mouse
// or with keyboard focus; if there is none, to the newest "fallback" slot
// (for example the open photo studio, or the canvas in Edit Mode).

const zones = new Set();
let installed = false;

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  if (tag === "textarea" || el.isContentEditable) return true;
  if (tag === "input") {
    const t = (el.type || "text").toLowerCase();
    return !["file", "button", "checkbox", "radio", "range", "submit", "color"].includes(t);
  }
  return false;
}

// While a pop-up window is open, only slots inside it can take an image
function usableZones() {
  const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
  return Array.from(zones).filter((z) => {
    if (!z.enabled()) return false;
    if (!dialog) return true;
    const el = z.el?.();
    return !!el && dialog.contains(el);
  });
}

function pickZone() {
  const list = usableZones();
  return list.find((z) => z.active()) || list.filter((z) => z.fallback()).pop() || null;
}

function onPaste(e) {
  // Never steal paste from text boxes (prompt, brand name, canvas text…)
  if (isTypingTarget(e.target) || isTypingTarget(document.activeElement)) return;
  const zone = pickZone();
  if (!zone) return;
  const file = fileFromDataTransfer(e.clipboardData);
  if (!file) {
    if (zone.active()) zone.noImage();
    return;
  }
  e.preventDefault();
  zone.take(file);
}

function onWindowDragOver(e) {
  if (!hasFiles(e.dataTransfer)) return;
  // Stop the browser opening the file in the tab (that would lose your work)
  e.preventDefault();
  const zone = pickZone();
  e.dataTransfer.dropEffect = zone && zone.fallback() ? "copy" : "none";
}

function onWindowDrop(e) {
  if (!hasFiles(e.dataTransfer)) return;
  e.preventDefault();
  const zone = usableZones().filter((z) => z.fallback()).pop();
  const file = fileFromDataTransfer(e.dataTransfer);
  if (zone && file) zone.take(file);
}

function install() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("paste", onPaste);
  window.addEventListener("dragover", onWindowDragOver);
  window.addEventListener("drop", onWindowDrop);
}

function uninstallIfEmpty() {
  if (!installed || zones.size) return;
  installed = false;
  window.removeEventListener("paste", onPaste);
  window.removeEventListener("dragover", onWindowDragOver);
  window.removeEventListener("drop", onWindowDrop);
}

/** Register an image slot. Returns a function that removes it. */
export function registerImageZone(zone) {
  zones.add(zone);
  install();
  return () => {
    zones.delete(zone);
    uninstallIfEmpty();
  };
}
