// Instrument panel (2D canvas) and synthesised rotor sound.
const KT = 1.94384;
const FT = 3.28084;

export function drawPanel(ctx, w, height, h, view) {
  ctx.clearRect(0, 0, w, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (view.cockpit) {
    ctx.strokeStyle = "#0c0e10";
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(w * 0.04, height);
    ctx.quadraticCurveTo(w * 0.08, -height * 0.12, w * 0.5, 0);
    ctx.quadraticCurveTo(w * 0.92, -height * 0.12, w * 0.96, height);
    ctx.moveTo(w * 0.5, 0);
    ctx.lineTo(w * 0.5, height * 0.14);
    ctx.stroke();
  }

  const top = height - 190;
  ctx.fillStyle = "#121417ee";
  ctx.fillRect(w / 2 - 390, top, 780, 190);

  const text = (s, x, y, size = 13, color = "#cfd6dd") => {
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px ui-monospace, Menlo, monospace`;
    ctx.fillText(s, x, y);
  };
  const dial = (x, y, label, value, unit, fraction) => {
    const a0 = Math.PI * 0.75;
    const a1 = a0 + Math.PI * 1.5 * Math.max(0, Math.min(1, fraction));
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#333a41";
    ctx.beginPath();
    ctx.arc(x, y, 46, a0, a0 + Math.PI * 1.5);
    ctx.stroke();
    ctx.strokeStyle = "#e8edf2";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a1) * 44, y + Math.sin(a1) * 44);
    ctx.stroke();
    text(value, x, y + 22, 17);
    text(`${label} ${unit}`, x, y + 66, 11, "#8a949e");
  };

  const y = top + 85;
  const speed = Math.hypot(h.ve, h.vn) * KT;
  const agl = Math.max(0, h.alt - view.floor) * FT;
  dial(w / 2 - 325, y, "SPEED", speed.toFixed(0), "kt", speed / 100);
  dial(w / 2 - 210, y, "HEIGHT", agl.toFixed(0), "ft", agl / 1000);
  dial(w / 2 + 210, y, "CLIMB", (h.vu * FT * 60).toFixed(0), "fpm", 0.5 + h.vu / 20);
  dial(w / 2 + 325, y, "ROTOR", (h.rpm * 100).toFixed(0), "%", h.rpm / 1.1);

  // Attitude indicator
  ctx.save();
  ctx.translate(w / 2, y);
  ctx.beginPath();
  ctx.arc(0, 0, 70, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(-h.roll);
  const horizon = h.pitch * 110;
  ctx.fillStyle = "#3b82c4";
  ctx.fillRect(-120, -200 + horizon, 240, 200);
  ctx.fillStyle = "#7a5230";
  ctx.fillRect(-120, horizon, 240, 200);
  ctx.fillStyle = "#fff";
  ctx.fillRect(-70, horizon - 1, 140, 2);
  ctx.restore();
  ctx.strokeStyle = "#ffcc33";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 36, y);
  ctx.lineTo(w / 2 - 10, y);
  ctx.moveTo(w / 2 + 10, y);
  ctx.lineTo(w / 2 + 36, y);
  ctx.stroke();

  const deg = ((h.heading * 180) / Math.PI).toFixed(0).padStart(3, "0");
  text(`HDG ${deg}   COLLECTIVE ${(h.collective * 100).toFixed(0)}%   ASSIST ${h.assist ? "ON" : "OFF"}`, w / 2, top + 175);

  ctx.fillStyle = "#121417cc";
  ctx.fillRect(w / 2 - 300, 10, 600, 34);
  text(view.objective, w / 2, 27, 17, "#fff");
  const warning = h.crashed ? `${h.crashed.toUpperCase()} — press R`
    : h.vortex ? "VORTEX RING — fly forward"
    : !h.onGround && h.rpm < 0.85 ? "LOW ROTOR RPM" : "";
  if (warning) text(warning, w / 2, height * 0.3, 26, "#ff5544");
  if (view.message) text(view.message, w / 2, height * 0.2, 19, "#ffe9a8");
  text("E engine  W/S collective  Arrows cyclic  A/D pedals  T assist  C camera  R reset", w / 2, top - 14, 12, "#fff");
}

/** Blade slap (noise pulsed at blade-pass rate) plus turbine whine. Call from a key press. */
export function createSound() {
  const audio = new AudioContext();
  const noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, data) => (data[i] = Math.random() * 2 - 1));
  const source = new AudioBufferSourceNode(audio, { buffer: noise, loop: true });
  const lowpass = new BiquadFilterNode(audio, { type: "lowpass", frequency: 220 });
  const slap = new GainNode(audio, { gain: 0 });
  const beat = new OscillatorNode(audio, { type: "sawtooth", frequency: 0 });
  const depth = new GainNode(audio, { gain: 0 });
  const whine = new OscillatorNode(audio, { type: "triangle", frequency: 100 });
  const whineGain = new GainNode(audio, { gain: 0 });
  source.connect(lowpass).connect(slap).connect(audio.destination);
  beat.connect(depth).connect(slap.gain);
  whine.connect(whineGain).connect(audio.destination);
  [source, beat, whine].forEach((n) => n.start());

  return (rpm, collective) => {
    const t = audio.currentTime;
    beat.frequency.setTargetAtTime(13 * rpm, t, 0.1);
    slap.gain.setTargetAtTime(0.35 * rpm, t, 0.1);
    depth.gain.setTargetAtTime(-rpm * (0.2 + 0.15 * collective), t, 0.1);
    whine.frequency.setTargetAtTime(100 + 700 * rpm, t, 0.2);
    whineGain.gain.setTargetAtTime(0.02 * rpm, t, 0.2);
  };
}
