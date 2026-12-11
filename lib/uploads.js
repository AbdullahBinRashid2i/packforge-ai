// Shared checks for every image the user uploads (logo, product photo).
// Returns a friendly error message, or null when the file is fine.

const TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  svg: "image/svg+xml",
};

export function validateImageFile(file, { maxMb = 2, allowSvg = true, label = "image" } = {}) {
  if (!file) return `Please choose a ${label}.`;

  const allowedExt = allowSvg ? ["png", "jpg", "jpeg", "svg"] : ["png", "jpg", "jpeg"];
  const ext = file.name.split(".").pop()?.toLowerCase() || "";
  const listText = allowSvg ? "PNG, JPG or SVG" : "PNG or JPG";

  // Both the file name and the browser's file type must match an allowed image type.
  // Some systems leave the type empty, so an empty type only relies on the extension.
  const typeOk = !file.type || allowedExt.some((key) => TYPES[key] === file.type);
  if (!allowedExt.includes(ext) || !typeOk) {
    return `Please choose a ${listText} file for your ${label}.`;
  }

  if (file.size > maxMb * 1024 * 1024) {
    return `That file is too big. Please pick a ${label} under ${maxMb} MB.`;
  }

  return null;
}

// Reads a file as a data URL and checks that the browser can actually open it as an image,
// so a renamed text file is rejected with a clear message.
export function readImageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const url = typeof reader.result === "string" ? reader.result : "";
      const img = new Image();
      img.onload = () => resolve(url);
      img.onerror = () => reject(new Error("decode"));
      img.src = url;
    };
    reader.readAsDataURL(file);
  });
}

export const UNREADABLE_IMAGE_MESSAGE = "We couldn't open that image. Please try another file.";
