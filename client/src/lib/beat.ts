/**
 * An original eight-beat loop, synthesised in the browser: nothing to download or license.
 * Its playback rate follows the record, so scratching the vinyl scratches the sound.
 */
let ctx: AudioContext | null = null, src: AudioBufferSourceNode | null = null, gain: GainNode | null = null, analyser: AnalyserNode | null = null;
let bins: Uint8Array<ArrayBuffer> | null = null;

async function render(): Promise<AudioBuffer> {
  const bpm = 122, beat = 60 / bpm, len = beat * 16, rate = 44100;
  const c = new OfflineAudioContext(2, Math.ceil(len * rate), rate), out = c.createDynamicsCompressor();
  out.connect(c.destination);
  const env = (t: number, peak: number, decay: number, to: AudioNode = out) => { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + decay); g.connect(to); return g; };
  const noise = c.createBuffer(1, rate / 2, rate), nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const hiss = (t: number, peak: number, decay: number, freq: number) => { const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = freq; s.connect(f).connect(env(t, peak, decay)); s.start(t); s.stop(t + decay); };
  const tone = (t: number, freq: number, type: OscillatorType, peak: number, decay: number, cut: number) => { const o = c.createOscillator(), f = c.createBiquadFilter(); o.type = type; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * 0.3, t + decay); o.connect(f).connect(env(t, peak, decay)); o.start(t); o.stop(t + decay); };
  const duck = c.createGain(); duck.connect(out);
  for (let b = 0; b < 16; b++) {
    const t = b * beat, k = c.createOscillator();
    k.frequency.setValueAtTime(150, t); k.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    k.connect(env(t, 0.95, 0.34)); k.start(t); k.stop(t + 0.36);
    hiss(t + beat / 2, 0.16, 0.09, 8000);
    if (b % 2) hiss(t, 0.22, 0.16, 1800);
    hiss(t + beat * 0.75, 0.05, 0.04, 9000);
    for (const [o, n] of [[0.25, 0], [0.5, 0], [0.75, b % 4 === 3 ? 3 : 0]] as const) tone(t + beat * o, 55 * 2 ** (n / 12), 'sawtooth', 0.3, 0.2, 420);
  }
  // Two suspended chords with an off-beat stab, a nod to gnawa phrasing.
  const chords = [[220, 261.63, 329.63, 392], [174.61, 220, 261.63, 329.63]];
  for (let b = 0; b < 16; b++) if ([0.75, 2.5].some((x) => Math.floor(x) === b % 4)) for (const f of chords[b < 8 ? 0 : 1]) tone(b * beat + (b % 4 === 0 ? 0.75 : 0.5) * beat, f, 'sawtooth', 0.055, 0.5, 2200);
  for (const [b, n] of [[0, 0], [1.5, 3], [3, 5], [4.5, 3], [6, 7], [7.5, 5], [8, 0], [9.5, 3], [11, 5], [12.5, 10], [14, 7], [15, 5]]) tone(b * beat, 440 * 2 ** (n / 12), 'triangle', 0.11, 0.35, 3000);
  return c.startRendering();
}
export async function startBeat() {
  if (!ctx) {
    ctx = new AudioContext();
    gain = ctx.createGain(); gain.gain.value = 0;
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = 0.78;
    bins = new Uint8Array(analyser.frequencyBinCount);
    const buffer = await render();
    src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
    src.connect(gain).connect(analyser).connect(ctx.destination);
    src.start();
  }
  await ctx.resume();
}
/** rate: 1 = normal speed, 0 = stopped. */
export function setRate(rate: number) {
  if (!ctx || !src || !gain || ctx.state !== 'running') return;
  const r = Math.abs(rate);
  src.playbackRate.setTargetAtTime(Math.min(3, Math.max(0.01, r)), ctx.currentTime, 0.02);
  gain.gain.setTargetAtTime(r < 0.03 ? 0 : 0.5, ctx.currentTime, 0.04);
}
export function stopBeat() { void ctx?.suspend(); }
export function spectrum(): Uint8Array | null {
  if (!analyser || !bins || ctx?.state !== 'running') return null;
  analyser.getByteFrequencyData(bins);
  return bins;
}
