// Little sound effects. Each one is synthesised in code, so no files are needed;
// a pet can replace any of them with its own file via "sounds" in pet.json:
//   "sounds": { "click": "meow.ogg", "helper": "pop.mp3" }
/* global window, Audio, AudioContext */
(function () {
  let ac = null;
  let snoring;
  function stopSnore() {
    if (!snoring) return;
    snoring.gain.gain.setTargetAtTime(0,ac.currentTime,0.025);
    snoring = null;
  }
  let enabled = false;
  let volume = 0.5;
  let custom = {}; // name -> URL

  function ctx() {
    if (!ac) ac = new AudioContext();
    return ac;
  }

  // one short tone that slides from f0 to f1
  function tone(f0, f1, dur, type = 'sine', gain = 0.25, delay = 0) {
    const a = ctx(); const t = a.currentTime + delay;
    const o = a.createOscillator(); const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * volume, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, gain = 0.2, freq = 1200, delay = 0) {
    const a = ctx(); const t = a.currentTime + delay;
    const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
    const g = a.createGain(); g.gain.value = gain * volume;
    src.connect(f).connect(g).connect(a.destination);
    src.start(t);
  }

  const SYNTH = {
    click: () => { tone(520, 880, 0.12, 'sine', 0.22); },
    happy: () => { tone(660, 990, 0.1, 'triangle', 0.18); tone(880, 1320, 0.12, 'triangle', 0.16, 0.09); },
    helper: () => { tone(300, 900, 0.08, 'sine', 0.2); },
    land: () => { tone(160, 60, 0.18, 'sine', 0.35); noise(0.08, 0.15, 400); },
    lift: () => { tone(500, 760, 0.15, 'triangle', 0.18); },
    whee: () => { tone(400, 1400, 0.35, 'sawtooth', 0.06); },
    morph: () => { noise(0.35, 0.25, 900); tone(300, 1200, 0.3, 'sine', 0.12); },
    snore: () => {
      const a = ctx(), t = a.currentTime;
      const source = a.createBufferSource(), gain = a.createGain();
      const sample = a.createBuffer(1, Math.ceil(a.sampleRate*1.8), a.sampleRate);
      const data = sample.getChannelData(0);
      let phase = 0, air = 0;
      for (let i=0; i<data.length; i++) {
        const s = i/a.sampleRate, swell = Math.sin(Math.PI*s/1.8);
        phase += 2*Math.PI*(108 + 43*swell + 4*Math.sin(56*s))/a.sampleRate;
        air += 0.075*(Math.random()*2-1-air);
        data[i] = swell*swell*(air + 0.15*Math.sin(phase)*(0.7+0.3*Math.sin(s*57)));
      }
      source.buffer = sample;
      gain.gain.value = volume*0.42;
      source.connect(gain).connect(a.destination);
      snoring = {gain};
      source.onended = () => { if (snoring?.gain === gain) snoring = null; };
      source.start(t);
    },
    yawn: () => { tone(420, 220, 0.9, 'triangle', 0.12); },
    chime: () => { tone(880, 880, 0.35, 'sine', 0.2); tone(1320, 1320, 0.5, 'sine', 0.16, 0.18); },
    sneeze: () => { noise(0.05, 0.1, 2500); noise(0.18, 0.3, 1800, 0.15); },
    eat: () => { noise(0.06, 0.12, 700); noise(0.06, 0.12, 700, 0.12); },
    key: () => { noise(0.025, 0.08, 3000); },
    sing: () => { [523, 587, 659, 784].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.12, i * 0.24)); },
    flap: () => { noise(0.1, 0.12, 500); },
    puff: () => { noise(0.3, 0.2, 800); },
  };

  window.Sound = {
    stopSnore,
    configure({ on, vol, files, baseUrl }) {
      enabled = !!on;
      if (!enabled || vol === 0) stopSnore();
      if (vol != null) volume = Math.max(0, Math.min(1, vol));
      custom = {};
      for (const [k, f] of Object.entries(files || {})) custom[k] = baseUrl + f;
    },
    play(name) {
      if (!enabled) return;
      try {
        if (custom[name]) { const a = new Audio(custom[name]); a.volume = volume; a.play().catch(() => {}); return; }
        if (SYNTH[name]) SYNTH[name]();
      } catch (e) { /* sound is optional */ }
    },
    names: Object.keys(SYNTH),
  };
}());
