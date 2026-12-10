"use client";

// Real-time 3D box (three.js). It folds the SAME die-cut pieces that are
// printed: every panel and flap comes from the fold model made by
// lib/dielines (lib/dielines/boxModel.js). Drag to rotate, scroll to zoom.
// - With only the die-cut, the box shows plain card with its fold lines.
// - With artUrl (the finished design, flat), the design is wrapped on the box.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildDieCutMaskSvg } from "../lib/dieCutMask";
import { cropSvgToSheet } from "../lib/dielines/boxModel";

const CARD_COLOR = "#FAF6EE"; // white board, outside
const INSIDE_COLOR = "#D9C3A0"; // kraft, inside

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
async function buildTextures(model, svgText, artUrl) {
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

  const inside = document.createElement("canvas");
  inside.width = W;
  inside.height = H;
  const ictx = inside.getContext("2d");
  ictx.fillStyle = INSIDE_COLOR;
  ictx.fillRect(0, 0, W, H);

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

function meshCenterOf(f) {
  switch (f.hinge) {
    case "right":
      return new THREE.Vector3(-f.w / 2, -f.h / 2, 0);
    case "bottom":
      return new THREE.Vector3(f.w / 2, f.h / 2, 0);
    default:
      return new THREE.Vector3(f.w / 2, -f.h / 2, 0);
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

function buildBox(model, textures) {
  const root = new THREE.Group();
  const pivots = new Map();
  const faces = model.faces;
  const byId = new Map(faces.map((f) => [f.id, f]));
  const outsideMat = new THREE.MeshStandardMaterial({
    map: textures?.outside || null,
    color: textures ? 0xffffff : CARD_COLOR,
    roughness: 0.62,
    metalness: 0,
    alphaTest: 0.5,
  });
  const insideMat = new THREE.MeshStandardMaterial({
    map: textures?.inside || null,
    color: textures ? 0xffffff : INSIDE_COLOR,
    roughness: 0.9,
    alphaTest: 0.5,
  });

  const edgeMat = new THREE.LineBasicMaterial({ color: 0x0b4635, transparent: true, opacity: 0.18 });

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
    const geo = new THREE.PlaneGeometry(f.w, f.h);
    uvFor(geo, f);
    const c = meshCenterOf(f);
    const z = -(f.inset || 0);

    const out = new THREE.Mesh(geo, outsideMat);
    out.position.set(c.x, c.y, z);
    out.castShadow = true;
    const inGeo = geo.clone();
    inGeo.rotateY(Math.PI);
    const inn = new THREE.Mesh(inGeo, insideMat);
    inn.position.set(c.x, c.y, z - 0.05);
    inn.castShadow = true;
    pivot.add(out, inn);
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
  return { root, pivots, materials: [outsideMat, insideMat, edgeMat] };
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
}) {
  const mountRef = useRef(null);
  const stateRef = useRef(null);
  const foldRef = useRef(initialFold);
  const targetFoldRef = useRef(initialFold);
  const [fold, setFold] = useState(initialFold);
  const [spin, setSpin] = useState(autoRotate);
  const [webglOk, setWebglOk] = useState(true);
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

    scene.add(new THREE.HemisphereLight(0xffffff, 0xe6e0d4, 2.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.3);
    key.position.set(220, 420, 300);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    const sc = key.shadow.camera;
    sc.left = sc.bottom = -400;
    sc.right = sc.top = 400;
    sc.far = 2000;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xfff1dd, 0.6);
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
      controls.update();
      renderer.render(scene, camera);
    };
    tick();

    stateRef.current = { renderer, scene, camera, controls, holder, ground, box: null };
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener("start", stopSpin);
      controls.dispose();
      const s = stateRef.current;
      if (s?.box) disposeBox(s.box);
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
        textures = await buildTextures(model, svgText, artUrl);
      } catch {
        textures = null;
      }
      if (cancelled || !stateRef.current) {
        textures?.outside.dispose();
        textures?.inside.dispose();
        return;
      }
      const prev = s.box;
      const built = buildBox(model, textures);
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
      if (!s.lastSpan || Math.abs(span - s.lastSpan) / s.lastSpan > 0.35) {
        const dir = s.camera.position.clone().normalize();
        s.camera.position.copy(dir.multiplyScalar(span * 3));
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
  }, [model, svgText, artUrl, playOnLoad]);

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
function poseBox(s, p) {
  const { box } = s;
  const model = box.model;
  const faces = model.faces;
  const maxStage = Math.max(...faces.map((f) => f.stage || 0));
  const steps = maxStage + 1;
  const ease = (t) => t * t * (3 - 2 * t);
  for (const f of faces) {
    if (!f.parent) continue;
    const local = Math.min(1, Math.max(0, p * steps - (f.stage || 0)));
    applyFold(box.pivots.get(f.id), f, f.fold * ease(local));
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

function disposeBox(box) {
  box.root.traverse((o) => {
    if (o.isMesh) o.geometry.dispose();
  });
  box.materials.forEach((m) => m.dispose());
  box.textures?.outside.dispose();
  box.textures?.inside.dispose();
}
