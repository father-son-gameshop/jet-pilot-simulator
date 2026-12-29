// Helicopter flight model. No Cesium, so it can be checked in plain Node.
// pitch < 0 is nose down, roll > 0 is right bank, heading is clockwise from north.
import { PHYSICS } from "./constants.js";

const G = 9.81;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, goal, step) => v + clamp(goal - v, -step, step);
const axis = (pos, neg) => (pos ? 1 : 0) - (neg ? 1 : 0);

export const isHelicopter = (state) => state.aircraft === "helicopter";

export function updateHelicopterPhysics(state, dt, terrainAlt) {
  const f = state.flight;
  if (!state.flying || state.paused || f.crashed) return;
  const i = state.input;
  const floor = terrainAlt + PHYSICS.GROUND_CLEARANCE;

  f.ve ??= 0;
  f.vn ??= 0;
  f.vu ??= 0;
  f.throttle = clamp(f.throttle + axis(i.throttleUp, i.throttleDown) * 0.45 * dt, 0, 1);

  if (f.onGround) {
    f.alt = floor;
    f.pitch = f.roll = 0;
  } else {
    // ArrowUp (pitchUp) pushes the stick forward: nose down.
    f.pitch = approach(f.pitch, -axis(i.pitchUp, i.pitchDown) * 0.4, 0.8 * dt);
    f.roll = approach(f.roll, axis(i.strafeRight, i.strafeLeft) * 0.45, 1.0 * dt);
    f.heading = (f.heading + axis(i.yawRight, i.yawLeft) * 1.2 * dt + Math.PI * 2) % (Math.PI * 2);
  }

  const groundEffect = 1 + 0.12 * Math.max(0, 1 - (f.alt - floor) / 8);
  const thrust = f.throttle * 2 * G * groundEffect;
  const forward = thrust * -Math.sin(f.pitch) * Math.cos(f.roll);
  const right = thrust * Math.sin(f.roll);
  const up = thrust * Math.cos(f.pitch) * Math.cos(f.roll) - G;

  if (!f.onGround || up > 0) {
    f.onGround = false;
    const sin = Math.sin(f.heading);
    const cos = Math.cos(f.heading);
    f.ve += (forward * sin + right * cos - 0.08 * f.ve) * dt;
    f.vn += (forward * cos - right * sin - 0.08 * f.vn) * dt;
    f.vu += (up - 0.6 * f.vu) * dt;
    f.alt += f.vu * dt;

    if (f.alt <= floor) {
      const tilted = Math.abs(f.pitch) > 0.2 || Math.abs(f.roll) > 0.2;
      if (f.vu < -4 || Math.hypot(f.ve, f.vn) > 5 || tilted) {
        f.crashed = true;
        state.status = "Helicopter crashed — pick an airport to reset.";
      }
      f.alt = floor;
      f.ve = f.vn = f.vu = 0;
      f.onGround = true;
    }
  }

  f.speed = Math.hypot(f.ve, f.vn);
  state.telemetry.agl = f.alt - terrainAlt;
  state.telemetry.terrainAlt = terrainAlt;
  state.telemetry.groundspeedKt = f.speed * 1.94384;

  return { horizontal: f.speed, course: Math.atan2(f.ve, f.vn), dt };
}
