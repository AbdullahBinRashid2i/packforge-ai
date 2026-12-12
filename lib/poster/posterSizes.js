// Poster sizes the user can pick.
// Social sizes are in pixels. Paper sizes (A-series) are at 300 dpi, so they
// print sharp; mm is kept so the app can say how big the product prints.

export const POSTER_SIZES = [
  { id: "square", label: "Square", hint: "1:1 · Instagram post", w: 1080, h: 1080, group: "Social" },
  { id: "circle", label: "Circle", hint: "Round · sticker, profile", w: 1080, h: 1080, circle: true, group: "Social" },
  { id: "portrait", label: "Portrait", hint: "4:5 · feed post", w: 1080, h: 1350, group: "Social" },
  { id: "story", label: "Story", hint: "9:16 · stories, reels", w: 1080, h: 1920, group: "Social" },
  { id: "landscape", label: "Landscape", hint: "16:9 · banner, slide", w: 1920, h: 1080, group: "Social" },
  { id: "a5", label: "A5", hint: "148 × 210 mm · flyer", w: 1748, h: 2480, mm: [148, 210], group: "Print" },
  { id: "a4", label: "A4", hint: "210 × 297 mm · poster", w: 2480, h: 3508, mm: [210, 297], group: "Print" },
  { id: "a3", label: "A3", hint: "297 × 420 mm · big poster", w: 3508, h: 4961, mm: [297, 420], group: "Print" },
];

// Width and height for a size and orientation (paper sizes can turn sideways)
export function resolvePosterSize(id, orientation = "portrait") {
  const s = POSTER_SIZES.find((x) => x.id === id) || POSTER_SIZES[0];
  const turn = s.mm && orientation === "landscape";
  return {
    ...s,
    w: turn ? s.h : s.w,
    h: turn ? s.w : s.h,
    mm: s.mm ? (turn ? [s.mm[1], s.mm[0]] : s.mm) : null,
  };
}

// "Square", "Portrait", "Landscape" shape family, used by the layouts
export function posterShape(size) {
  if (size.circle) return "circle";
  const r = size.w / size.h;
  if (r > 1.2) return "wide";
  if (r < 0.85) return "tall";
  return "square";
}
