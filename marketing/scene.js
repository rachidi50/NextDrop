/* Draws one promo video on a canvas. draw(t) is a pure function of time, so stills and recordings match. */
const W = 1080, H = 1920, canvas = document.querySelector('canvas'), g = canvas.getContext('2d');
const C = { ink: '#08080c', coal: '#14141d', violet: '#8b5cf6', lilac: '#b9a1ff', pink: '#ff2d95', cyan: '#00e5ff', white: '#ffffff', mute: '#b7b7c9' };
const rtl = LANG === 'darija';
const TEXT = {
  fr: {
    dj: { hook: ['DJ, marre des', '« tu peux mettre', 'ma chanson ? »'], qr: ['Un QR code', 'sur votre cabine'], list: ['Le public demande', 'et vote en direct'], tip: ['Un pourboire fait', 'monter le titre'], end: 'Vos soirées, votre file.' },
    guest: { hook: ['Tu veux TA', 'chanson', 'ce soir ?'], qr: ['Scanne le QR', 'du DJ'], list: ['Choisis ton titre', 'et vote'], tip: ['Donne un coup', 'de pouce au DJ'], end: 'Sans appli, sans compte.' },
    now: 'En ce moment', queue: 'La file', tipped: 'Pourboire', soon: 'Bientôt au Maroc', note: 'Démonstration : aucun paiement réel. Un pourboire ne garantit pas le passage du titre.', scan: 'Scannez-moi',
  },
  darija: {
    dj: { hook: ['ديدجي، عييتي من', '"دير ليا', 'الأغنية ديالي"؟'], qr: ['كود QR واحد', 'فوق الطابلة ديالك'], list: ['الناس كيطلبو', 'وكيصوتو مباشرة'], tip: ['البوربوار', 'كيطلع الأغنية'], end: 'السهرة ديالك، الصف ديالك.' },
    guest: { hook: ['بغيتي', 'الأغنية ديالك', 'الليلة؟'], qr: ['سكاني الـQR', 'ديال الديدجي'], list: ['ختار الأغنية', 'وصوت عليها'], tip: ['عاون الديدجي', 'ببوربوار'], end: 'بلا تطبيق، بلا كونط.' },
    now: 'دابا خدامة', queue: 'الصف', tipped: 'بوربوار', soon: 'قريباً ف المغرب', note: 'ديمو: حتى خلاص ماشي حقيقي. البوربوار ما كيضمنش أن الأغنية غادي تخدم.', scan: 'سكانيني',
  },
}[LANG];
const S = TEXT[KIND];
// Made-up tracks: no real artist, title or cover appears in the videos.
const SONGS = [['Casa Nights', 'Yassine K', C.pink], ['Sahara Pulse', 'Nora Beat', C.cyan], ['Medina Groove', 'Sami Vox', C.violet], ['Blue Atlas', 'DJ Rim', C.lilac]];

const clamp = (v) => Math.max(0, Math.min(1, v));
const ease = (v) => 1 - Math.pow(1 - clamp(v), 3);
const pop = (v) => { v = clamp(v); const k = 1.7; return 1 + (k + 1) * Math.pow(v - 1, 3) + k * Math.pow(v - 1, 2); };
const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
const neon = (x0, x1) => { const q = g.createLinearGradient(x0, 0, x1, 0); q.addColorStop(0, C.pink); q.addColorStop(0.55, C.lilac); q.addColorStop(1, C.cyan); return q; };
function text(s, x, y, size, { color = C.white, weight = 700, align = 'center', max = W - 120 } = {}) {
  g.direction = rtl ? 'rtl' : 'ltr';
  g.textAlign = align; g.textBaseline = 'middle'; g.font = `${weight} ${size}px 'Space Grotesk', 'Readex Pro', sans-serif`;
  g.fillStyle = color; g.fillText(s, x, y, max);
}
/** Text placed from the reading side of a box. */
const side = (s, x, w, y, size, o = {}) => text(s, rtl ? x + w : x, y, size, { align: rtl ? 'right' : 'left', max: w, ...o });

function lights(t) {
  g.fillStyle = C.ink; g.fillRect(0, 0, W, H);
  const beat = Math.pow(1 - ((t * 2) % 1), 3); // 120 beats a minute, the same as the music
  g.globalCompositeOperation = 'lighter';
  for (const [x, y, r, rgb, sp] of [[100, 250, 900, '139,92,246', 0.5], [1050, 900, 850, '255,45,149', 0.37], [150, 1750, 800, '0,229,255', 0.43]]) {
    const cx = x + Math.sin(t * sp) * 160, cy = y + Math.cos(t * sp) * 160, q = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    q.addColorStop(0, `rgba(${rgb},${0.3 + beat * 0.08})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(0, 0, W, H);
  }
  for (const [x, rgb, phase] of [[0, '255,45,149', 0], [W, '0,229,255', 2.2]]) {
    g.save(); g.translate(x, -60); g.rotate(Math.sin(t * 0.8 + phase) * 0.42);
    const q = g.createLinearGradient(0, 0, 0, 1900); q.addColorStop(0, `rgba(${rgb},0.3)`); q.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = q; g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.lineTo(330, 1900); g.lineTo(-330, 1900); g.fill(); g.restore();
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 40; i++) {
    g.save(); g.translate((i * 397) % W, ((i * 211 + t * (130 + (i % 5) * 35)) % (H + 60)) - 30); g.rotate(t * (1 + (i % 3)) + i);
    g.globalAlpha = 0.6; box(-7, -11, 14, i % 3 ? 22 : 14, 4, [C.pink, C.cyan, C.lilac][i % 3]); g.restore();
  }
  for (let i = 0; i < 36; i++) {
    const h = 40 + Math.abs(Math.sin(t * (2 + (i % 4)) + i * 1.3)) * 120 + beat * 50;
    g.globalAlpha = 0.35; box(i * 30 + 3, H - h, 22, h + 20, 8, i % 3 === 0 ? C.pink : i % 3 === 1 ? C.violet : C.cyan);
  }
  g.globalAlpha = 1;
}
function mark(cx, cy, s, t) {
  g.lineCap = 'round'; g.lineWidth = 3.6 * s;
  [[4.5, 13, 17, C.white], [10.25, 9.5, 22.5, C.white], [16, 3.5, 28.5, C.violet], [21.75, 9.5, 22.5, C.white], [27.5, 13, 17, C.white]].forEach(([x, a, b, c], i) => {
    const k = 0.82 + 0.18 * Math.abs(Math.sin(t * 5 + i)), mid = (a + b) / 2, half = ((b - a) / 2) * k;
    g.strokeStyle = c; g.beginPath(); g.moveTo(cx + (x - 16) * s, cy + (mid - half - 16) * s); g.lineTo(cx + (x - 16) * s, cy + (mid + half - 16) * s); g.stroke();
  });
}
function lines(list, y, size, t, gradient) {
  list.forEach((l, i) => {
    const k = ease((t - i * 0.18) / 0.45);
    g.globalAlpha = k; text(l, W / 2, y + i * size * 1.18 + (1 - k) * 70, size, { color: gradient && i === list.length - 1 ? neon(160, 920) : C.white, max: W - 110 }); g.globalAlpha = 1;
  });
}
function qrCard(cx, cy, size, t) {
  g.save(); g.translate(cx, cy); const k = pop(t / 0.6); g.scale(k, k);
  g.shadowColor = C.pink; g.shadowBlur = 90; box(-size / 2, -size / 2, size, size, 56, C.white); g.shadowBlur = 0;
  const n = QR.size, cell = (size - 110) / n, o = -(size - 110) / 2;
  g.fillStyle = C.ink;
  QR.data.forEach((on, i) => { if (on) g.fillRect(o + (i % n) * cell, o + Math.floor(i / n) * cell, cell + 0.5, cell + 0.5); });
  const y = o + ((t * 0.55) % 1) * (size - 110); g.globalAlpha = 0.9; box(-size / 2 + 30, y - 5, size - 60, 10, 5, C.cyan); g.globalAlpha = 1;
  g.restore();
}
function cover(x, y, s, color, t, i) {
  box(x, y, s, s, 26, '#22222f');
  for (let b = 0; b < 4; b++) { const h = s * (0.2 + 0.45 * Math.abs(Math.sin(t * 4 + b * 1.7 + i))); box(x + s * 0.2 + b * s * 0.17, y + s / 2 - h / 2, s * 0.09, h, 5, color); }
}
function row(song, x, y, w, t, i, votes, tip) {
  box(x, y, w, 170, 36, tip ? '#2a1330' : C.coal);
  if (tip) { g.lineWidth = 4; g.strokeStyle = C.pink; g.beginPath(); g.roundRect(x, y, w, 170, 36); g.stroke(); }
  const [title, artist, color] = song;
  cover(rtl ? x + w - 148 : x + 22, y + 22, 126, color, t, i);
  g.direction = 'ltr';
  const tx = rtl ? x + 190 : x + 176, tw = w - 370;
  text(title, rtl ? tx + tw : tx, y + 62, 46, { align: rtl ? 'right' : 'left', max: tw });
  text(artist, rtl ? tx + tw : tx, y + 118, 36, { align: rtl ? 'right' : 'left', max: tw, color: C.mute, weight: 500 });
  const px = rtl ? x + 24 : x + w - 174;
  box(px, y + 45, 150, 80, 40, tip ? C.pink : '#262635');
  text(`▲ ${votes}`, px + 75, y + 87, 40, { color: tip ? C.ink : C.white });
}
function queue(t, boosted) {
  const x = 80, w = 920;
  side(boosted ? TEXT.queue : TEXT.now, x + 10, w - 20, 700, 42, { color: C.mute, weight: 500 });
  const votes = [14, 11, 8, 5];
  if (!boosted) {
    SONGS.forEach((s, i) => { const k = ease((t - 0.2 - i * 0.25) / 0.45); g.globalAlpha = k; row(s, x + (1 - k) * (rtl ? -200 : 200), 750 + i * 195, w, t, i, votes[i] + (i === 2 ? Math.floor(clamp((t - 1.4) / 1.4) * 9) : 0)); g.globalAlpha = 1; });
  } else {
    const k = ease((t - 0.9) / 0.7); // the tipped song climbs to the top
    SONGS.forEach((s, i) => { if (i !== 2) row(s, x, 750 + (i + (i < 2 ? k : 0)) * 195, w, t, i, votes[i]); });
    row(SONGS[2], x, 750 + (2 - 2 * k) * 195, w, t, 2, 17, t > 0.7);
    const p = pop((t - 0.35) / 0.5);
    if (t > 0.35) { g.save(); g.translate(W / 2, 1600); g.scale(p, p); g.shadowColor = C.pink; g.shadowBlur = 70; box(-290, -75, 580, 150, 75, C.pink); g.shadowBlur = 0; text(`⚡ ${TEXT.tipped} 20 DH`, 0, 4, 56, { color: C.ink, max: 520 }); g.restore(); }
  }
}
function brand(y, s, t) {
  mark(W / 2 - 215 * s, y, 3.4 * s, t);
  g.direction = 'ltr'; text('NextDrop', W / 2 - 145 * s, y + 4, 96 * s, { align: 'left', max: 520 });
}
const SCENES = [[0, 3.2], [3.2, 6.4], [6.4, 10], [10, 13], [13, 17]];
function draw(t) {
  lights(t);
  const i = Math.max(0, SCENES.findIndex(([a, b]) => t >= a && t < b)), [from, to] = SCENES[i], u = t - from;
  g.save(); g.globalAlpha = 1;
  if (i < 4 && to - t < 0.18) g.translate(0, -((0.18 - (to - t)) / 0.18) * 90);
  if (i === 0) { brand(230, 0.8, t); lines(S.hook, 760, rtl ? 118 : 122, u + 0.12, true); }
  if (i === 1) { lines(S.qr, 300, 100, u, true); qrCard(W / 2, 1050, 700, u - 0.2); if (u > 0.9) text(KIND === 'guest' && LANG === 'fr' ? 'Scanne-moi' : TEXT.scan, W / 2, 1540, 58, { color: C.cyan }); }
  if (i === 2) { lines(S.list, 300, 92, u, true); queue(u, false); }
  if (i === 3) { lines(S.tip, 300, 92, u, true); queue(u, true); }
  if (i === 4) {
    const k = pop(u / 0.6); g.save(); g.translate(W / 2, 650); g.scale(k, k); g.shadowColor = C.violet; g.shadowBlur = 80; box(-180, -180, 360, 360, 90, C.ink); g.shadowBlur = 0; mark(0, 0, 9, t); g.restore();
    g.direction = 'ltr'; text('NextDrop', W / 2, 990, 150);
    lines([S.end], 1150, 62, u - 0.3);
    if (u > 0.8) { const p = pop((u - 0.8) / 0.5); g.save(); g.translate(W / 2, 1350); g.scale(p, p); g.shadowColor = C.pink; g.shadowBlur = 60; box(-360, -70, 720, 140, 70, neon(-360, 360)); g.shadowBlur = 0; text(TEXT.soon, 0, 4, 62, { color: C.ink, max: 660 }); g.restore(); }
    TEXT.note.split(/(?<=\.) /).forEach((l, n) => text(l, W / 2, 1580 + n * 52, 36, { color: C.mute, weight: 500, max: W - 100 }));
  }
  g.restore();
}

/** An original beat made from scratch, so there is no music licence to worry about. */
async function beat(seconds) {
  const a = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100), out = a.createDynamicsCompressor(), master = a.createGain();
  out.connect(master).connect(a.destination);
  master.gain.setValueAtTime(0.85, seconds - 1); master.gain.linearRampToValueAtTime(0, seconds);
  const env = (at, peak, len) => { const n = a.createGain(); n.gain.setValueAtTime(peak, at); n.gain.exponentialRampToValueAtTime(0.001, at + len); n.connect(out); return n; };
  const tone = (at, f, len, peak, type = 'sine', to) => { const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + len * 0.6); o.connect(env(at, peak, len)); o.start(at); o.stop(at + len); };
  const noise = a.createBuffer(1, 44100, 44100); let seed = 7;
  noise.getChannelData(0).forEach((_, i, d) => { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; });
  const hiss = (at, freq, len, peak) => { const s = a.createBufferSource(), f = a.createBiquadFilter(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = freq; s.connect(f).connect(env(at, peak, len)); s.start(at); s.stop(at + len); };
  const bass = [55, 55, 65.41, 49], chords = [[220, 261.63, 329.63], [220, 261.63, 329.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  for (let b = 0; b * 0.5 < seconds; b++) {
    const at = b * 0.5, bar = Math.floor(b / 4) % 4;
    tone(at, 150, 0.35, 0.9, 'sine', 45);
    if (b % 2) hiss(at, 1500, 0.18, 0.35);
    hiss(at + 0.25, 8000, 0.07, 0.25);
    tone(at + 0.25, bass[bar], 0.22, 0.45, 'sawtooth');
    if (b % 4 === 2 || b % 4 === 0) chords[bar].forEach((f) => tone(at + 0.25, f * 2, 0.3, 0.07, 'square'));
  }
  return a.startRendering();
}
async function record() {
  const length = SCENES.at(-1)[1], buffer = await beat(length), a = new AudioContext(), sound = a.createMediaStreamDestination(), src = a.createBufferSource();
  src.buffer = buffer; src.connect(sound);
  draw(0);
  const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...sound.stream.getAudioTracks()]);
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
  if (!type) throw new Error('This browser cannot record MP4');
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 192_000 }), parts = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  await a.resume();
  rec.start(); const start = a.currentTime; src.start();
  await new Promise((done) => { const tick = () => { const t = a.currentTime - start; if (t >= length) return done(); draw(t); requestAnimationFrame(tick); }; tick(); });
  await new Promise((done) => { rec.onstop = done; rec.stop(); });
  const url = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(new Blob(parts, { type: 'video/mp4' })); });
  return url.slice(url.indexOf('base64,') + 7);
}
