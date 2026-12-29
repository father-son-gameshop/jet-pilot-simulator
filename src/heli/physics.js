// Helicopter flight model, plain numbers only (checked by physics.check.js).
// pitch < 0 is nose down, roll > 0 is right bank, heading and yaw rate are clockwise.
// alt is the height of the skids; floor is the height of whatever is under them.
const G = 9.81;
const M_PER_DEG = 111320;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, goal, dt, tau) => v + (goal - v) * Math.min(1, dt / tau);

export function createHeli(lat, lon, alt, heading = 0) {
  return {
    lat, lon, alt, heading, pitch: 0, roll: 0,
    p: 0, q: 0, r: 0, ve: 0, vn: 0, vu: 0,
    collective: 0, rpm: 0, engine: false, assist: true,
    onGround: true, vortex: false, crashed: null, touchdown: null,
  };
}

export function stepHeli(h, input, floor, dt) {
  h.touchdown = null;
  if (h.crashed) return h;
  const { collective = 0, pitch = 0, roll = 0, pedal = 0 } = input;

  h.rpm = clamp(h.rpm + (h.engine ? dt / 7 : -dt / 12), 0, 1);
  h.collective = clamp(h.collective + collective * 0.35 * dt, 0, 1);

  const power = h.rpm * h.rpm;
  const speed = Math.hypot(h.ve, h.vn);
  const agl = Math.max(0, h.alt - floor);
  const groundEffect = 1 + 0.12 * Math.max(0, 1 - agl / 10);
  const translationalLift = 1 + 0.12 * clamp((speed - 6) / 10, 0, 1);
  h.vortex = !h.onGround && h.vu < -6 && speed < 12 && h.collective > 0.2;
  const thrust = h.collective * 1.8 * G * power * groundEffect * translationalLift * (h.vortex ? 0.6 : 1);

  if (h.onGround) {
    h.alt = floor;
    h.pitch = h.roll = h.p = h.q = h.r = 0;
  } else {
    // Cyclic commands a tilt rate. Assist also pulls back toward level when the stick is free.
    const level = (angle) => (h.assist ? -1.2 * angle : 0);
    h.q = approach(h.q, pitch ? -pitch * 0.55 * power : level(h.pitch), dt, 0.3);
    h.p = approach(h.p, roll ? roll * 0.7 * power : level(h.roll), dt, 0.25);
    const limit = h.assist ? 0.38 : 0.75;
    h.pitch = clamp(h.pitch + h.q * dt, -limit, limit);
    h.roll = clamp(h.roll + h.p * dt, -limit, limit);
    const torque = h.collective * power * (h.assist ? 0.08 : 0.9);
    h.r = approach(h.r, pedal * 1.1 * power + torque, dt, 0.35);
    h.heading = (h.heading + h.r * dt + Math.PI * 2) % (Math.PI * 2);
  }

  const forward = thrust * -Math.sin(h.pitch) * Math.cos(h.roll);
  const right = thrust * Math.sin(h.roll);
  const up = thrust * Math.cos(h.pitch) * Math.cos(h.roll) - G;
  if (h.onGround && up <= 0) return h;
  h.onGround = false;

  const sin = Math.sin(h.heading);
  const cos = Math.cos(h.heading);
  const drag = 0.03 + 0.0018 * speed;
  h.ve += (forward * sin + right * cos - drag * h.ve) * dt;
  h.vn += (forward * cos - right * sin - drag * h.vn) * dt;
  h.vu += (up - 0.5 * h.vu) * dt;

  const before = h.alt;
  h.alt += h.vu * dt;
  h.lat += (h.vn * dt) / M_PER_DEG;
  h.lon += (h.ve * dt) / (M_PER_DEG * Math.cos((h.lat * Math.PI) / 180));

  if (h.alt > floor) return h;

  const across = Math.hypot(h.ve, h.vn);
  if (floor - before > 2) h.crashed = "Building strike";
  else if (h.vu < -3.5) h.crashed = "Hard landing";
  else if (across > 4) h.crashed = "Skids caught: too fast across the ground";
  else if (Math.abs(h.pitch) > 0.18 || Math.abs(h.roll) > 0.18) h.crashed = "Rotor strike: land level";
  else h.touchdown = -h.vu;
  h.alt = floor;
  h.ve = h.vn = h.vu = 0;
  h.onGround = true;
  return h;
}
