// Simple browser-side limit: at most 10 AI generations per hour per browser.
// The server also has its own per-minute rate limit; this one keeps usage
// (and API cost) low and gives a friendly message before the server has to refuse.

const KEY = "packforge-ai-generations";
export const MAX_GENERATIONS_PER_HOUR = 10;
const HOUR_MS = 60 * 60 * 1000;

function readTimes() {
  try {
    const list = JSON.parse(window.localStorage.getItem(KEY) || "[]");
    const cutoff = Date.now() - HOUR_MS;
    return Array.isArray(list) ? list.filter((t) => typeof t === "number" && t > cutoff) : [];
  } catch {
    return [];
  }
}

// Returns a friendly message when the limit is reached, otherwise null.
export function checkGenerationLimit() {
  if (typeof window === "undefined") return null;
  const times = readTimes();
  if (times.length < MAX_GENERATIONS_PER_HOUR) return null;
  const minutes = Math.max(1, Math.ceil((Math.min(...times) + HOUR_MS - Date.now()) / 60000));
  return `You've used all ${MAX_GENERATIONS_PER_HOUR} AI generations for this hour. Try again in about ${minutes} min. You can still design with your own images and text.`;
}

export function recordGeneration() {
  if (typeof window === "undefined") return;
  try {
    const times = readTimes();
    times.push(Date.now());
    window.localStorage.setItem(KEY, JSON.stringify(times));
  } catch {
    // Storage can be blocked (private mode); the server limit still applies.
  }
}
