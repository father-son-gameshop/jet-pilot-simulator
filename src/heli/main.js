import * as Cesium from "cesium";
import "cesium/Build/Cesium/Widgets/widgets.css";
import { createHeli, stepHeli } from "./physics.js";
import { drawPanel, createSound } from "./cockpit.js";

const START = { lat: 37.8039, lon: -122.464, heading: Math.PI / 2 };
const PADS = [
  { name: "Palace of Fine Arts", lat: 37.8021, lon: -122.4488 },
  { name: "Pier 39", lat: 37.8087, lon: -122.4098 },
  { name: "Alcatraz", lat: 37.8267, lon: -122.423 },
  { name: "Ferry Building", lat: 37.7952, lon: -122.3934 },
  { name: "Ballpark", lat: 37.7786, lon: -122.3893 },
  { name: "Twin Peaks", lat: 37.7544, lon: -122.4477 },
];
const PAD_RADIUS = 30;

// Metres from the helicopter's centre-bottom: x forward, y left, z up.
const RED = "#b3261e", WHITE = "#e9ecef", DARK = "#1c1f22", GLASS = "#20394f";
const along = Cesium.Quaternion.fromAxisAngle(Cesium.Cartesian3.UNIT_Y, Math.PI / 2);
const tube = (length, front, back, color) => ({
  cylinder: { length, topRadius: front, bottomRadius: back, material: Cesium.Color.fromCssColorString(color) },
});
const blob = (x, y, z, color) => ({
  ellipsoid: { radii: new Cesium.Cartesian3(x, y, z), material: Cesium.Color.fromCssColorString(color) },
});
const slab = (x, y, z, color) => ({
  box: { dimensions: new Cesium.Cartesian3(x, y, z), material: Cesium.Color.fromCssColorString(color) },
});
const PARTS = [
  { at: [0, 0, 1.5], shape: blob(2.3, 1.05, 1.1, RED) },
  { at: [1.15, 0, 1.6], shape: blob(1.35, 0.98, 0.88, GLASS) },
  { at: [-0.5, 0, 2.45], shape: blob(1.3, 0.6, 0.45, WHITE) },
  { at: [-4.1, 0, 1.8], turn: along, shape: tube(4.6, 0.38, 0.14, RED) },
  { at: [-6.5, 0, 2.3], shape: slab(0.7, 0.12, 1.7, WHITE) },
  { at: [-5.4, 0, 1.8], shape: slab(0.6, 2.2, 0.08, WHITE) },
  { at: [0, 0, 2.95], shape: tube(0.6, 0.12, 0.12, DARK) },
  { at: [0.2, 1.05, 0.08], turn: along, shape: tube(3.8, 0.08, 0.08, DARK) },
  { at: [0.2, -1.05, 0.08], turn: along, shape: tube(3.8, 0.08, 0.08, DARK) },
  { at: [0.9, 0, 0.35], shape: slab(0.12, 2.1, 0.1, DARK) },
  { at: [-0.7, 0, 0.35], shape: slab(0.12, 2.1, 0.1, DARK) },
  { at: [0, 0, 3.25], spin: Cesium.Cartesian3.UNIT_Z, shape: slab(10.4, 0.28, 0.05, DARK) },
  { at: [0, 0, 3.25], spin: Cesium.Cartesian3.UNIT_Z, shape: slab(0.28, 10.4, 0.05, DARK) },
  { at: [-6.5, 0.22, 2.0], spin: Cesium.Cartesian3.UNIT_Y, shape: slab(1.9, 0.05, 0.14, DARK) },
];

const hud = document.getElementById("panel");
const ctx = hud.getContext("2d");
const keys = new Set();
let viewer, heli, sound;
let entities = [], padEntities = [];
let floor = 0, rotorAngle = 0, cameraHeading = START.heading, cockpit = false;
let target = 0, clock = 0, message = "Press E to start the engine.", startHeight = 0;

function reset() {
  const assist = heli?.assist ?? true;
  heli = createHeli(START.lat, START.lon, startHeight, START.heading);
  heli.assist = assist;
  floor = startHeight;
  cameraHeading = START.heading;
  target = 0;
  clock = 0;
  message = "Press E to start the engine.";
}

/** Height of terrain or building roof under a point; keeps the last value while tiles load. */
function surfaceAt(lat, lon, fallback) {
  const point = Cesium.Cartographic.fromDegrees(lon, lat);
  const hit = viewer.scene.sampleHeightSupported
    ? viewer.scene.sampleHeight(point, [...entities.map((e) => e.entity), ...padEntities])
    : undefined;
  return hit ?? viewer.scene.globe.getHeight(point) ?? fallback;
}

function buildWorld() {
  entities = PARTS.map((part) => {
    const pose = { position: new Cesium.Cartesian3(), orientation: new Cesium.Quaternion() };
    const entity = viewer.entities.add({
      position: new Cesium.CallbackPositionProperty(() => pose.position, false),
      orientation: new Cesium.CallbackProperty(() => pose.orientation, false),
      ...part.shape,
    });
    return { part, pose, entity };
  });
  padEntities = PADS.map((pad) =>
    viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(pad.lon, pad.lat),
      ellipse: {
        semiMajorAxis: PAD_RADIUS,
        semiMinorAxis: PAD_RADIUS,
        material: Cesium.Color.ORANGE.withAlpha(0.55),
      },
      label: {
        text: `H  ${pad.name}`,
        font: "600 14px sans-serif",
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        pixelOffset: new Cesium.Cartesian2(0, -24),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    })
  );
}

function poseHelicopter(dt) {
  rotorAngle += heli.crashed ? 0 : heli.rpm * 40 * dt;
  const origin = Cesium.Cartesian3.fromDegrees(heli.lon, heli.lat, heli.alt);
  // Cesium entity heading 0 faces east, so turn it to face north first.
  const hpr = new Cesium.HeadingPitchRoll(heli.heading - Math.PI / 2, heli.pitch, heli.roll);
  const frame = Cesium.Transforms.headingPitchRollToFixedFrame(origin, hpr);
  const attitude = Cesium.Transforms.headingPitchRollQuaternion(origin, hpr);
  for (const { part, pose, entity } of entities) {
    entity.show = !cockpit;
    Cesium.Matrix4.multiplyByPoint(frame, new Cesium.Cartesian3(...part.at), pose.position);
    const local = part.spin ? Cesium.Quaternion.fromAxisAngle(part.spin, rotorAngle) : part.turn;
    Cesium.Quaternion.multiply(attitude, local ?? Cesium.Quaternion.IDENTITY, pose.orientation);
  }
}

function moveCamera(dt) {
  const { camera } = viewer;
  camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
  const lag = Math.atan2(Math.sin(heli.heading - cameraHeading), Math.cos(heli.heading - cameraHeading));
  cameraHeading += lag * Math.min(1, dt * 2.5);
  if (cockpit) {
    camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(heli.lon, heli.lat, heli.alt + 2.2),
      orientation: new Cesium.HeadingPitchRoll(heli.heading, heli.pitch - 0.08, heli.roll),
    });
  } else {
    const centre = Cesium.Cartesian3.fromDegrees(heli.lon, heli.lat, heli.alt + 2);
    camera.lookAtTransform(
      Cesium.Transforms.headingPitchRollToFixedFrame(centre, new Cesium.HeadingPitchRoll(cameraHeading, 0, 0)),
      new Cesium.Cartesian3(0, -24, 7)
    );
  }
}

/** Distance and clock-free bearing to the next pad, and whether we just landed on it. */
function mission() {
  const pad = PADS[target];
  if (!pad) return `All pads done in ${clock.toFixed(0)} s. Press R to fly again.`;
  const north = (pad.lat - heli.lat) * 111320;
  const east = (pad.lon - heli.lon) * 111320 * Math.cos((heli.lat * Math.PI) / 180);
  const distance = Math.hypot(north, east);
  if (heli.touchdown !== null && distance < PAD_RADIUS) {
    const grade = heli.touchdown < 0.8 ? "Butter smooth" : heli.touchdown < 2 ? "Good landing" : "Firm, but safe";
    message = `${grade} at ${pad.name} (${heli.touchdown.toFixed(1)} m/s)`;
    padEntities[target].show = false;
    target++;
    return mission();
  }
  const turn = Math.atan2(east, north) - heli.heading;
  const relative = (Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI;
  const way = Math.abs(relative) < 8 ? "ahead" : `${Math.abs(relative).toFixed(0)}° ${relative > 0 ? "right" : "left"}`;
  return `Pad ${target + 1}/${PADS.length}  ${pad.name}  ${(distance / 1000).toFixed(2)} km  ${way}`;
}

const axis = (plus, minus) => (keys.has(plus) ? 1 : 0) - (keys.has(minus) ? 1 : 0);

let last = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  floor = surfaceAt(heli.lat, heli.lon, floor);
  stepHeli(heli, {
    collective: axis("KeyW", "KeyS"),
    pitch: axis("ArrowUp", "ArrowDown"),
    roll: axis("ArrowRight", "ArrowLeft"),
    pedal: axis("KeyD", "KeyA"),
  }, floor, dt);
  if (!heli.onGround && !heli.crashed && target < PADS.length) {
    clock += dt;
    if (clock < 4) message = "Rotor torque and momentum are real: small inputs.";
    else if (message.startsWith("Rotor")) message = "";
  }
  const objective = mission();
  poseHelicopter(dt);
  moveCamera(dt);
  sound?.(heli.crashed ? 0 : heli.rpm, heli.collective);
  drawPanel(ctx, innerWidth, innerHeight, heli, { cockpit, floor, objective, message });
  requestAnimationFrame(frame);
}

function resize() {
  hud.width = innerWidth * devicePixelRatio;
  hud.height = innerHeight * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}

async function start() {
  const token = import.meta.env.VITE_CESIUM_ION_ACCESS_TOKEN?.trim();
  if (token) Cesium.Ion.defaultAccessToken = token;
  viewer = new Cesium.Viewer("world", {
    animation: false, timeline: false, geocoder: false, homeButton: false, sceneModePicker: false,
    baseLayerPicker: false, navigationHelpButton: false, fullscreenButton: false, infoBox: false,
    selectionIndicator: false,
    baseLayer: Cesium.ImageryLayer.fromProviderAsync(
      Cesium.ArcGisMapServerImageryProvider.fromUrl(
        "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer"
      )
    ),
  });
  viewer.scene.screenSpaceCameraController.enableInputs = false;
  if (token) {
    // Real terrain and city buildings; the flat globe still works if either fails.
    try {
      viewer.terrainProvider = await Cesium.createWorldTerrainAsync();
      viewer.scene.primitives.add(await Cesium.createOsmBuildingsAsync());
      const [ground] = await Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, [
        Cesium.Cartographic.fromDegrees(START.lon, START.lat),
      ]);
      startHeight = ground.height ?? 0;
    } catch (err) {
      console.warn("Cesium Ion unavailable, flying over flat imagery:", err.message);
    }
  }
  reset();
  buildWorld();
  poseHelicopter(0); // before the first render: a part left at the Earth's centre crashes Cesium

  addEventListener("keydown", (e) => {
    if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === "KeyE" && !heli.crashed) {
      heli.engine = !heli.engine;
      sound ??= createSound();
      message = heli.engine ? "Engine on. Wait for rotor 100%, then raise collective (W)." : "Engine off.";
    }
    if (e.code === "KeyT") heli.assist = !heli.assist;
    if (e.code === "KeyC") cockpit = !cockpit;
    if (e.code === "KeyR") {
      reset();
      padEntities.forEach((p) => (p.show = true));
    }
  });
  addEventListener("keyup", (e) => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());
  addEventListener("resize", resize);
  resize();
  window.__heli = { get state() { return heli; } };
  requestAnimationFrame(frame);
}

start().catch((err) => {
  console.error(err);
  document.body.textContent = `Failed to load: ${err.message}`;
});
