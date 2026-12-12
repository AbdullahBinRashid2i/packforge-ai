"use client";

// Renders the finished 3D product (the real folded die-cut box, or the can /
// bottle / pouch) as a picture with a see-through background, at any angle
// and with lights that match the poster scene.
// It reuses the exact same build code as the 3D preview
// (components/Box3DViewer.js and components/Pack3DViewer.js), so the poster
// shows the same box the user designed.

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildTextures, buildBox, poseBox, disposeBox } from "../../components/Box3DViewer";
import { buildArt, buildPack, posePack, disposePack } from "../../components/Pack3DViewer";

let shared = null; // one WebGL renderer for every poster render (browsers limit how many we can have)

function getRenderer() {
  if (shared) return shared;
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  shared = { renderer, envTex };
  return shared;
}

// Build the product once. Returns a handle used by renderProductView().
export async function prepareProduct({ model, svgText, artUrl, finish = "matte" }) {
  const { envTex } = getRenderer();
  const fake = { ground: { position: { y: 0 } }, controls: { target: new THREE.Vector3() } };
  if (model.kind && model.kind !== "box") {
    let art = null;
    try {
      art = await buildArt(model, svgText, artUrl);
    } catch {
      art = null;
    }
    const pack = buildPack(model, art, finish, envTex);
    const s = { ...fake, pack };
    posePack(s, 1);
    return { object: pack.root, dispose: () => disposePack(pack), model };
  }
  let textures = null;
  try {
    textures = await buildTextures(model, svgText, artUrl);
  } catch {
    textures = null;
  }
  const box = buildBox(model, textures, finish, envTex);
  box.textures = textures;
  box.model = model;
  poseBox({ ...fake, box }, 1);
  return { object: box.root, dispose: () => disposeBox(box), model };
}

// Camera direction for a turn (yaw) and tilt (pitch), in degrees.
// yaw 0 = straight at the front, positive = turn to see the right side.
export function viewDirection(yaw, pitch) {
  const y = THREE.MathUtils.degToRad(yaw);
  const p = THREE.MathUtils.degToRad(pitch);
  return new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
}

function colorOf(c, fallback = "#ffffff") {
  try {
    return new THREE.Color(c || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

// Render the product.
// light = { dir: {x, y, z} in screen space (x right, y up, z toward the viewer),
//           color, intensity, sky, ground, rim, rimIntensity }
// Returns a canvas cropped to the product (plus a little margin) and
// where the product sits inside it.
export function renderProductView(handle, { yaw = -28, pitch = 14, light = {}, px = 1024 }) {
  const { renderer } = getRenderer();
  const size = Math.round(Math.max(64, Math.min(2600, px)));
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);

  const scene = new THREE.Scene();
  scene.environment = null;
  const holder = new THREE.Group();
  holder.add(handle.object);
  scene.add(holder);

  // Fit the camera to the product
  const bb = new THREE.Box3().setFromObject(handle.object);
  const sphere = bb.getBoundingSphere(new THREE.Sphere());
  const fov = 24;
  const camera = new THREE.PerspectiveCamera(fov, 1, 1, 50000);
  const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(fov / 2))) * 1.02;
  camera.position.copy(sphere.center).add(viewDirection(yaw, pitch).multiplyScalar(dist));
  camera.lookAt(sphere.center);
  camera.updateMatrixWorld();

  // Screen space -> world space, so "light from upper left of the poster"
  // really lights the upper left of the product from where the camera sees it.
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const back = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2);
  const d = light.dir || { x: -0.6, y: 0.6, z: 0.6 };
  const toWorld = (v) =>
    right.clone().multiplyScalar(v.x).add(up.clone().multiplyScalar(v.y)).add(back.clone().multiplyScalar(v.z)).normalize();

  const keyDir = toWorld(d);
  const key = new THREE.DirectionalLight(colorOf(light.color), 2.4 * (light.intensity ?? 1));
  key.position.copy(sphere.center).add(keyDir.multiplyScalar(dist * 2));
  key.target.position.copy(sphere.center);
  scene.add(key, key.target);

  // Rim light from the opposite side, coloured by the scene accent
  const rimDir = toWorld({ x: -d.x * 0.9, y: Math.max(0.15, d.y * 0.4), z: -0.55 });
  const rim = new THREE.DirectionalLight(colorOf(light.rim, "#ffffff"), 1.6 * (light.rimIntensity ?? 0.6));
  rim.position.copy(sphere.center).add(rimDir.multiplyScalar(dist * 2));
  rim.target.position.copy(sphere.center);
  scene.add(rim, rim.target);

  // Fill: sky colour from above, floor colour bouncing up from below
  scene.add(new THREE.HemisphereLight(colorOf(light.sky, "#ffffff"), colorOf(light.ground, "#888888"), 0.9 * (light.fill ?? 1)));

  renderer.render(scene, camera);

  // Copy out and crop to the visible product
  const full = document.createElement("canvas");
  full.width = full.height = size;
  const fctx = full.getContext("2d", { willReadFrequently: true });
  fctx.drawImage(renderer.domElement, 0, 0);
  const { data } = fctx.getImageData(0, 0, size, size);
  let minX = size, minY = size, maxX = -1, maxY = -1;
  for (let y = 0; y < size; y += 2) {
    const row = y * size * 4;
    for (let x = 0; x < size; x += 2) {
      if (data[row + x * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  holder.remove(handle.object);
  if (maxX < 0) return null;
  minX = Math.max(0, minX - 2);
  minY = Math.max(0, minY - 2);
  maxX = Math.min(size - 1, maxX + 2);
  maxY = Math.min(size - 1, maxY + 2);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d").drawImage(full, minX, minY, w, h, 0, 0, w, h);
  return { canvas: out, width: w, height: h };
}
