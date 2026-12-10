// Extracts an exact filled silhouette SVG (for clip masking) and panel coordinates
// from both built-in SVG templates and real Dielines API SVGs.

function parseViewBox(svgText) {
  const wAttrMatch = svgText.match(/<svg\b[^>]*?\bwidth\s*=\s*["']([^"']+)["']/i);
  const hAttrMatch = svgText.match(/<svg\b[^>]*?\bheight\s*=\s*["']([^"']+)["']/i);
  const rawWidthAttr = wAttrMatch ? wAttrMatch[1].trim() : null;
  const rawHeightAttr = hAttrMatch ? hAttrMatch[1].trim() : null;

  const vbMatch = svgText.match(/viewBox\s*=\s*["']([^"']+)["']/i);
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite)) {
      return {
        minX: parts[0],
        minY: parts[1],
        width: parts[2],
        height: parts[3],
        raw: vbMatch[1].trim(),
        rawWidthAttr: rawWidthAttr || String(parts[2]),
        rawHeightAttr: rawHeightAttr || String(parts[3]),
      };
    }
  }
  const w = rawWidthAttr ? parseFloat(rawWidthAttr) || 800 : 800;
  const h = rawHeightAttr ? parseFloat(rawHeightAttr) || 600 : 600;
  return {
    minX: 0,
    minY: 0,
    width: w,
    height: h,
    raw: `0 0 ${w} ${h}`,
    rawWidthAttr: rawWidthAttr || String(w),
    rawHeightAttr: rawHeightAttr || String(h),
  };
}

export function getSvgUnitScale(rawWidthAttr) {
  if (!rawWidthAttr) return 1;
  const s = rawWidthAttr.trim().toLowerCase();
  if (s.endsWith("pt")) return 96 / 72;
  if (s.endsWith("mm")) return 96 / 25.4;
  if (s.endsWith("cm")) return 96 / 2.54;
  if (s.endsWith("in")) return 96;
  return 1;
}

function getAttr(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i");
  const m = tag.match(re);
  return m ? m[1] : "";
}

// Parse simple M x1 y1 L x2 y2 or M x1 y1 A ... x2 y2 segments from <g id="cut">
function parseSegmentPath(d) {
  const clean = d.trim();
  // Match M x1 y1 L x2 y2
  const lineMatch = clean.match(
    /^M\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)\s*L\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)$/i
  );
  if (lineMatch) {
    return {
      kind: "L",
      x1: Number(lineMatch[1]),
      y1: Number(lineMatch[2]),
      x2: Number(lineMatch[3]),
      y2: Number(lineMatch[4]),
    };
  }

  // Match M x1 y1 A rx ry rot large sweep x2 y2
  const arcMatch = clean.match(
    /^M\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)\s*A\s*([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)[\s,]+([01])[\s,]+([01])[\s,]+([-\d.eE+]+)[\s,]+([-\d.eE+]+)$/i
  );
  if (arcMatch) {
    return {
      kind: "A",
      x1: Number(arcMatch[1]),
      y1: Number(arcMatch[2]),
      rx: Number(arcMatch[3]),
      ry: Number(arcMatch[4]),
      rot: Number(arcMatch[5]),
      large: Number(arcMatch[6]),
      sweep: Number(arcMatch[7]),
      x2: Number(arcMatch[8]),
      y2: Number(arcMatch[9]),
    };
  }

  return null;
}

// Split line segments wherever another segment's endpoint touches their interior (T-junctions)
function splitAtTJunctions(rawSegments) {
  const EPS = 2.0;
  const pts = [];
  for (const s of rawSegments) {
    pts.push({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
  }

  const out = [];
  for (const seg of rawSegments) {
    if (seg.kind !== "L") {
      out.push(seg);
      continue;
    }
    const dx = seg.x2 - seg.x1;
    const dy = seg.y2 - seg.y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) continue;

    const hits = [{ t: 0, x: seg.x1, y: seg.y1 }, { t: 1, x: seg.x2, y: seg.y2 }];
    for (const p of pts) {
      const t = ((p.x - seg.x1) * dx + (p.y - seg.y1) * dy) / lenSq;
      if (t <= 0.005 || t >= 0.995) continue;
      const projX = seg.x1 + t * dx;
      const projY = seg.y1 + t * dy;
      if (Math.hypot(p.x - projX, p.y - projY) <= EPS) {
        hits.push({ t, x: projX, y: projY });
      }
    }

    hits.sort((a, b) => a.t - b.t);
    for (let i = 0; i < hits.length - 1; i++) {
      if (Math.hypot(hits[i + 1].x - hits[i].x, hits[i + 1].y - hits[i].y) > 0.5) {
        out.push({
          kind: "L",
          x1: hits[i].x,
          y1: hits[i].y,
          x2: hits[i + 1].x,
          y2: hits[i + 1].y,
        });
      }
    }
  }
  return out;
}

// Trace the outermost closed loop from unordered cut segments using planar wall-following
function traceOuterLoop(rawSegments) {
  const segments = splitAtTJunctions(rawSegments);
  if (!segments.length) return null;

  const EPS = 2.5; // Tolerance for tiny API rounding gaps
  const nodes = [];

  function getNodeId(x, y) {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i].x - x, nodes[i].y - y) <= EPS) {
        return i;
      }
    }
    nodes.push({ x, y, edges: [] });
    return nodes.length - 1;
  }

  const edges = [];
  for (const seg of segments) {
    const a = getNodeId(seg.x1, seg.y1);
    const b = getNodeId(seg.x2, seg.y2);
    if (a === b) continue;

    // Forward edge a -> b
    const fwdAngle = Math.atan2(nodes[b].y - nodes[a].y, nodes[b].x - nodes[a].x);
    edges.push({ from: a, to: b, angle: fwdAngle, seg, reverse: false });
    nodes[a].edges.push(edges.length - 1);

    // Reverse edge b -> a
    const revAngle = Math.atan2(nodes[a].y - nodes[b].y, nodes[a].x - nodes[b].x);
    edges.push({ from: b, to: a, angle: revAngle, seg, reverse: true });
    nodes[b].edges.push(edges.length - 1);
  }

  if (nodes.length < 3) return null;

  // Pick the leftmost (and topmost) node — guaranteed on the outer hull
  let startNode = 0;
  for (let i = 1; i < nodes.length; i++) {
    if (
      nodes[i].x < nodes[startNode].x - 0.01 ||
      (Math.abs(nodes[i].x - nodes[startNode].x) <= 0.01 &&
        nodes[i].y < nodes[startNode].y)
    ) {
      startNode = i;
    }
  }

  // Pick initial outgoing edge with smallest clockwise angle from straight-up (-PI/2)
  const startEdges = nodes[startNode].edges;
  if (!startEdges.length) return null;

  let currentEdgeIdx = startEdges[0];
  let bestScore = Infinity;
  for (const eIdx of startEdges) {
    let diff = edges[eIdx].angle - (-Math.PI / 2);
    while (diff < 0) diff += Math.PI * 2;
    if (diff < bestScore) {
      bestScore = diff;
      currentEdgeIdx = eIdx;
    }
  }

  const pathCommands = [`M ${nodes[startNode].x} ${nodes[startNode].y}`];
  const visitedEdges = new Set();
  let currEdge = edges[currentEdgeIdx];

  for (let step = 0; step < edges.length + 10; step++) {
    visitedEdges.add(currentEdgeIdx);
    const dest = nodes[currEdge.to];

    if (currEdge.seg.kind === "A") {
      const s = currEdge.seg;
      const sweep = currEdge.reverse ? 1 - s.sweep : s.sweep;
      pathCommands.push(
        `A ${s.rx} ${s.ry} ${s.rot} ${s.large} ${sweep} ${dest.x} ${dest.y}`
      );
    } else {
      pathCommands.push(`L ${dest.x} ${dest.y}`);
    }

    if (currEdge.to === startNode && step > 1) {
      pathCommands.push("Z");
      return pathCommands.join(" ");
    }

    // Wall-follower: choose the sharpest LEFT turn (smallest positive angle from incoming vector)
    // which traces the outer perimeter clockwise in screen coordinates (y-down)
    const incomingAngle = Math.atan2(
      nodes[currEdge.from].y - dest.y,
      nodes[currEdge.from].x - dest.x
    );
    const candidates = dest.edges.filter((idx) => edges[idx].to !== currEdge.from);
    if (!candidates.length) {
      const back = dest.edges[0];
      if (back === undefined) break;
      currentEdgeIdx = back;
      currEdge = edges[currentEdgeIdx];
      continue;
    }

    let nextIdx = candidates[0];
    let minTurn = Infinity;
    for (const cIdx of candidates) {
      let diff = edges[cIdx].angle - incomingAngle;
      while (diff <= 0) diff += Math.PI * 2;
      if (diff < minTurn && !visitedEdges.has(cIdx)) {
        minTurn = diff;
        nextIdx = cIdx;
      }
    }
    currentEdgeIdx = nextIdx;
    currEdge = edges[currentEdgeIdx];
  }

  return null;
}

// Build an exact black-filled silhouette SVG matching the cut outline
export function buildDieCutMaskSvg(svgText) {
  if (!svgText) return null;
  const vb = parseViewBox(svgText);

  // 1. Check for closed cut paths (like our built-in templates)
  const pathTags = svgText.match(/<path\b[^>]*>/gi) || [];
  const closedPaths = [];
  for (const tag of pathTags) {
    const stroke = getAttr(tag, "stroke").toUpperCase();
    const d = getAttr(tag, "d");
    if (!d) continue;
    // Ignore fold/crease lines
    if (stroke === "#00FF00" || stroke === "#0B4635" || getAttr(tag, "stroke-dasharray")) {
      continue;
    }
    if (/Z\s*$/i.test(d.trim())) {
      closedPaths.push(d.trim());
    }
  }

  if (closedPaths.length > 0) {
    // Also close any open flap paths (e.g. dust flaps in tuck-top-box.svg) for full coverage
    const extraFlaps = [];
    for (const tag of pathTags) {
      const stroke = getAttr(tag, "stroke").toUpperCase();
      const d = getAttr(tag, "d");
      if (!d || stroke === "#00FF00" || stroke === "#0B4635" || getAttr(tag, "stroke-dasharray")) {
        continue;
      }
      if (!/Z\s*$/i.test(d.trim()) && d.trim().split(/[ML]/i).length > 3) {
        extraFlaps.push(`${d.trim()} Z`);
      }
    }
    const allPaths = [...closedPaths, ...extraFlaps]
      .map((d) => `<path d="${d}" fill="#000000" stroke="none" />`)
      .join("\n  ");

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.raw}" width="${vb.rawWidthAttr}" height="${vb.rawHeightAttr}">\n  ${allPaths}\n</svg>`;
  }

  // 2. Real Dielines API SVG: trace outer closed boundary from <g id="cut"> segments
  const cutMatch = svgText.match(/<g\b[^>]*id=["']cut["'][^>]*>([\s\S]*?)<\/g>/i);
  const cutSource = cutMatch ? cutMatch[1] : svgText;
  const cutPathTags = cutSource.match(/<path\b[^>]*>/gi) || [];
  const segments = [];
  for (const tag of cutPathTags) {
    const stroke = getAttr(tag, "stroke").toUpperCase();
    if (stroke === "#00FF00" || stroke === "#0B4635") continue;
    const d = getAttr(tag, "d");
    if (!d) continue;
    const seg = parseSegmentPath(d);
    if (seg) segments.push(seg);
  }

  const outerD = traceOuterLoop(segments);
  if (!outerD) return null;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.raw}" width="${vb.rawWidthAttr}" height="${vb.rawHeightAttr}">\n  <path d="${outerD}" fill="#000000" stroke="none" />\n</svg>`;
}

// Cluster nearby numbers (within tolerance) into clean panel grid coordinates
function clusterCoords(values, tol = 4) {
  const sorted = [...values].sort((a, b) => a - b);
  const clusters = [];
  for (const v of sorted) {
    const last = clusters[clusters.length - 1];
    if (last === undefined || Math.abs(v - last.avg) > tol) {
      clusters.push({ sum: v, count: 1, avg: v });
    } else {
      last.sum += v;
      last.count += 1;
      last.avg = last.sum / last.count;
    }
  }
  return clusters.map((c) => c.avg);
}

// Detect packaging panels (front, back, leftSide, rightSide, topFlap) in SVG coordinates
export function extractDieCutPanels(svgText) {
  const vb = parseViewBox(svgText || "");
  const fallback = {
    viewBox: vb,
    bodyTop: vb.minY + vb.height * 0.2,
    bodyBottom: vb.minY + vb.height * 0.8,
    front: {
      x: vb.minX + vb.width * 0.25,
      y: vb.minY + vb.height * 0.2,
      width: vb.width * 0.5,
      height: vb.height * 0.6,
    },
    back: null,
    leftSide: null,
    rightSide: null,
    topFlap: null,
    bottomFlap: null,
  };

  if (!svgText) return fallback;

  // PackForge's own generated die-cuts (lib/dielines) carry exact panel boxes
  const known = svgText.match(/<desc\b[^>]*id=["']packforge-panels["'][^>]*>([\s\S]*?)<\/desc>/i);
  if (known) {
    try {
      const p = JSON.parse(known[1]);
      if (p.front && p.bodyTop !== undefined) {
        return {
          viewBox: vb,
          bodyTop: p.bodyTop,
          bodyBottom: p.bodyBottom,
          front: p.front,
          back: p.back || null,
          leftSide: p.leftSide || null,
          rightSide: p.rightSide || null,
          topFlap: p.topFlap || null,
          bottomFlap: p.bottomFlap || null,
        };
      }
    } catch {
      // fall through to line-based detection
    }
  }

  const vLines = [];
  const hLines = [];

  // Parse <line x1 y1 x2 y2 ...>
  const lineTags = svgText.match(/<line\b[^>]*>/gi) || [];
  for (const tag of lineTags) {
    const x1 = Number(getAttr(tag, "x1"));
    const y1 = Number(getAttr(tag, "y1"));
    const x2 = Number(getAttr(tag, "x2"));
    const y2 = Number(getAttr(tag, "y2"));
    if ([x1, y1, x2, y2].every(Number.isFinite)) {
      if (Math.abs(x1 - x2) <= 2 && Math.abs(y2 - y1) > 25) {
        vLines.push({ x: (x1 + x2) / 2, yMin: Math.min(y1, y2), yMax: Math.max(y1, y2) });
      } else if (Math.abs(y1 - y2) <= 2 && Math.abs(x2 - x1) > 25) {
        hLines.push({ y: (y1 + y2) / 2, xMin: Math.min(x1, x2), xMax: Math.max(x1, x2) });
      }
    }
  }

  // Parse crease <path d="M x1 y1 L x2 y2">
  const creaseMatch = svgText.match(/<g\b[^>]*id=["']crease["'][^>]*>([\s\S]*?)<\/g>/i);
  const creaseSrc = creaseMatch ? creaseMatch[1] : svgText;
  const pathTags = creaseSrc.match(/<path\b[^>]*>/gi) || [];
  for (const tag of pathTags) {
    const stroke = getAttr(tag, "stroke").toUpperCase();
    if (!creaseMatch && stroke !== "#00FF00" && stroke !== "#0B4635") continue;
    const seg = parseSegmentPath(getAttr(tag, "d"));
    if (!seg || seg.kind !== "L") continue;
    if (Math.abs(seg.x1 - seg.x2) <= 2 && Math.abs(seg.y2 - seg.y1) > 25) {
      vLines.push({
        x: (seg.x1 + seg.x2) / 2,
        yMin: Math.min(seg.y1, seg.y2),
        yMax: Math.max(seg.y1, seg.y2),
      });
    } else if (Math.abs(seg.y1 - seg.y2) <= 2 && Math.abs(seg.x2 - seg.x1) > 25) {
      hLines.push({
        y: (seg.y1 + seg.y2) / 2,
        xMin: Math.min(seg.x1, seg.x2),
        xMax: Math.max(seg.x1, seg.x2),
      });
    }
  }

  if (vLines.length < 2) return fallback;

  // Body top & bottom come from the tallest vertical fold lines
  const maxSpan = Math.max(...vLines.map((l) => l.yMax - l.yMin));
  const tallLines = vLines.filter((l) => l.yMax - l.yMin >= maxSpan * 0.75);
  const bodyTop =
    tallLines.reduce((acc, l) => acc + l.yMin, 0) / (tallLines.length || 1);
  const bodyBottom =
    tallLines.reduce((acc, l) => acc + l.yMax, 0) / (tallLines.length || 1);
  const bodyHeight = Math.max(bodyBottom - bodyTop, 40);

  const maxCreaseX = tallLines.length
    ? Math.max(...tallLines.map((l) => l.x))
    : 0;

  // Collect rightmost vertical cut edge (beyond the last crease) for the final panel
  const cutMatchForCols = svgText.match(/<g\b[^>]*id=["']cut["'][^>]*>([\s\S]*?)<\/g>/i);
  const cutCols = [];
  if (cutMatchForCols) {
    const cutTags = cutMatchForCols[1].match(/<path\b[^>]*>/gi) || [];
    for (const tag of cutTags) {
      const seg = parseSegmentPath(getAttr(tag, "d"));
      if (
        seg &&
        seg.kind === "L" &&
        Math.abs(seg.x1 - seg.x2) <= 2 &&
        Math.abs(seg.y2 - seg.y1) >= maxSpan * 0.75 &&
        (seg.x1 + seg.x2) / 2 > maxCreaseX + 10
      ) {
        cutCols.push((seg.x1 + seg.x2) / 2);
      }
    }
  } else {
    const maxHX = hLines.length ? Math.max(...hLines.map((h) => h.xMax)) : null;
    if (maxHX && maxHX > maxCreaseX + 10) cutCols.push(maxHX);
  }

  const cols = clusterCoords(
    [...tallLines.map((l) => l.x), ...cutCols],
    6
  );

  if (cols.length >= 2) {
    const minPanelW = Math.max(25, vb.width * 0.08);
    const panels = [];
    for (let i = 0; i < cols.length - 1; i++) {
      const w = cols[i + 1] - cols[i];
      if (w >= minPanelW) {
        panels.push({ x: cols[i], y: bodyTop, width: w, height: bodyHeight });
      }
    }

    if (panels.length >= 4) {
      // Standard 4-panel box (side, front, side, back) or (back, side, front, side)
      // Pick widest panels as front & back
      const byWidth = [...panels].sort((a, b) => b.width - a.width);
      const wideA = byWidth[0];
      const wideB = byWidth[1];
      // Check which wide panel has a top flap crease above it
      const hasTopFlap = (panel) =>
        hLines.some(
          (h) =>
            h.y < bodyTop - 10 &&
            h.xMin < panel.x + panel.width * 0.8 &&
            h.xMax > panel.x + panel.width * 0.2
        );

      const front = hasTopFlap(wideA)
        ? wideA
        : hasTopFlap(wideB)
        ? wideB
        : panels[1].width >= panels[2].width
        ? panels[1]
        : panels[2];
      const back = front === wideA ? wideB : wideA;
      const narrow = panels.filter((p) => p !== front && p !== back);
      const leftSide = narrow[0] || null;
      const rightSide = narrow[1] || null;

      // Top flap sits above the front (or main) panel; use its crease horizontal span if available
      const flapCrease = hLines.find(
        (h) =>
          h.y < bodyTop - 10 &&
          h.xMin >= front.x - 10 &&
          h.xMax <= front.x + front.width + 10
      );
      const flapX = flapCrease ? flapCrease.xMin : front.x;
      const flapW = flapCrease ? flapCrease.xMax - flapCrease.xMin : front.width;
      const flapY = flapCrease
        ? flapCrease.y + 6
        : Math.max(vb.minY + 12, bodyTop - Math.min(bodyTop - vb.minY, bodyHeight * 0.35));
      const flapH = flapCrease
        ? Math.max(24, bodyTop - flapCrease.y - 12)
        : Math.max(30, Math.min(bodyTop - vb.minY - 12, bodyHeight * 0.32));
      const topFlap = {
        x: flapX,
        y: flapY,
        width: flapW,
        height: flapH,
      };

      // Bottom flap sits below the front (or main) panel
      const bottomCrease = hLines.find(
        (h) =>
          h.y > bodyBottom + 10 &&
          h.xMin >= front.x - 10 &&
          h.xMax <= front.x + front.width + 10
      );
      const bottomAvailH = Math.max(0, vb.minY + vb.height - bodyBottom);
      const bottomFlap = {
        x: bottomCrease ? bottomCrease.xMin : front.x,
        y: bodyBottom + 6,
        width: bottomCrease ? bottomCrease.xMax - bottomCrease.xMin : front.width,
        height: bottomCrease
          ? Math.max(24, bottomCrease.y - bodyBottom - 12)
          : Math.max(0, Math.min(bottomAvailH - 12, bodyHeight * 0.32)),
      };

      return {
        viewBox: vb,
        bodyTop,
        bodyBottom,
        front,
        back,
        leftSide,
        rightSide,
        topFlap: topFlap.height > 28 ? topFlap : null,
        bottomFlap: bottomFlap.height > 24 ? bottomFlap : null,
      };
    }

    if (panels.length >= 1) {
      // Sleeve or pouch
      const byW = [...panels].sort((a, b) => b.width - a.width);
      const widest = byW[0];
      const secondWide = byW.length > 1 && byW[1] !== widest ? byW[1] : null;
      const side = panels.find((p) => p !== widest && p !== secondWide) || null;
      return {
        viewBox: vb,
        bodyTop,
        bodyBottom,
        front: widest,
        back: secondWide,
        leftSide: side,
        rightSide: null,
        topFlap: null,
        bottomFlap: null,
      };
    }
  }

  return fallback;
}
