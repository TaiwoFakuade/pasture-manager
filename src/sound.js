// Sound for Pasture Manager: small synthesized effects, no audio
// files. Every sound is a few oscillators shaped with a gain
// envelope — a goat bleat for the herd call, a soft chime for
// feeding, a coin blip for the market, a bell when market day
// opens, a wooden knock for the gates, and short jingles for the
// win and lose screens.
//
// Browsers only allow audio after a user gesture, so the context
// is created lazily on the first sound (the Start button click
// counts). Mute is remembered in localStorage.

const MUTE_KEY = 'pasture-manager-muted';

export function createSound() {
  let context = null;
  let master = null;
  let muted = false;
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    muted = false;
  }

  // Create (or resume) the audio context on first use.
  function ensureContext() {
    if (muted) return null;
    if (!context) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      context = new AudioCtor();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    }
    if (context.state === 'suspended') context.resume();
    return context;
  }

  // One oscillator note with a quick attack and a smooth decay.
  function tone({ type = 'sine', from, to, start = 0, length = 0.2, volume = 0.2 }) {
    const ctx = ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + length);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + length + 0.05);
  }

  const sound = {
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      try {
        window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
      } catch {
        // Private browsing can refuse storage; mute still works
        // for this session.
      }
      return muted;
    },
    // A goat bleat: a sawtooth that wobbles as it falls in pitch,
    // softened so it reads as an animal, not an alarm.
    bleat() {
      const ctx = ensureContext();
      if (!ctx) return;
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 1.2;
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, t0);
      // The wobble: pitch flutters ~18 times a second while the
      // note slides down, which is what makes it bleat-like.
      for (let i = 0; i < 7; i += 1) {
        const t = t0 + i * 0.05;
        osc.frequency.linearRampToValueAtTime(i % 2 ? 520 : 600, t);
      }
      osc.frequency.linearRampToValueAtTime(380, t0 + 0.38);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.16, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(filter).connect(gain).connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.5);
    },
    // Feeding: a gentle two-note chime.
    chime() {
      tone({ from: 659, length: 0.18, volume: 0.14 });
      tone({ from: 880, start: 0.09, length: 0.24, volume: 0.14 });
    },
    // Market trade: the classic coin blip.
    coin() {
      tone({ type: 'square', from: 988, length: 0.08, volume: 0.07 });
      tone({ type: 'square', from: 1319, start: 0.07, length: 0.22, volume: 0.07 });
    },
    // Market day opens: a hand bell, struck twice.
    bell() {
      tone({ type: 'triangle', from: 880, length: 0.5, volume: 0.18 });
      tone({ type: 'triangle', from: 880, start: 0.28, length: 0.6, volume: 0.18 });
    },
    // Gate swing: a low wooden knock.
    knock() {
      tone({ type: 'triangle', from: 190, to: 120, length: 0.14, volume: 0.22 });
    },
    win() {
      [523, 659, 784, 1047].forEach((note, i) => {
        tone({ type: 'triangle', from: note, start: i * 0.14, length: 0.4, volume: 0.16 });
      });
    },
    lose() {
      [392, 349, 311, 262].forEach((note, i) => {
        tone({ type: 'triangle', from: note, start: i * 0.18, length: 0.45, volume: 0.15 });
      });
    },
  };

  return sound;
}
