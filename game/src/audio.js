// Sound, synthesised in code with WebAudio — no audio files, no network. The context
// is created on the first gesture (browsers forbid sound before one), and every call is
// guarded so a headless run or a muted tab never throws.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let lastThud = 0;

  function ensure() {
    if (context) return true;
    try {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function unlock() {
    if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!context || muted) return;
    const t = context.currentTime;
    const osc = context.createOscillator();
    const g = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, gain, cutoff) {
    if (!context || muted) return;
    const t = context.currentTime;
    const len = Math.max(1, Math.floor(context.sampleRate * dur));
    const buffer = context.createBuffer(1, len, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = context.createBufferSource();
    src.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = context.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(t);
  }

  return {
    unlock,
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    /** A wooden knock when a part is placed. */
    place() {
      tone(220, 0.08, 'triangle', 0.25, 140);
      noise(0.05, 0.12, 1800);
    },
    /** A thud on a hard landing; strength 0..1. Throttled so a pile does not rumble. */
    thud(strength) {
      const now = performance.now();
      if (now - lastThud < 70) return;
      lastThud = now;
      tone(90 + strength * 60, 0.12, 'sine', 0.15 + strength * 0.3, 45);
      noise(0.08, 0.08 + strength * 0.15, 500);
    },
    /** A beam snapping. */
    crack() {
      noise(0.09, 0.25, 3200);
      tone(320, 0.06, 'square', 0.08, 180);
    },
    pop() {
      tone(600, 0.07, 'sine', 0.3, 1200);
      noise(0.04, 0.15, 4000);
    },
    boom() {
      noise(0.5, 0.5, 300);
      tone(70, 0.45, 'sine', 0.5, 30);
    },
    /** A little chime when a ball scores. */
    chime() {
      tone(523, 0.18, 'sine', 0.25);
      setTimeout(() => tone(659, 0.18, 'sine', 0.25), 90);
      setTimeout(() => tone(784, 0.3, 'sine', 0.3), 180);
    },
  };
}
