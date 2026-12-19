"use client";

// Real-time 3D box (three.js). It folds the SAME die-cut pieces that are
// printed: every panel and flap comes from the fold model made by
// lib/dielines (lib/dielines/boxModel.js). Drag to rotate, scroll to zoom.
// - With only the die-cut, the box shows plain card with its fold lines.
// - With artUrl (the finished design, flat), the design is wrapped on the box.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildDieCutMaskSvg } from "../lib/dieCutMask";
import { cropSvgToSheet } from "../lib/dielines/boxModel";
import { drawFaceLabels } from "../lib/dielines/faceLabels";

const CARD_COLOR = "#FAF6EE"; // white board, outside
// The unprinted back of the board: always plain cardboard, whatever the design.
const INSIDE_COLOR = "#C49A6C";

// Print finishes the user can preview (picker at the top of the 3D view)
const FINISHES = {
  plain: { label: "Plain", hint: "The design as printed, no coating", roughness: 0.92, clearcoat: 0, clearcoatRoughness: 0, env: 0.05, bump: 0 },
  matte: { label: "Matte", hint: "Soft matte lamination", roughness: 0.78, clearcoat: 0, clearcoatRoughness: 0, env: 0.2, bump: 0.6 },
  glossy: { label: "Glossy", hint: "Shiny gloss varnish", roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.07, env: 0.7, bump: 0.12 },
};

// Fine paper grain (tiles across the sheet). Used as a bump map, so light
// catches the board a little like real card.
function makeGrainTexture() {
  const n = 256;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const x = c.getContext("2d");
  const img = x.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = 128 + (Math.random() - 0.5) * 70;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Cardboard back: base colour with speckles and faint fibres, so it reads
// as real board and not a flat fill.
function paintCardboard(ctx, W, H) {
  ctx.fillStyle = INSIDE_COLOR;
  ctx.fillRect(0, 0, W, H);
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (Math.random() - 0.5) * 22;
    d[i] += k;
    d[i + 1] += k;
    d[i + 2] += k * 0.8;
  }
  ctx.putImageData(img, 0, 0);
  const fibres = Math.round((W * H) / 900);
  ctx.lineWidth = Math.max(1, W / 1400);
  for (let i = 0; i < fibres; i++) {
    const x0 = Math.random() * W;
    const y0 = Math.random() * H;
    const len = 4 + Math.random() * 14;
    const a = Math.random() * Math.PI;
    ctx.strokeStyle = Math.random() < 0.5 ? "rgba(120,82,45,0.25)" : "rgba(235,205,165,0.25)";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
    ctx.stroke();
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function svgToImage(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  return loadImage(url).finally(() => URL.revokeObjectURL(url));
}

// Paint the outside art and the inside card, both cut to the die-cut silhouette.
// labels: paint FRONT / BACK / SIDE / TOP / BOTTOM on the faces
export async function buildTextures(model, svgText, artUrl, labels = false) {
  const px = artUrl ? 2048 : 1400;
  const lines = cropSvgToSheet(svgText, model, px);
  if (!lines) return null;
  const { pxWidth: W, pxHeight: H } = lines;
  const maskSvg = buildDieCutMaskSvg(svgText);
  const mask = maskSvg ? cropSvgToSheet(maskSvg, model, px) : null;

  const outside = document.createElement("canvas");
  outside.width = W;
  outside.height = H;
  const ctx = outside.getContext("2d");

  if (artUrl) {
    const art = await loadImage(artUrl);
    ctx.drawImage(art, 0, 0, W, H);
  } else {
    // Plain board with soft fold lines, so the user sees which die-cut it is
    ctx.fillStyle = CARD_COLOR;
    ctx.fillRect(0, 0, W, H);
    const styled = lines.svg
      .replace(/#FF0000/gi, "#A39886")
      .replace(/stroke="#00FF00"/gi, 'stroke="#0B4635" stroke-opacity="0.55" stroke-dasharray="6 4"');
    try {
      ctx.drawImage(await svgToImage(styled), 0, 0, W, H);
    } catch {
      /* lines are only decoration */
    }
  }

  if (labels) drawFaceLabels(ctx, model, W / model.flatWidth, { onArt: Boolean(artUrl) });

  const inside = document.createElement("canvas");
  inside.width = W;
  inside.height = H;
  const ictx = inside.getContext("2d");
  paintCardboard(ictx, W, H);

  if (mask) {
    try {
      const maskImg = await svgToImage(mask.svg);
      for (const c of [ctx, ictx]) {
        c.globalCompositeOperation = "destination-in";
        c.drawImage(maskImg, 0, 0, W, H);
        c.globalCompositeOperation = "source-over";
      }
    } catch {
      /* no mask: rectangles still look fine */
    }
  }

  const make = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { outside: make(outside), inside: make(inside) };
}

// Where each piece is hinged, in the flat sheet (x right, y up, mm)
function pivotOf(f) {
  switch (f.hinge) {
    case "right":
      return new THREE.Vector3(f.x + f.w, -f.y, 0);
    case "bottom":
      return new THREE.Vector3(f.x, -(f.y + f.h), 0);
    default: // left, top, root
      return new THREE.Vector3(f.x, -f.y, 0);
  }
}

// Set a piece's fold. Every fold goes inward, so the printed side stays outside.
function applyFold(pivot, f, deg) {
  const a = THREE.MathUtils.degToRad(deg);
  pivot.rotation.set(0, 0, 0);
  if (f.hinge === "left") pivot.rotation.y = a;
  else if (f.hinge === "right") pivot.rotation.y = -a;
  else if (f.hinge === "bottom") pivot.rotation.x = -a;
  else if (f.hinge === "top") pivot.rotation.x = a;
}

function applyFinish(box, key) {
  const fin = FINISHES[key] || FINISHES.matte;
  const m = box.materials[0];
  m.roughness = fin.roughness;
  m.clearcoat = fin.clearcoat;
  m.clearcoatRoughness = fin.clearcoatRoughness;
  m.envMapIntensity = fin.env;
  m.bumpScale = fin.bump;
  m.needsUpdate = true;
}

export function buildBox(model, textures, finish, envMap) {
  const root = new THREE.Group();
  const pivots = new Map();
  const faces = model.faces;
  const byId = new Map(faces.map((f) => [f.id, f]));
  // Grain repeats about every 25 mm of board
  const grain = makeGrainTexture();
  grain.repeat.set(model.flatWidth / 25, model.flatHeight / 25);
  const outsideMat = new THREE.MeshPhysicalMaterial({
    map: textures?.outside || null,
    color: textures ? 0xffffff : CARD_COLOR,
    metalness: 0,
    bumpMap: grain,
    envMap,
    alphaTest: 0.5,
  });
  const insideMat = new THREE.MeshStandardMaterial({
    map: textures?.inside || null,
    color: textures ? 0xffffff : INSIDE_COLOR,
    roughness: 0.95,
    envMap,
    envMapIntensity: 0.5,
    bumpMap: grain,
    bumpScale: 1.2,
    alphaTest: 0.5,
  });

  const edgeMat = new THREE.LineBasicMaterial({ color: 0x2a1f5e, transparent: true, opacity: 0.18 });

  const uvFor = (geo, f) => {
    const uv = geo.attributes.uv;
    const u0 = f.x / model.flatWidth;
    const u1 = (f.x + f.w) / model.flatWidth;
    const v1 = 1 - f.y / model.flatHeight;
    const v0 = 1 - (f.y + f.h) / model.flatHeight;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    }
    uv.needsUpdate = true;
  };

  for (const f of faces) {
    const pivot = new THREE.Group();
    pivot.name = f.id;
    // A piece that sits inside its neighbour (inset > 0) gets a strip on its
    // fold side, as wide as the inset. poseBox() slides and stretches it so
    // the piece always meets its neighbour at the fold: no see-through gap.
    const ins = f.parent && f.fold <= 100 && f.inset > 0 ? f.inset : 0;
    const ext = { ...f };
    if (f.hinge === "left") ext.x -= ins;
    if (f.hinge === "top") ext.y -= ins;
    if (f.hinge === "left" || f.hinge === "right") ext.w += ins;
    else ext.h += ins;
    const geo = new THREE.PlaneGeometry(ext.w, ext.h);
    uvFor(geo, ext);
    const pv = pivotOf(f);
    const c = new THREE.Vector3(ext.x + ext.w / 2 - pv.x, -(ext.y + ext.h / 2) - pv.y, 0);
    const z = ins ? 0 : -(f.inset || 0);

    const out = new THREE.Mesh(geo, outsideMat);
    out.position.set(c.x, c.y, z);
    out.castShadow = true;
    const inGeo = geo.clone();
    inGeo.rotateY(Math.PI);
    const inn = new THREE.Mesh(inGeo, insideMat);
    inn.position.set(c.x, c.y, z - 0.05);
    inn.castShadow = true;
    pivot.add(out, inn);
    if (ins) {
      const depth = f.hinge === "left" || f.hinge === "right" ? f.w : f.h;
      const dir = { left: [1, 0], right: [-1, 0], bottom: [0, 1], top: [0, -1] }[f.hinge];
      pivot.userData.slide = { ins, depth, dir, meshes: [out, inn], base: c.clone() };
    }
    // Thin outline on the four walls so the box shape reads clearly
    if (f.stage === 0 && f.id !== "glue" && f.fold !== 0 || !f.parent) {
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat);
      edges.position.copy(out.position);
      edges.position.z += 0.05;
      pivot.add(edges);
    }
    pivots.set(f.id, pivot);
  }

  for (const f of faces) {
    const pivot = pivots.get(f.id);
    const parent = f.parent ? byId.get(f.parent) : null;
    const p = pivotOf(f);
    if (parent) {
      const pp = pivotOf(parent);
      pivot.position.copy(p.sub(pp));
      pivots.get(parent.id).add(pivot);
    } else {
      root.add(pivot);
      root.userData.rootFace = f;
    }
  }
  const box = { root, pivots, materials: [outsideMat, insideMat, edgeMat], grain };
  applyFinish(box, finish);
  return box;
}

export default function Box3DViewer({
  model,
  svgText,
  artUrl = null,
  className = "",
  autoRotate = true,
  showControls = true,
  initialFold = 1,
  playOnLoad = true,
  height = 320,
  compact = false, // small cards: shorter fold bar, no spin button
  initialFinish = "matte", // plain | matte | glossy
  faceLabels = null, // true / false; null = names on a plain box, off once there is a design
}) {
  const mountRef = useRef(null);
  const stateRef = useRef(null);
  const foldRef = useRef(initialFold);
  const targetFoldRef = useRef(initialFold);
  const [fold, setFold] = useState(initialFold);
  const [spin, setSpin] = useState(autoRotate);
  const [finish, setFinish] = useState(initialFinish);
  const finishRef = useRef(initialFinish);
  const [webglOk, setWebglOk] = useState(true);
  const [namesOn, setNamesOn] = useState(null); // user's own choice from the "Names" button
  const showNames = namesOn ?? faceLabels ?? !artUrl;
  const playedRef = useRef(false);

  // 1. Scene, camera, lights, controls (once)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch {
      setWebglOk(false);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.touchAction = "none";

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 1, 20000);
    camera.position.set(250, 230, 360);

    // Soft room reflections (needed for gloss to shine) + one strong key light
    // so each side of the box gets its own light or shade.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTex = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d0c4, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(-140, 420, 330);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -400;
    sc.right = sc.top = 400;
    sc.far = 2000;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xfff1dd, 1.1);
    rim.position.set(-300, 120, -250);
    scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(4000, 4000),
      new THREE.ShadowMaterial({ opacity: 0.16 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const holder = new THREE.Group();
    scene.add(holder);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.autoRotateSpeed = 1.2;

    const resize = () => {
      const w = mount.clientWidth || 300;
      const h = mount.clientHeight || 300;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // Stop auto-spin as soon as the user grabs the box
    const stopSpin = () => setSpin(false);
    controls.addEventListener("start", stopSpin);
    // Once the user zooms by hand, stop auto-framing
    const onWheel = () => {
      if (stateRef.current) stateRef.current.userZoomed = true;
    };
    renderer.domElement.addEventListener("wheel", onWheel, { passive: true });

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = stateRef.current;
      // Ease the fold toward its target (slider, buttons or play animation)
      const diff = targetFoldRef.current - foldRef.current;
      if (Math.abs(diff) > 0.0005) {
        foldRef.current += diff * 0.12;
        if (s?.box) poseBox(s, foldRef.current);
      }
      // Auto-frame: keep the box (or the flat sheet) filling the view as it
      // folds, until the user zooms with the mouse wheel themselves.
      if (s?.box && !s.userZoomed) {
        const m = s.box.model;
        const { length: L, width: W, height: H } = m.size;
        const fov = (camera.fov * Math.PI) / 180;
        const fit = (h, w) => {
          const byH = h / 2 / Math.tan(fov / 2);
          const byW = w / 2 / Math.tan(fov / 2) / Math.max(camera.aspect, 0.3);
          return Math.max(byH, byW);
        };
        const diag = Math.sqrt(L * L + W * W + H * H);
        const boxDist = fit(diag, diag) * 1.3;
        const flatDist = fit(m.flatHeight * 1.05, m.flatWidth * 1.05) * 1.15;
        const k = Math.min(1, Math.max(0, foldRef.current));
        const ease = k * k * (3 - 2 * k);
        const want = flatDist + (boxDist - flatDist) * ease;
        const cur = camera.position.length();
        if (Math.abs(want - cur) / want > 0.002) {
          camera.position.setLength(cur + (want - cur) * 0.15);
        }
        controls.minDistance = Math.min(boxDist, flatDist) * 0.5;
        controls.maxDistance = Math.max(boxDist, flatDist) * 3;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    stateRef.current = { renderer, scene, camera, controls, holder, ground, key, envTex, box: null };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("start", stopSpin);
      renderer.domElement.removeEventListener("wheel", onWheel);
      controls.dispose();
      const s = stateRef.current;
      if (s?.box) disposeBox(s.box);
      ground.geometry.dispose();
      ground.material.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      stateRef.current = null;
    };
  }, []);

  useEffect(() => {
    const s = stateRef.current;
    if (s) s.controls.autoRotate = spin;
  }, [spin]);

  // 2. (Re)build the box whenever the die-cut, its size or the art changes
  useEffect(() => {
    const s = stateRef.current;
    if (!s || !model || !svgText) return;
    let cancelled = false;
    (async () => {
      let textures = null;
      try {
        textures = await buildTextures(model, svgText, artUrl, showNames);
      } catch {
        textures = null;
      }
      if (cancelled || !stateRef.current) {
        textures?.outside.dispose();
        textures?.inside.dispose();
        return;
      }
      const prev = s.box;
      const built = buildBox(model, textures, finishRef.current, s.envTex);
      built.textures = textures;
      built.model = model;
      s.holder.add(built.root);
      s.box = built;
      if (prev) {
        s.holder.remove(prev.root);
        disposeBox(prev);
      }
      // Frame the camera the first time and when the box size jumps a lot
      const size = Math.max(model.size.length, model.size.width, model.size.height);
      const span = Math.max(size, model.flatWidth * 0.55, model.flatHeight * 0.55);
      if (s.key) {
        const sc = s.key.shadow.camera;
        const pad = Math.max(250, span * 1.4);
        sc.left = sc.bottom = -pad;
        sc.right = sc.top = pad;
        sc.far = Math.max(2000, span * 6);
        sc.updateProjectionMatrix();
      }
      if (!s.lastSpan || Math.abs(span - s.lastSpan) / s.lastSpan > 0.35) {
        const dir = s.camera.position.clone().normalize();
        // First frame only; after that the auto-frame in tick() takes over
        if (!s.lastSpan || s.userZoomed) {
          s.camera.position.copy(dir.multiplyScalar(span * 3));
          s.userZoomed = false;
        }
        s.controls.minDistance = span * 1.1;
        s.controls.maxDistance = span * 6;
        s.lastSpan = span;
      }
      if (playOnLoad && !playedRef.current) {
        playedRef.current = true;
        foldRef.current = 0;
        targetFoldRef.current = 1;
        setFold(1);
      }
      poseBox(s, foldRef.current);
    })();
    return () => {
      cancelled = true;
    };
  }, [model, svgText, artUrl, playOnLoad, showNames]);

  // Switch print finish without rebuilding the box
  useEffect(() => {
    finishRef.current = finish;
    const s = stateRef.current;
    if (s?.box) applyFinish(s.box, finish);
  }, [finish]);

  const setFoldTarget = (v) => {
    targetFoldRef.current = v;
    setFold(v);
  };

  if (!webglOk) {
    return (
      <div className={`flex items-center justify-center text-xs text-ink/60 ${className}`} style={{ height }}>
        3D preview needs WebGL, which this browser has turned off.
      </div>
    );
  }

  return (
    <div className={`relative select-none ${className}`}>
      <div
        ref={mountRef}
        className="w-full cursor-grab active:cursor-grabbing"
        style={{ height }}
        aria-label="3D box preview. Drag to rotate, scroll to zoom."
        role="img"
      />
      {showControls && (
        <div
          role="radiogroup"
          aria-label="Print finish"
          className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-0.5 rounded-full bg-white/85 backdrop-blur border border-primary/10 shadow-sm p-0.5 text-[11px] font-semibold text-primary whitespace-nowrap max-w-[calc(100%-16px)]"
        >
          {Object.entries(FINISHES).map(([id, f]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={finish === id}
              title={f.hint}
              onClick={() => setFinish(id)}
              className={`${compact ? "px-2" : "px-2.5"} py-0.5 rounded-full transition ${finish === id ? "bg-primary text-white" : "hover:bg-primary/10"}`}
            >
              {f.label}
            </button>
          ))}
          <span className="w-px h-3.5 bg-primary/15 mx-0.5 shrink-0" aria-hidden="true" />
          <button
            type="button"
            aria-pressed={showNames}
            title="Show which side is the front, back, sides, top and bottom"
            onClick={() => setNamesOn(!showNames)}
            className={`${compact ? "px-2" : "px-2.5"} py-0.5 rounded-full transition ${showNames ? "bg-accent text-white" : "hover:bg-primary/10"}`}
          >
            Names
          </button>
        </div>
      )}
      {showControls && (
        <div className={`absolute inset-x-2 bottom-2 flex items-center rounded-full bg-white/85 backdrop-blur border border-primary/10 shadow-sm text-[11px] font-semibold text-primary ${compact ? "gap-1 px-1.5 py-1" : "gap-2 px-3 py-1.5"}`}>
          <button
            type="button"
            onClick={() => setFoldTarget(0)}
            className={`px-2 py-0.5 rounded-full transition ${fold < 0.05 ? "bg-primary text-white" : "hover:bg-primary/10"}`}
          >
            Flat
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={fold}
            onChange={(e) => setFoldTarget(Number(e.target.value))}
            aria-label="Fold the box"
            className="flex-1 min-w-0 accent-primary cursor-pointer"
          />
          <button
            type="button"
            onClick={() => setFoldTarget(1)}
            className={`px-2 py-0.5 rounded-full transition ${fold > 0.95 ? "bg-primary text-white" : "hover:bg-primary/10"}`}
          >
            Box
          </button>
          {!compact && (
          <button
            type="button"
            onClick={() => setSpin((v) => !v)}
            title={spin ? "Stop spinning" : "Spin"}
            aria-pressed={spin}
            className={`w-6 h-6 rounded-full flex items-center justify-center transition ${spin ? "bg-primary text-white" : "hover:bg-primary/10"}`}
          >
            ⟳
          </button>
          )}
        </div>
      )}
    </div>
  );
}

// Fold every piece for progress p (0 = flat sheet, 1 = closed box).
// Pieces fold in steps: walls first, then dust flaps, then lids, then tucks.
export function poseBox(s, p) {
  const { box } = s;
  const model = box.model;
  const faces = model.faces;
  const maxStage = Math.max(...faces.map((f) => f.stage || 0));
  const steps = maxStage + 1;
  const ease = (t) => t * t * (3 - 2 * t);
  for (const f of faces) {
    if (!f.parent) continue;
    const local = Math.min(1, Math.max(0, p * steps - (f.stage || 0)));
    const pivot = box.pivots.get(f.id);
    const deg = f.fold * ease(local);
    applyFold(pivot, f, deg);
    const sl = pivot.userData.slide;
    if (sl) {
      // At fold angle a the piece sinks ins*sin(a) into the box and its fold
      // side reaches back ins*cos(a), so that edge always lands right on the
      // neighbouring panel (flat: joined, closed: tucked just inside it).
      const a = THREE.MathUtils.degToRad(deg);
      const e = sl.ins * Math.cos(a);
      const z = -sl.ins * Math.sin(a);
      const scale = (sl.depth + e) / (sl.depth + sl.ins);
      const shift = (sl.ins - e) / 2;
      const [dx, dy] = sl.dir;
      sl.meshes.forEach((m, i) => {
        m.position.set(sl.base.x + dx * shift, sl.base.y + dy * shift, z - i * 0.05);
        m.scale.set(dx ? scale : 1, dy ? scale : 1, 1);
      });
    }
  }

  // Keep the box (or flat sheet) centred and standing on the floor
  const rootFace = box.root.userData.rootFace;
  const { length: L, width: W, height: H } = model.size;
  const boxCenter = new THREE.Vector3(-L / 2, H / 2, W / 2);
  const flatCenter = new THREE.Vector3(
    -(model.flatWidth / 2 - rootFace.x),
    model.flatHeight / 2 - rootFace.y,
    0
  );
  const k = ease(Math.min(1, p * 1.4));
  box.root.position.copy(flatCenter.lerp(boxCenter, k));
  const floor = -(H / 2) * k + -(model.flatHeight / 2) * (1 - k) - 1;
  s.ground.position.y = floor;
  s.controls.target.set(0, 0, 0);
}

export function disposeBox(box) {
  box.root.traverse((o) => {
    if (o.isMesh || o.isLineSegments) o.geometry?.dispose();
  });
  box.materials.forEach((m) => m.dispose());
  box.grain?.dispose();
  box.textures?.outside.dispose();
  box.textures?.inside.dispose();
}
