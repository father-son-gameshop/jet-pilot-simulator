// node src/earth/helicopter.check.js
import assert from "node:assert";
import { updateHelicopterPhysics } from "./helicopter.js";

const make = (flight = {}) => ({
  flying: true,
  input: {},
  telemetry: {},
  flight: { alt: 3, heading: 0, pitch: 0, roll: 0, speed: 0, throttle: 0, onGround: true, ...flight },
});
const air = (flight) => make({ alt: 100, throttle: 0.5, onGround: false, ...flight });
const run = (s, input, secs) => {
  s.input = input;
  for (let n = 0; n < secs * 60; n++) updateHelicopterPhysics(s, 1 / 60, 0);
  return s.flight;
};

assert(run(make(), {}, 2).onGround, "stays down at zero collective");
assert(run(make(), { throttleUp: true }, 3).alt > 8, "collective climbs");
assert(run(air(), { pitchUp: true }, 2).vn > 3, "up arrow flies north at heading 0");
assert(run(air(), { strafeRight: true }, 2).ve > 3, "D slides east at heading 0");
assert(run(air(), { yawLeft: true }, 1).heading > Math.PI, "left arrow turns anticlockwise");
assert(run(air({ heading: Math.PI / 2 }), { pitchUp: true }, 2).ve > 3, "forward follows heading");
assert(run(air({ throttle: 0 }), {}, 8).crashed, "free fall crashes");
const soft = run(air({ alt: 3, vu: -1, throttle: 0.43 }), {}, 8);
assert(soft.onGround && !soft.crashed, "gentle landing");
console.log("helicopter ok");
