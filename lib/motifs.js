// Theme motifs: simple vector shapes drawn in a 100 x 100 box centred on (0, 0).
// The SAME motif is used big and faint as a background, small as an accent icon,
// and as line art on side panels (like the reference packs do).
// fill: true  = solid shape, fill: false = line drawing (stroke only)

function star8(r1, r2) {
  let d = "";
  for (let i = 0; i < 16; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = (i * Math.PI) / 8 - Math.PI / 2;
    d += `${i === 0 ? "M" : "L"} ${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)} `;
  }
  return `${d}Z `;
}

function petals(n, r, w) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n - Math.PI / 2;
    const tx = Math.cos(a) * r;
    const ty = Math.sin(a) * r;
    const nx = Math.cos(a + Math.PI / 2) * w;
    const ny = Math.sin(a + Math.PI / 2) * w;
    d += `M 0 0 Q ${(tx / 2 + nx).toFixed(1)} ${(ty / 2 + ny).toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)} Q ${(tx / 2 - nx).toFixed(1)} ${(ty / 2 - ny).toFixed(1)} 0 0 Z `;
  }
  return d;
}

function citrusSlice() {
  let d = "M -46 0 A 46 46 0 1 0 46 0 A 46 46 0 1 0 -46 0 Z ";
  for (let i = 0; i < 8; i++) {
    const a1 = (i * Math.PI) / 4 + 0.08;
    const a2 = ((i + 1) * Math.PI) / 4 - 0.08;
    d += `M ${(Math.cos(a1) * 6).toFixed(1)} ${(Math.sin(a1) * 6).toFixed(1)} L ${(Math.cos(a1) * 38).toFixed(1)} ${(Math.sin(a1) * 38).toFixed(1)} A 38 38 0 0 1 ${(Math.cos(a2) * 38).toFixed(1)} ${(Math.sin(a2) * 38).toFixed(1)} L ${(Math.cos(a2) * 6).toFixed(1)} ${(Math.sin(a2) * 6).toFixed(1)} Z `;
  }
  return d;
}

export const MOTIFS = {
  bean: {
    fill: true,
    d: "M 0 -46 C 30 -46 40 -14 36 8 C 32 34 14 48 -4 46 C -30 44 -40 16 -36 -8 C -32 -32 -22 -46 0 -46 Z M 6 -40 C -12 -22 14 -4 -2 14 C -12 26 -6 38 -2 44 C 4 36 6 26 10 16 C 22 -6 -2 -22 6 -40 Z",
    fillRule: "evenodd",
  },
  leaf: {
    fill: true,
    d: "M -40 40 C -44 -6 -10 -40 44 -44 C 42 8 10 42 -40 40 Z M -36 36 L 30 -30 M -10 10 L -14 -12 M 4 -4 L 2 -24 M -10 10 L 12 8 M 4 -4 L 24 -4",
  },
  sprig: {
    fill: false,
    d: "M 0 48 C 2 20 -2 -10 0 -46 M 0 22 C -14 16 -26 18 -32 8 C -20 2 -8 8 0 22 M 0 22 C 14 16 26 18 32 8 C 20 2 8 8 0 22 M 0 -2 C -12 -8 -22 -6 -28 -16 C -16 -20 -6 -14 0 -2 M 0 -2 C 12 -8 22 -6 28 -16 C 16 -20 6 -14 0 -2 M 0 -24 C -8 -30 -14 -30 -18 -40 C -8 -42 -2 -34 0 -24 M 0 -24 C 8 -30 14 -30 18 -40 C 8 -42 2 -34 0 -24",
  },
  star8: {
    fill: true,
    d: `${star8(48, 36)}M -22 0 A 22 22 0 1 0 22 0 A 22 22 0 1 0 -22 0 Z ${star8(16, 10)}`,
    fillRule: "evenodd",
  },
  palm: {
    fill: true,
    d: "M -3 46 L 3 46 L 4 -6 L -4 -6 Z M 0 -8 C -14 -24 -34 -24 -46 -12 C -30 -18 -16 -14 0 -8 Z M 0 -8 C 14 -24 34 -24 46 -12 C 30 -18 16 -14 0 -8 Z M 0 -8 C -8 -26 -22 -40 -36 -42 C -22 -32 -12 -22 0 -8 Z M 0 -8 C 8 -26 22 -40 36 -42 C 22 -32 12 -22 0 -8 Z M 0 -8 C -2 -26 0 -40 4 -48 C 4 -36 4 -22 0 -8 Z",
  },
  date: {
    fill: true,
    d: "M 0 -44 C 18 -44 24 -16 22 8 C 20 32 10 46 0 46 C -10 46 -20 32 -22 8 C -24 -16 -18 -44 0 -44 Z M -4 -44 L -6 -50 L 6 -50 L 4 -44 Z",
  },
  chili: {
    fill: true,
    d: "M -30 -26 C -18 -36 -4 -30 6 -16 C 18 2 30 24 44 40 C 18 34 -4 14 -18 -2 C -28 -12 -36 -18 -30 -26 Z M -30 -26 C -34 -34 -30 -44 -20 -46 C -24 -40 -22 -34 -18 -32 Z",
  },
  wheat: {
    fill: false,
    d: "M 0 48 L 0 -46 M 0 -30 C -10 -32 -14 -40 -12 -48 C -4 -44 -2 -38 0 -30 M 0 -30 C 10 -32 14 -40 12 -48 C 4 -44 2 -38 0 -30 M 0 -12 C -12 -14 -16 -24 -14 -32 C -4 -28 -2 -20 0 -12 M 0 -12 C 12 -14 16 -24 14 -32 C 4 -28 2 -20 0 -12 M 0 6 C -12 4 -16 -6 -14 -14 C -4 -10 -2 -2 0 6 M 0 6 C 12 4 16 -6 14 -14 C 4 -10 2 -2 0 6 M 0 24 C -12 22 -16 12 -14 4 C -4 8 -2 16 0 24 M 0 24 C 12 22 16 12 14 4 C 4 8 2 16 0 24",
  },
  drop: {
    fill: true,
    d: "M 0 -48 C 12 -26 34 -4 34 16 C 34 36 18 48 0 48 C -18 48 -34 36 -34 16 C -34 -4 -12 -26 0 -48 Z",
  },
  cocoa: {
    fill: true,
    d: "M 0 -48 C 26 -40 34 -10 32 10 C 30 32 16 46 0 48 C -16 46 -30 32 -32 10 C -34 -10 -26 -40 0 -48 Z M -12 -38 C -18 -10 -18 18 -10 40 M 12 -38 C 18 -10 18 18 10 40 M 0 -46 L 0 46",
    fillRule: "evenodd",
  },
  nut: {
    fill: true,
    d: "M 0 -48 C 22 -30 32 -4 30 16 C 28 36 14 48 0 48 C -14 48 -28 36 -30 16 C -32 -4 -22 -30 0 -48 Z M -8 -20 C -12 -6 -12 10 -6 26 M 8 -14 C 10 0 10 14 6 28",
  },
  citrus: { fill: true, d: citrusSlice(), fillRule: "evenodd" },
  star: {
    fill: true,
    d: "M 0 -48 L 13 -16 L 46 -15 L 20 6 L 29 40 L 0 21 L -29 40 L -20 6 L -46 -15 L -13 -16 Z",
  },
  sparkle: {
    fill: true,
    d: "M 0 -48 C 4 -12 12 -4 48 0 C 12 4 4 12 0 48 C -4 12 -12 4 -48 0 C -12 -4 -4 -12 0 -48 Z",
  },
  flower: { fill: true, d: `${petals(6, 46, 16)}M -10 0 A 10 10 0 1 0 10 0 A 10 10 0 1 0 -10 0 Z` },
  hexCell: {
    fill: false,
    d: "M 0 -46 L 40 -23 L 40 23 L 0 46 L -40 23 L -40 -23 Z M 0 -30 L 26 -15 L 26 15 L 0 30 L -26 15 L -26 -15 Z",
  },
  chip: {
    fill: true,
    d: "M -40 34 C -20 -6 -6 -30 2 -44 C 14 -24 30 6 44 36 C 14 44 -12 44 -40 34 Z",
  },
  cookie: {
    fill: true,
    d: "M -46 0 A 46 46 0 1 0 46 0 A 46 46 0 1 0 -46 0 Z M -20 -16 L -10 -20 L -12 -10 Z M 12 -24 L 22 -18 L 12 -14 Z M 4 6 L 16 10 L 6 16 Z M -26 14 L -14 12 L -18 22 Z M 20 22 L 28 28 L 18 30 Z",
    fillRule: "evenodd",
  },
  cup: {
    fill: false,
    d: "M -34 -6 L 26 -6 L 22 30 C 20 40 12 44 -4 44 C -20 44 -28 40 -30 30 Z M 26 4 C 40 4 42 22 24 24 M -46 46 L 38 46 M -12 -16 C -18 -24 -6 -30 -12 -40 M 4 -16 C -2 -24 10 -30 4 -42",
  },
  heart: {
    fill: true,
    d: "M 0 40 C -30 18 -46 0 -46 -18 C -46 -34 -34 -44 -20 -44 C -10 -44 -2 -38 0 -30 C 2 -38 10 -44 20 -44 C 34 -44 46 -34 46 -18 C 46 0 30 18 0 40 Z",
  },
  paw: {
    fill: true,
    d: "M -24 22 C -24 4 -10 -4 0 -4 C 10 -4 24 4 24 22 C 24 36 12 40 0 36 C -12 40 -24 36 -24 22 Z M -36 -10 A 9 12 0 1 0 -18 -10 A 9 12 0 1 0 -36 -10 Z M 18 -10 A 9 12 0 1 0 36 -10 A 9 12 0 1 0 18 -10 Z M -20 -30 A 9 12 0 1 0 -2 -30 A 9 12 0 1 0 -20 -30 Z M 2 -30 A 9 12 0 1 0 20 -30 A 9 12 0 1 0 2 -30 Z",
  },
};

export function getMotif(id) {
  return MOTIFS[id] || MOTIFS.leaf;
}

// Move / scale / rotate a motif path (absolute M L C Q A Z commands only).
export function transformPathD(d, dx = 0, dy = 0, scale = 1, rotDeg = 0) {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pt = (x, y) => {
    const sx = x * scale;
    const sy = y * scale;
    return `${(sx * cos - sy * sin + dx).toFixed(1)} ${(sx * sin + sy * cos + dy).toFixed(1)}`;
  };
  const tokens = String(d).match(/[MLCQAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) || [];
  let out = "";
  let i = 0;
  let cmd = "";
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[MLCQAZ]$/i.test(t)) {
      cmd = t.toUpperCase();
      i++;
      if (cmd === "Z") {
        out += "Z ";
        continue;
      }
    }
    if (cmd === "M" || cmd === "L") {
      out += `${cmd} ${pt(num(), num())} `;
    } else if (cmd === "C") {
      out += `C ${pt(num(), num())} ${pt(num(), num())} ${pt(num(), num())} `;
    } else if (cmd === "Q") {
      out += `Q ${pt(num(), num())} ${pt(num(), num())} `;
    } else if (cmd === "A") {
      const rx = num() * scale;
      const ry = num() * scale;
      const xr = num() + rotDeg;
      const la = num();
      const sw = num();
      out += `A ${rx.toFixed(1)} ${ry.toFixed(1)} ${xr.toFixed(1)} ${la} ${sw} ${pt(num(), num())} `;
    } else {
      i++;
    }
  }
  return out;
}
