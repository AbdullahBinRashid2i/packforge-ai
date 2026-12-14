"use client";

// Home page scene: a sunlit kitchen wall with a wooden shelf of cans,
// bottles and jars, and a counter with four of PackForge's real die-cut boxes.
// - Hover a product: it lifts a little and glows.
// - Click it: it floats to the middle of the screen. Drag to turn it round,
//   click it again (or press Esc) to put it back.
// - Scroll down: the boxes open (their lids and tucks unfold), scroll up: they close.
// - Press and drag a box: it slides along the counter under the pointer.
// The boxes are the same fold models the app prints (lib/dielines), so they
// open exactly like the 3D preview in the editor.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildCustomDieCut } from "../../lib/dielines/boxModel";
import { buildTextures, buildBox } from "../Box3DViewer";

// ---------- What stands where ----------
const SHELF_ITEMS = [
  { id: "can-ember", kind: "can", name: "Ember Cold Brew", type: "Drink can", art: "/home/can-ember.webp", x: -265, shape: "can-wrap" },
  { id: "bottle-terra", kind: "bottle", name: "Terra Olea Olive Oil", type: "Glass bottle", art: "/home/bottle-terra.webp", x: -165, liquid: 0x3d3a12, glass: 0x24301a, shape: "bottle-label" },
  { id: "jar-honey", kind: "jar", name: "Golden Comb Honey", type: "Glass jar", art: "/home/jar-honey.webp", x: -55, liquid: 0xd38a1a, lid: 0x2b2118, shape: "jar-label" },
  { id: "bottle-grove", kind: "bottle", name: "Grove & Co. Juice", type: "Glass bottle", art: "/home/bottle-grove.webp", x: 55, liquid: 0xe0661e, glass: 0xf3c69a, shape: "bottle-label" },
  { id: "jar-berry", kind: "jar", name: "Berry Hearth Preserve", type: "Glass jar", art: "/home/jar-berry.webp", x: 160, liquid: 0x8e1420, lid: 0xc9a25a, shape: "jar-label" },
  { id: "can-sola", kind: "can", name: "Sola Mango Soda", type: "Drink can", art: "/home/can-sola.webp", x: 262, shape: "can-wrap" },
];

const BOX_ITEMS = [
  { id: "box-granola", kind: "box", boxType: "seal-end", size: { length: 92, width: 34, height: 138 }, name: "Oat & Ember Granola", type: "Cereal box", art: "/home/box-granola.webp", base: "#efe1c8", x: -250, z: 70, rot: 0.18 },
  { id: "box-truffle", kind: "box", boxType: "reverse-tuck", size: { length: 72, width: 40, height: 108 }, name: "Cacao Atelier Truffles", type: "Reverse tuck box", art: "/home/box-truffle.webp", base: "#3b2116", x: -95, z: 95, rot: -0.08 },
  { id: "box-cookie", kind: "box", boxType: "tuck-glued-bottom", size: { length: 80, width: 40, height: 120 }, name: "Hearth & Crumb Cookies", type: "Tuck top box", art: "/home/box-cookie.webp", base: "#c9874e", x: 70, z: 80, rot: 0.1 },
  { id: "box-chai", kind: "box", boxType: "hang-tab", size: { length: 64, width: 30, height: 96 }, name: "Saffron & Spice Chai", type: "Hanging tuck box", art: "/home/box-chai.webp", base: "#123c48", x: 225, z: 95, rot: -0.2 },
];

const SHELF_Y = 150; // top of the shelf board (mm)
const SHELF_W = 660;
const SLAB_Y = -120; // top of the counter
const SLAB = { w: 720, d: 230, z: 70 };
const CONTENT = { w: 760, h: 560, cy: 90 }; // size of everything, for fitting the screen

// ---------- Little helpers ----------
const ease = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

function loadTexture(url) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        resolve(t);
      },
      undefined,
      () => resolve(null)
    );
  });
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

// Wood grain painted on a canvas (shelf board and counter)
function woodTexture(light, dark, w = 1024, h = 128) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = light;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const y = Math.random() * h;
    g.strokeStyle = dark;
    g.globalAlpha = 0.05 + Math.random() * 0.12;
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / (60 + i)) * 3 + (Math.random() - 0.5) * 2);
    g.stroke();
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Warm stone for the counter top
function stoneTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#e9dccb";
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${120 + Math.random() * 60},${90 + Math.random() * 40},${60 + Math.random() * 30},${Math.random() * 0.08})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 3, 1 + Math.random() * 3);
  }
  g.strokeStyle = "rgba(150,110,80,0.18)";
  for (let i = 0; i < 6; i++) {
    g.lineWidth = 0.5 + Math.random();
    g.beginPath();
    let x = Math.random() * 512, y = 0;
    g.moveTo(x, y);
    while (y < 512) {
      x += (Math.random() - 0.5) * 40;
      y += 20 + Math.random() * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- Products (cans, bottles, jars) ----------
// The printed label: wraps the front part of the pack (thetaLen radians,
// centred on the front), with the artwork cropped so it is never stretched.
function labelBand(radius, height, y, tex, envMap, opts = {}) {
  const thetaLen = opts.theta ?? Math.PI * 1.4;
  const geo = new THREE.CylinderGeometry(radius, radius, height, 96, 1, true, -thetaLen / 2, thetaLen);
  if (tex?.image) {
    const want = (radius * thetaLen) / height;
    const img = tex.image.width / tex.image.height;
    if (want > img) {
      tex.repeat.set(1, img / want);
      tex.offset.set(0, (1 - img / want) / 2 + (opts.shiftV || 0));
    } else {
      tex.repeat.set(want / img, 1);
      tex.offset.set((1 - want / img) / 2, 0);
    }
  }
  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: opts.roughness ?? 0.82,
    metalness: opts.metalness ?? 0,
    envMap,
    envMapIntensity: opts.env ?? 0.25,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = y;
  m.castShadow = true;
  return m;
}

function lathe(points, mat, segs = 72) {
  const m = new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), segs), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function buildCan(tex, envMap) {
  const g = new THREE.Group();
  const r = 33, h = 122;
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9c5bd, metalness: 0.75, roughness: 0.5, envMap, envMapIntensity: 0.5 });
  g.add(lathe([[0, 0], [26, 0], [31, 2], [r, 8], [r, h - 12], [28, h - 4], [27, h], [24, h + 0.5], [0, h - 2]], metal));
  g.add(labelBand(r + 0.3, h - 22, 8 + (h - 22) / 2 + 2, tex, envMap, { roughness: 0.62, metalness: 0.1, env: 0.35, theta: Math.PI * 1.75 }));
  // ring pull
  const pull = new THREE.Mesh(new THREE.TorusGeometry(6, 1.4, 8, 24), metal);
  pull.rotation.x = Math.PI / 2;
  pull.position.set(0, h + 0.2, 8);
  g.add(pull);
  return { group: g, height: h + 2, radius: r };
}

function buildBottle(tex, envMap, liquidColor, glassColor) {
  const g = new THREE.Group();
  const r = 32;
  const glass = new THREE.MeshPhysicalMaterial({
    color: glassColor,
    roughness: 0.3,
    metalness: 0,
    envMap,
    envMapIntensity: 0.45,
    transparent: true,
    opacity: 0.7,
  });
  const liquid = new THREE.MeshStandardMaterial({ color: liquidColor, roughness: 0.45, envMap, envMapIntensity: 0.3 });
  const outline = [[0, 0], [r - 3, 0], [r, 3], [r, 150], [r - 4, 168], [13, 190], [11, 205], [12, 212], [12, 222], [0, 222]];
  const glassMesh = lathe(outline, glass);
  glassMesh.castShadow = true;
  g.add(glassMesh);
  g.add(lathe([[0, 2], [r - 4, 2], [r - 2, 6], [r - 2, 148], [r - 6, 164], [10, 186], [0, 186]], liquid));
  g.add(labelBand(r + 0.4, 96, 82, tex, envMap, { theta: Math.PI * 1.35 }));
  const cap = new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.75, metalness: 0.1, envMap });
  const c = lathe([[0, 212], [13, 212], [13.5, 236], [0, 236]], cap);
  g.add(c);
  return { group: g, height: 236, radius: r };
}

function buildJar(tex, envMap, liquidColor, lidColor) {
  const g = new THREE.Group();
  const r = 42, h = 96;
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xfff6e8,
    roughness: 0.3,
    envMap,
    envMapIntensity: 0.4,
    transparent: true,
    opacity: 0.3,
  });
  const fill = new THREE.MeshStandardMaterial({ color: liquidColor, roughness: 0.4, envMap, envMapIntensity: 0.3 });
  g.add(lathe([[0, 0], [r - 4, 0], [r, 4], [r, h - 10], [r - 6, h - 2], [r - 6, h], [0, h]], glass));
  g.add(lathe([[0, 2], [r - 5, 2], [r - 2, 6], [r - 2, h - 18], [0, h - 18]], fill));
  g.add(labelBand(r + 0.4, 66, 45, tex, envMap, { theta: Math.PI * 1.15 }));
  const lid = new THREE.MeshStandardMaterial({ color: lidColor, roughness: 0.6, metalness: 0.4, envMap, envMapIntensity: 0.45 });
  g.add(lathe([[0, h - 4], [r - 3, h - 4], [r - 1, h - 2], [r - 1, h + 14], [r - 4, h + 17], [0, h + 17]], lid));
  return { group: g, height: h + 17, radius: r };
}

// ---------- Boxes ----------
// Paints the flat die-cut sheet: the generated artwork on the front and back,
// the brand colour everywhere else, so the folded box looks finished.
async function boxSheetArt(model, item) {
  const k = 2048 / model.flatWidth;
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = Math.round(model.flatHeight * k);
  const g = c.getContext("2d");
  g.fillStyle = item.base;
  g.fillRect(0, 0, c.width, c.height);
  const img = await loadImage(item.art);
  const cover = (f, dim = 0) => {
    const x = f.x * k, y = f.y * k, w = f.w * k, h = f.h * k;
    const s = Math.max(w / img.width, h / img.height);
    const iw = img.width * s, ih = img.height * s;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    if (dim) {
      g.fillStyle = `rgba(0,0,0,${dim})`;
      g.fillRect(x, y, w, h);
    }
    g.restore();
  };
  const face = (id) => model.faces.find((f) => f.id === id);
  if (face("front")) cover(face("front"));
  if (face("back")) cover(face("back"), 0.25);
  // A thin gold line round the sides
  for (const id of ["leftSide", "rightSide"]) {
    const f = face(id);
    if (!f) continue;
    g.fillStyle = "rgba(214,170,96,0.85)";
    g.fillRect(f.x * k, (f.y + f.h * 0.82) * k, f.w * k, 1.4 * k);
    g.fillRect(f.x * k, (f.y + f.h * 0.18) * k, f.w * k, 1.4 * k);
  }
  return c.toDataURL("image/jpeg", 0.9);
}

// Opens the top of the box: amount 0 = closed, 1 = open (tuck, lid and
// dust flaps unfolded). The walls and the bottom stay closed, so the box keeps
// standing on the counter. Same hinge rules as poseBox() in Box3DViewer.
function poseBoxOpen(box, model, amount) {
  const front = model.faces.find((f) => f.id === "front");
  const topEdge = front.y;
  const flapStages = Math.max(...model.faces.map((f) => f.stage || 0));
  for (const f of model.faces) {
    if (!f.parent) continue;
    const pivot = box.pivots.get(f.id);
    const isTop = f.y + f.h <= topEdge + 0.5 && (f.stage || 0) > 0;
    let k = 1;
    if (isTop) {
      // Closing order is dust flaps, lid, tuck. Opening runs it backwards,
      // and the dust flaps only open half way.
      const p = 1 - amount * 0.86;
      k = ease(clamp(p * flapStages - ((f.stage || 1) - 1), 0, 1));
      // Lids tip back a little past upright, like a box someone just opened
      if ((f.stage || 0) >= 2) k = k * 1.35 - 0.35;
    }
    const deg = f.fold * k;
    const a = THREE.MathUtils.degToRad(deg);
    pivot.rotation.set(0, 0, 0);
    if (f.hinge === "left") pivot.rotation.y = a;
    else if (f.hinge === "right") pivot.rotation.y = -a;
    else if (f.hinge === "bottom") pivot.rotation.x = -a;
    else if (f.hinge === "top") pivot.rotation.x = a;
    const sl = pivot.userData.slide;
    if (sl) {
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
  const { length: L, width: W, height: H } = model.size;
  box.root.position.set(-L / 2, H, W / 2);
}

async function makeBox(item, envMap) {
  const cut = buildCustomDieCut(item.boxType, item.size);
  if (!cut.ok) return null;
  const art = await boxSheetArt(cut.model, item);
  const textures = await buildTextures(cut.model, cut.svgText, art);
  const box = buildBox(cut.model, textures, "plain", envMap);
  box.textures = textures;
  box.model = cut.model;
  box.root.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  // The plain card inside reads too dark in warm light
  box.materials[1].color = new THREE.Color(0xf2dcc0);
  poseBoxOpen(box, cut.model, 0);
  const g = new THREE.Group();
  g.add(box.root);
  return { group: g, height: item.size.height, radius: Math.max(item.size.length, item.size.width) / 2, box };
}

// ---------- The component ----------
export default function KitchenShelf({ scrollRef }) {
  const mountRef = useRef(null);
  const tipRef = useRef(null);
  const apiRef = useRef(null);
  const [focused, setFocused] = useState(null);
  const [ready, setReady] = useState(false);
  const [webglOk, setWebglOk] = useState(true);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglOk(false);
      return;
    }
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral tone mapping keeps the label colours true (ACES washed them out)
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "pan-y";
    mount.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 10, 20000);
    const CAM_D = 1400;
    camera.position.set(0, 120, CAM_D);
    camera.lookAt(0, 40, 0);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envMap = pmrem.fromScene(new RoomEnvironment(), 0.08).texture;
    pmrem.dispose();

    // Warm late-afternoon sun from the upper left, soft fill from the room
    // Low warm sun through the window on the left (same side as the light on
    // the wall photo), a weak bounce from the room, nothing shiny.
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x6b4428, 0.55));
    const sun = new THREE.DirectionalLight(0xffdcae, 3.4);
    sun.position.set(-900, 520, 520);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 5;
    Object.assign(sun.shadow.camera, { left: -700, right: 700, top: 600, bottom: -600, near: 10, far: 3000 });
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffeedd, 0.35);
    fill.position.set(700, 150, 500);
    scene.add(fill);

    // Everything that stays in place: shelf, counter, wall shadows
    const world = new THREE.Group();
    scene.add(world);

    const wallShadow = new THREE.Mesh(new THREE.PlaneGeometry(6000, 4000), new THREE.ShadowMaterial({ opacity: 0.3 }));
    wallShadow.position.z = -75;
    wallShadow.receiveShadow = true;
    world.add(wallShadow);

    const woodTex = woodTexture("#8a5a34", "#3a2414");
    woodTex.repeat.set(1, 1);
    const wood = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7, envMap, envMapIntensity: 0.3 });
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(SHELF_W, 22, 130), wood);
    shelf.position.set(0, SHELF_Y - 11, -5);
    shelf.castShadow = shelf.receiveShadow = true;
    world.add(shelf);
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x2a211b, roughness: 0.5, metalness: 0.6 });
    for (const x of [-SHELF_W / 2 + 70, SHELF_W / 2 - 70]) {
      const bracket = new THREE.Mesh(new THREE.BoxGeometry(10, 70, 90), ironMat);
      bracket.position.set(x, SHELF_Y - 57, -25);
      bracket.castShadow = true;
      world.add(bracket);
    }

    const stone = stoneTexture();
    stone.repeat.set(2, 0.7);
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(SLAB.w, 34, SLAB.d),
      new THREE.MeshPhysicalMaterial({ map: stone, color: 0xd8c3a6, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, envMap, envMapIntensity: 0.4 })
    );
    slab.position.set(0, SLAB_Y - 17, SLAB.z);
    slab.receiveShadow = slab.castShadow = true;
    world.add(slab);
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(SLAB.w - 20, 400, SLAB.d - 30), new THREE.MeshStandardMaterial({ map: woodTexture("#6e4528", "#2b190d"), roughness: 0.8 }));
    cabinet.position.set(0, SLAB_Y - 34 - 200, SLAB.z - 10);
    cabinet.receiveShadow = true;
    world.add(cabinet);

    // Soft dark veil behind a product that is in the middle of the screen
    const veil = new THREE.Mesh(
      new THREE.PlaneGeometry(20000, 20000),
      new THREE.MeshBasicMaterial({ color: 0x1d120a, transparent: true, opacity: 0, depthWrite: false })
    );
    veil.position.z = CAM_D * 0.42;
    veil.renderOrder = 5;
    scene.add(veil);

    // ---------- Fit the scene to the screen ----------
    const layout = { s: 1, ox: 0, oy: 0, wide: true, visH: 1, visW: 1 };
    const resize = () => {
      const w = mount.clientWidth || 800;
      const h = mount.clientHeight || 600;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const visH = 2 * CAM_D * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const visW = visH * camera.aspect;
      const wide = w >= 900;
      // Wide screens: the words sit on the left, the scene on the right.
      // Phones: the words on top, the scene below.
      // The scene sits back a little, so it reads as a room and not a close-up
      const areaW = wide ? visW * 0.46 : visW * 0.86;
      const areaH = wide ? visH * 0.66 : visH * 0.48;
      const s = Math.min(areaW / CONTENT.w, areaH / CONTENT.h, 1.05);
      Object.assign(layout, {
        s,
        wide,
        visH,
        visW,
        ox: wide ? visW * 0.21 : 0,
        oy: (wide ? -visH * 0.06 : -visH * 0.2) - CONTENT.cy * s + 40,
      });
      world.scale.setScalar(s);
      world.position.set(layout.ox, layout.oy, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // ---------- Products ----------
    const items = [];
    const homeWorld = (it, out = new THREE.Vector3()) =>
      out.set(layout.ox + it.home.x * layout.s, layout.oy + it.home.y * layout.s, it.home.z * layout.s);

    function addItem(def, built, home) {
      const pivot = new THREE.Group();
      pivot.add(built.group);
      built.group.traverse((o) => {
        if (o.isMesh) o.userData.item = def.id;
      });
      scene.add(pivot);
      const it = {
        def,
        pivot,
        built,
        home,
        hover: 0,
        lift: 0,
        focus: 0,
        spin: new THREE.Euler(0, home.rot || 0, 0),
        userRot: { x: 0, y: 0 },
        open: 0,
        mats: [],
      };
      built.group.traverse((o) => {
        if (o.isMesh && o.material && "emissive" in o.material) it.mats.push(o.material);
      });
      homeWorld(it, pivot.position);
      pivot.scale.setScalar(layout.s);
      pivot.rotation.y = home.rot || 0;
      items.push(it);
    }

    let disposed = false;
    (async () => {
      const builtShelf = await Promise.all(
        SHELF_ITEMS.map(async (d) => {
          const tex = await loadTexture(d.art);
          if (d.kind === "can") return buildCan(tex, envMap);
          if (d.kind === "bottle") return buildBottle(tex, envMap, d.liquid, d.glass);
          return buildJar(tex, envMap, d.liquid, d.lid);
        })
      );
      if (disposed) return;
      SHELF_ITEMS.forEach((d, i) => addItem(d, builtShelf[i], { x: d.x, y: SHELF_Y, z: 0, rot: (i % 2 ? -1 : 1) * 0.12 }));
      setReady(true);
      for (const d of BOX_ITEMS) {
        const b = await makeBox(d, envMap).catch(() => null);
        if (disposed) return;
        if (b) addItem(d, b, { x: d.x, y: SLAB_Y, z: d.z, rot: d.rot });
      }
    })();

    // ---------- Pointer: hover, click, drag ----------
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let hovered = null;
    let focusedIt = null;
    let press = null; // { it, x, y, moved, mode: "drag-box" | "turn" }

    const pick = (e) => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(items.map((i) => i.pivot), true);
      for (const h of hits) {
        let o = h.object;
        while (o && !o.userData.item) o = o.parent;
        if (o) return items.find((i) => i.def.id === o.userData.item) || null;
      }
      return null;
    };

    const setFocus = (it) => {
      focusedIt = it;
      if (it) it.userRot = { x: 0.15, y: 0 };
      window.dispatchEvent(new CustomEvent("pf-shelf-focus", { detail: Boolean(it) }));
      setFocused(it ? { id: it.def.id, name: it.def.name, type: it.def.type, kind: it.def.kind, shape: it.def.boxType || it.def.shape } : null);
    };
    apiRef.current = { close: () => setFocus(null) };

    const slabPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();

    const onDown = (e) => {
      if (e.button !== 0) return;
      const it = pick(e);
      if (focusedIt) {
        press = { it: focusedIt, onItem: it === focusedIt, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, mode: "turn" };
        canvas.setPointerCapture?.(e.pointerId);
        return;
      }
      if (!it) return;
      press = { it, x: e.clientX, y: e.clientY, moved: false, mode: it.def.kind === "box" ? "drag-box" : "click" };
      if (press.mode === "drag-box") {
        canvas.setPointerCapture?.(e.pointerId);
        e.preventDefault();
      }
    };

    const onMove = (e) => {
      if (press) {
        const dist = Math.hypot(e.clientX - press.x, e.clientY - press.y);
        if (dist > 6) press.moved = true;
        if (press.mode === "turn") {
          press.it.userRot.y += (e.clientX - press.lx) * 0.012;
          press.it.userRot.x = clamp(press.it.userRot.x + (e.clientY - press.ly) * 0.008, -1.1, 1.1);
          press.lx = e.clientX;
          press.ly = e.clientY;
          return;
        }
        if (press.mode === "drag-box" && press.moved) {
          const r = canvas.getBoundingClientRect();
          ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
          ray.setFromCamera(ndc, camera);
          slabPlane.constant = -(layout.oy + SLAB_Y * layout.s);
          if (ray.ray.intersectPlane(slabPlane, hit)) {
            const it = press.it;
            const half = Math.max(it.def.size.length, it.def.size.width) / 2;
            it.home.x = clamp((hit.x - layout.ox) / layout.s, -SLAB.w / 2 + half, SLAB.w / 2 - half);
            it.home.z = clamp(hit.z / layout.s, SLAB.z - SLAB.d / 2 + half, SLAB.z + SLAB.d / 2 - half);
            // Boxes do not walk through each other: push the moved box out
            for (const o of items) {
              if (o === it || o.def.kind !== "box") continue;
              const dx = it.home.x - o.home.x, dz = it.home.z - o.home.z;
              const min = half + Math.max(o.def.size.length, o.def.size.width) / 2 + 4;
              const d = Math.hypot(dx, dz) || 0.001;
              if (d < min) {
                it.home.x = clamp(o.home.x + (dx / d) * min, -SLAB.w / 2 + half, SLAB.w / 2 - half);
                it.home.z = clamp(o.home.z + (dz / d) * min, SLAB.z - SLAB.d / 2 + half, SLAB.z + SLAB.d / 2 - half);
              }
            }
          }
          canvas.style.cursor = "grabbing";
          return;
        }
      }
      if (focusedIt) {
        canvas.style.cursor = pick(e) === focusedIt ? "grab" : "zoom-out";
        return;
      }
      const it = pick(e);
      hovered = it;
      canvas.style.cursor = it ? (it.def.kind === "box" ? "grab" : "pointer") : "";
      const tip = tipRef.current;
      if (tip) {
        if (it) {
          tip.style.opacity = "1";
          tip.textContent = it.def.kind === "box" ? `${it.def.name} · click to view, drag to move` : `${it.def.name} · click to view`;
          const r = mount.getBoundingClientRect();
          tip.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
        } else tip.style.opacity = "0";
      }
    };

    const onUp = (e) => {
      const p = press;
      press = null;
      canvas.releasePointerCapture?.(e.pointerId);
      if (!p) return;
      if (p.mode === "turn") {
        // a click (not a drag) anywhere puts the product back
        if (!p.moved) setFocus(null);
        return;
      }
      if (!p.moved) {
        hovered = null;
        if (tipRef.current) tipRef.current.style.opacity = "0";
        setFocus(p.it);
      }
      canvas.style.cursor = "";
    };

    const onLeave = () => {
      if (!press) hovered = null;
      if (tipRef.current) tipRef.current.style.opacity = "0";
    };
    const onKey = (e) => {
      if (e.key === "Escape" && focusedIt) setFocus(null);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);
    window.addEventListener("keydown", onKey);

    // ---------- Scroll: open and close the boxes ----------
    let scrollOpen = 0;
    const readScroll = () => {
      const el = scrollRef?.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const range = Math.max(1, r.height - window.innerHeight);
      scrollOpen = clamp(-r.top / (range * 0.8), 0, 1);
    };
    readScroll();
    window.addEventListener("scroll", readScroll, { passive: true });

    // ---------- Animation ----------
    const clock = new THREE.Clock();
    const tmp = new THREE.Vector3();
    const focusPos = new THREE.Vector3();
    const qTarget = new THREE.Quaternion();
    const eTarget = new THREE.Euler();
    const warm = new THREE.Color(0xff9a3c);
    let visible = true;
    const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting));
    io.observe(mount);
    let raf = 0;

    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      veil.material.opacity = damp(veil.material.opacity, focusedIt ? 0.55 : 0, 8, dt);

      for (const it of items) {
        const isF = it === focusedIt;
        const isH = it === hovered && !focusedIt;
        it.focus = damp(it.focus, isF ? 1 : 0, 7, dt);
        it.hover = damp(it.hover, isH ? 1 : 0, 12, dt);
        homeWorld(it, tmp);
        tmp.y += it.hover * 8 * layout.s;

        // Where it floats when chosen: the middle of the screen, a little
        // in front of the veil, big enough to see the label
        const fd = CAM_D * 0.42;
        const visH = 2 * (CAM_D - fd) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const fScale = (visH * (layout.wide ? 0.5 : 0.42)) / Math.max(it.built.height, it.built.radius * 2.2);
        focusPos.set(0, 120 - (it.built.height * fScale) / 2 + Math.sin(t * 1.4) * 4, fd + 40);
        if (layout.wide) focusPos.x = 0;
        const k = ease(it.focus);
        it.pivot.position.lerpVectors(tmp, focusPos, k);
        // a gentle arc on the way, so it lifts off the shelf
        it.pivot.position.z += Math.sin(Math.PI * it.focus) * 60;
        const sNow = layout.s * (1 + it.hover * 0.06);
        it.pivot.scale.setScalar(sNow + (fScale - sNow) * k);

        // Turning: home angle on the shelf, the user's angle when chosen
        if (isF && !press && !reduceMotion) it.userRot.y += dt * 0.25;
        eTarget.set(isF ? it.userRot.x : 0, isF ? it.userRot.y + (it.home.rot || 0) * 0.2 : (it.home.rot || 0) + it.hover * 0.15, 0);
        qTarget.setFromEuler(eTarget);
        it.pivot.quaternion.slerp(qTarget, 1 - Math.exp(-10 * dt));
        it.pivot.renderOrder = isF ? 10 : 0;

        // Warm glow on hover
        const glow = it.hover * 0.12;
        for (const m of it.mats) {
          m.emissive.copy(warm);
          m.emissiveIntensity = glow;
        }

        // Boxes: open with the scroll; a chosen box opens a little more
        if (it.built.box) {
          const target = Math.max(scrollOpen, isF ? 0.15 : 0);
          const next = damp(it.open, target, 6, dt);
          if (Math.abs(next - it.open) > 0.0005) {
            it.open = next;
            poseBoxOpen(it.built.box, it.built.box.model, it.open);
          }
        }
      }
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("scroll", readScroll);
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      scene.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => {
            m.map?.dispose();
            m.dispose();
          });
        }
      });
      envMap.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, [scrollRef]);

  if (!webglOk) return null;

  return (
    <div className="absolute inset-0">
      <div ref={mountRef} className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`} />
      <div
        ref={tipRef}
        className="pf-glass-warm pointer-events-none absolute left-0 top-0 z-10 rounded-full px-3 py-1.5 text-xs font-semibold text-[#3b2414] opacity-0 transition-opacity"
        aria-hidden="true"
      />
      {focused && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 z-20 flex justify-center px-4">
          <div className="pf-glass-warm pf-pop-in pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl px-5 py-3 text-[#3b2414]">
            <div className="text-left">
              <p className="text-sm font-bold">{focused.name}</p>
              <p className="text-xs text-[#3b2414]/65">{focused.type} · drag to turn · click to put back</p>
            </div>
            <Link href={`/create?box=${focused.shape}`} className="pf-btn-warm inline-flex min-h-10 items-center rounded-full px-4 text-sm font-bold">
              Design a {focused.kind === "box" ? "box" : focused.kind} like this
            </Link>
            <button type="button" onClick={() => apiRef.current?.close()} className="inline-flex min-h-10 items-center rounded-full border border-[#3b2414]/20 px-4 text-sm font-semibold hover:bg-white/40 cursor-pointer">
              Put back
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
