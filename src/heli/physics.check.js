// node src/heli/physics.check.js
import assert from "node:assert";
import { createHeli, stepHeli } from "./physics.js";

const make = (o = {}) => Object.assign(createHeli(37.8, -122.4, 0), o);
const air = (o = {}) => make({ alt: 100, rpm: 1, engine: true, collective: 0.55, onGround: false, ...o });
const run = (h, input, secs) => {
  for (let n = 0; n < secs * 60; n++) stepHeli(h, input, 0, 1 / 60);
  return h;
};

assert(run(make(), { collective: 1 }, 3).onGround, "no lift with the engine off");
assert(run(make({ engine: true }), {}, 7).rpm > 0.99, "rotor spools up");
assert(run(make({ engine: true, rpm: 1 }), { collective: 1 }, 4).alt > 5, "collective climbs");
assert(run(air(), { pitch: 1 }, 3).vn > 3, "forward cyclic flies north");
assert(run(air(), { roll: 1 }, 3).ve > 3, "right cyclic slides east");
assert(run(air(), { pedal: -1 }, 1).heading > Math.PI, "left pedal yaws left");
assert(run(air({ assist: false }), {}, 1).heading > 0.2, "torque yaws the nose right");
assert(Math.abs(run(run(air(), { pitch: 1 }, 1), {}, 4).pitch) < 0.05, "assist levels out");
assert(run(air({ assist: false }), { pitch: 1 }, 0.5).pitch < -0.1, "nose goes down");
assert(run(air({ vu: -8 }), {}, 0.1).vortex, "vortex ring in a fast vertical descent");
assert(run(air({ collective: 0 }), {}, 8).crashed, "free fall crashes");

const soft = air({ alt: 1, vu: -1, collective: 0.5 });
let touched = null;
for (let n = 0; n < 600 && touched === null; n++) touched = stepHeli(soft, {}, 0, 1 / 60).touchdown;
assert(touched !== null && !soft.crashed, "gentle landing");

const wall = air({ alt: 20 });
stepHeli(wall, {}, 40, 1 / 60);
assert.equal(wall.crashed, "Building strike");
console.log("physics ok");
