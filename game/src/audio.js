// Lantern Labyrinth sound: everything is synthesised with WebAudio — no
// audio files. A soft night pad underlies footsteps, pickup chimes, wisp
// stings and the level-complete jingle. Audio starts on the first user
// gesture (browser policy) and M toggles mute.

/** Create the sound engine. All methods are safe no-ops before unlock(). */
export function createSoundEngine() {
  let context = null;
  let master = null;
  let muted = false;
  let padTimer = null;
  let padStep = 0;

  /** Chord roots for the ambient pad: a slow, wistful minor progression. */
  const padChords = [
    [110.0, 164.81, 261.63], // A2 E3 C4
    [87.31, 130.81, 220.0], // F2 C3 A3
    [98.0, 146.83, 246.94], // G2 D3 B3
    [82.41, 123.47, 196.0], // E2 B2 G3
  ];

  function ensureContext() {
    if (context) return true;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return false;
    context = new AudioCtor();
    master = context.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(context.destination);
    return true;
  }

  /** One enveloped oscillator note. */
  function tone({ freq, endFreq = null, type = 'sine', start = 0, duration = 0.2, volume = 0.2 }) {
    if (!context || muted) return;
    const t0 = context.currentTime + start;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, t0);
    if (endFreq) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    oscillator.connect(gain).connect(master);
    oscillator.start(t0);
    oscillator.stop(t0 + duration + 0.05);
  }

  /** A short filtered noise burst — footsteps, bumps, whooshes. */
  function noise({ start = 0, duration = 0.08, volume = 0.08, filterFreq = 800 }) {
    if (!context || muted) return;
    const t0 = context.currentTime + start;
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = context.createGain();
    gain.gain.value = volume;
    source.connect(filter).connect(gain).connect(master);
    source.start(t0);
  }

  /** Start the ambient pad loop (one soft chord every four seconds). */
  function startPad() {
    if (padTimer || !context) return;
    const playChord = () => {
      const chord = padChords[padStep % padChords.length];
      padStep += 1;
      for (const freq of chord) {
        tone({ freq, type: 'triangle', duration: 4.4, volume: 0.045 });
        tone({ freq: freq * 2, type: 'sine', duration: 4.4, volume: 0.012 });
      }
      // A distant night bird / chime sparkle, now and then.
      if (Math.random() < 0.4) {
        tone({ freq: 1568 + Math.random() * 600, duration: 0.5, volume: 0.015, start: 1.2 + Math.random() * 2 });
      }
    };
    playChord();
    padTimer = window.setInterval(playChord, 4000);
  }

  return {
    /** Call from the first click/keypress so the browser allows audio. */
    unlock() {
      if (ensureContext() && context.state === 'suspended') context.resume();
      startPad();
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    footstep() {
      noise({ duration: 0.055, volume: 0.035, filterFreq: 520 });
    },
    bump() {
      tone({ freq: 92, endFreq: 64, type: 'triangle', duration: 0.09, volume: 0.10 });
      noise({ duration: 0.05, volume: 0.03, filterFreq: 300 });
    },
    fireflyPickup(combo = 0) {
      const base = 880 * Math.pow(2, Math.min(combo, 8) / 12);
      tone({ freq: base, duration: 0.22, volume: 0.14 });
      tone({ freq: base * 1.5, duration: 0.3, volume: 0.10, start: 0.06 });
    },
    oilPickup() {
      tone({ freq: 392, type: 'triangle', duration: 0.18, volume: 0.14 });
      tone({ freq: 587, type: 'triangle', duration: 0.26, volume: 0.14, start: 0.09 });
    },
    wispHit() {
      tone({ freq: 720, endFreq: 180, type: 'sawtooth', duration: 0.35, volume: 0.07 });
      noise({ duration: 0.25, volume: 0.05, filterFreq: 1600 });
    },
    lowOilWarning() {
      tone({ freq: 1175, duration: 0.12, volume: 0.06 });
      tone({ freq: 1175, duration: 0.12, volume: 0.06, start: 0.16 });
    },
    levelComplete() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        tone({ freq, type: 'triangle', duration: 0.55, volume: 0.16, start: i * 0.13 });
      });
      tone({ freq: 1318.5, duration: 0.9, volume: 0.10, start: 0.55 });
    },
    gameOver() {
      [392, 329.63, 261.63, 196].forEach((freq, i) => {
        tone({ freq, type: 'triangle', duration: 0.6, volume: 0.14, start: i * 0.22 });
      });
    },
    uiClick() {
      tone({ freq: 660, duration: 0.07, volume: 0.08 });
    },
  };
}
