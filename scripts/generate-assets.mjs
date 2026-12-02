import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const audioDir = path.join(root, 'assets', 'audio');
const artDir = path.join(root, 'assets', 'artwork');
const imagesDir = path.join(root, 'assets', 'images');

fs.mkdirSync(audioDir, { recursive: true });
fs.mkdirSync(artDir, { recursive: true });
fs.mkdirSync(imagesDir, { recursive: true });

// ---------------------------------------------------------------------------
// 1. Minimal pure-Node PNG encoder (RGBA)
// ---------------------------------------------------------------------------
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writePng(filePath, width, height, pixelFn) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = pixelFn(x, y, width, height);
      const off = rowStart + 1 + x * 4;
      raw[off] = Math.max(0, Math.min(255, Math.round(r)));
      raw[off + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[off + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[off + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function mix(a, b, t) {
  const u = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * u,
    a[1] + (b[1] - a[1]) * u,
    a[2] + (b[2] - a[2]) * u,
  ];
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function generateArtworkCover(filePath, spec) {
  const c1 = hexToRgb(spec.bg1);
  const c2 = hexToRgb(spec.bg2);
  const c3 = hexToRgb(spec.glow);
  const accent = hexToRgb(spec.accent);

  writePng(filePath, 512, 512, (x, y, w, h) => {
    const nx = x / w;
    const ny = y / h;
    const dx = nx - 0.5;
    const dy = ny - 0.5;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const angle = Math.atan2(dy, dx);

    // Multi-stop diagonal mesh base
    let col = mix(c1, c2, nx * 0.6 + ny * 0.5);

    // Secondary radial glow blob
    const gx = nx - spec.orbX;
    const gy = ny - spec.orbY;
    const gDist = Math.sqrt(gx * gx + gy * gy);
    const glowAmt = Math.exp(-gDist * gDist * 7.5) * 0.85;
    col = mix(col, c3, glowAmt);

    // Subtle secondary highlight orb
    const hx = nx - (1 - spec.orbX);
    const hy = ny - (1 - spec.orbY * 0.7);
    const hDist = Math.sqrt(hx * hx + hy * hy);
    col = mix(col, accent, Math.exp(-hDist * hDist * 11) * 0.45);

    // Editorial geometric motif based on style index
    if (spec.motif === 'rings') {
      const wave = Math.sin(dist * 46 - angle * 2) * 0.5 + 0.5;
      const mask = smoothstep(0.44, 0.14, dist) * smoothstep(0.06, 0.11, dist);
      col = mix(col, accent, wave * mask * 0.35);
      const ring1 = Math.exp(-Math.pow((dist - 0.28) * 90, 2));
      const ring2 = Math.exp(-Math.pow((dist - 0.18) * 110, 2));
      col = mix(col, [255, 255, 255], (ring1 * 0.35 + ring2 * 0.25));
    } else if (spec.motif === 'waves') {
      for (let i = 0; i < 4; i++) {
        const yTarget = 0.36 + i * 0.08 + Math.sin(nx * 7 + i * 1.4) * 0.045;
        const line = Math.exp(-Math.pow((ny - yTarget) * 130, 2));
        col = mix(col, accent, line * (0.55 - i * 0.08));
      }
    } else if (spec.motif === 'horizon') {
      const sunDist = Math.sqrt(Math.pow(nx - 0.5, 2) + Math.pow(ny - 0.46, 2));
      const sun = smoothstep(0.24, 0.225, sunDist);
      const stripes = ny > 0.46 ? (Math.sin(ny * 140) > 0.2 ? 1 : 0.15) : 1;
      col = mix(col, accent, sun * stripes * 0.75);
      const horizonLine = Math.exp(-Math.pow((ny - 0.62) * 160, 2));
      col = mix(col, [255, 255, 255], horizonLine * 0.35);
    } else {
      // Prism / orbital grid
      const rotX = dx * Math.cos(0.5) - dy * Math.sin(0.5);
      const rotY = dx * Math.sin(0.5) + dy * Math.cos(0.5);
      const diamond = Math.abs(rotX) + Math.abs(rotY);
      const border = Math.exp(-Math.pow((diamond - 0.27) * 95, 2));
      const inner = Math.exp(-Math.pow((diamond - 0.16) * 110, 2));
      col = mix(col, [255, 255, 255], border * 0.45 + inner * 0.22);
      const centerGlow = Math.exp(-dist * dist * 22);
      col = mix(col, accent, centerGlow * 0.55);
    }

    // Fine film grain & subtle vignette for Spotify-grade depth
    const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    const grain = ((hash - Math.floor(hash)) - 0.5) * 9;
    const vig = 1 - smoothstep(0.32, 0.88, dist) * 0.36;

    return [col[0] * vig + grain, col[1] * vig + grain, col[2] * vig + grain, 255];
  });
}

// ---------------------------------------------------------------------------
// 2. Polyphonic musical WAV synthesizer (22050 Hz, 16-bit mono PCM)
// ---------------------------------------------------------------------------
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function softWave(phase, warmth = 0.25) {
  return (
    Math.sin(phase) * (1 - warmth) +
    Math.sin(phase * 2) * (warmth * 0.55) +
    Math.sin(phase * 3) * (warmth * 0.18)
  );
}

function writeWav(filePath, samples, sampleRate) {
  const dataSize = samples.length * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function generateMusicTrack(filePath, spec) {
  const sampleRate = 22050;
  const duration = spec.durationSec;
  const totalSamples = Math.floor(sampleRate * duration);
  const dry = new Float32Array(totalSamples);

  const beatSec = 60 / spec.bpm;
  const stepSec = beatSec / 2; // eighth-note grid
  const chordBars = spec.chords.length;

  // Pre-render pads & arpeggio/bass per sample cleanly
  let bassPhase = 0;
  const padPhases = [0, 0, 0, 0];
  let arpPhase = 0;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatSec;
    const barPos = beatPos / 4;
    const chordIdx = Math.floor(barPos) % chordBars;
    const chord = spec.chords[chordIdx];

    // Smooth crossfade at chord boundaries
    const barFrac = barPos - Math.floor(barPos);
    const padEnv =
      Math.min(1, barFrac * 8) * Math.min(1, (1 - barFrac) * 8 * 0.4 + 0.6);

    // Warm pad (4-note voicing)
    let pad = 0;
    for (let n = 0; n < chord.length; n++) {
      const freq = midiToFreq(chord[n]);
      padPhases[n] += (2 * Math.PI * freq) / sampleRate;
      pad += softWave(padPhases[n], spec.warmth) * (0.11 / chord.length);
    }

    // Bass root note (one octave lower) with subtle pulse
    const bassFreq = midiToFreq(chord[0] - 12);
    bassPhase += (2 * Math.PI * bassFreq) / sampleRate;
    const beatFrac = beatPos - Math.floor(beatPos);
    const bassPulse = spec.drivingBass
      ? 0.55 + 0.45 * Math.exp(-beatFrac * 3.5)
      : 0.75 + 0.25 * Math.sin(t * 2.2);
    const bass =
      (Math.sin(bassPhase) * 0.8 + Math.sin(bassPhase * 2) * 0.2) *
      0.16 *
      bassPulse;

    // Melodic arpeggio / electric pluck on 8th-note grid
    const stepIdx = Math.floor(t / stepSec);
    const stepFrac = (t - stepIdx * stepSec) / stepSec;
    const patternNoteIdx = spec.arpPattern[stepIdx % spec.arpPattern.length];
    const arpMidi = chord[patternNoteIdx % chord.length] + 12;
    const arpFreq = midiToFreq(arpMidi);
    arpPhase += (2 * Math.PI * arpFreq) / sampleRate;
    const arpAttack = Math.min(1, stepFrac * 18);
    const arpDecay = Math.exp(-stepFrac * spec.arpDecay);
    const arpActive = spec.arpPattern[stepIdx % spec.arpPattern.length] >= 0 ? 1 : 0;
    const arp =
      softWave(arpPhase, 0.35) * arpAttack * arpDecay * 0.14 * arpActive;

    // Gentle soft kick + shaker groove when enabled
    let drums = 0;
    if (spec.kick) {
      const kickEnv = Math.exp(-beatFrac * 18);
      const kickPitch = 52 + 88 * Math.exp(-beatFrac * 34);
      drums += Math.sin(2 * Math.PI * kickPitch * beatFrac * beatSec) * kickEnv * 0.16;
    }
    if (spec.hat && stepIdx % 2 === 1) {
      const hatEnv = Math.exp(-stepFrac * 24);
      const noise = Math.sin(i * 12.9898) * 43758.5453;
      const nVal = (noise - Math.floor(noise)) * 2 - 1;
      drums += nVal * hatEnv * 0.03;
    }

    // Master fade in / fade out (0.8s)
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, (duration - t) / 1.2);
    dry[i] = (pad * padEnv + bass + arp + drums) * fadeIn * fadeOut;
  }

  // Add subtle warm slapback echo / room ambience
  const delaySamples = Math.floor(sampleRate * (stepSec * 1.5));
  const wet = new Float32Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const delayed = i >= delaySamples ? dry[i - delaySamples] * 0.28 : 0;
    const delayed2 = i >= delaySamples * 2 ? dry[i - delaySamples * 2] * 0.12 : 0;
    wet[i] = Math.tanh((dry[i] + delayed + delayed2) * 1.15) * 0.88;
  }

  writeWav(filePath, wet, sampleRate);
}

const tracks = [
  {
    id: 1,
    name: 'Midnight Autobahn',
    bg1: '#0B1026',
    bg2: '#321450',
    glow: '#9D4EDD',
    accent: '#00F5D4',
    orbX: 0.32,
    orbY: 0.34,
    motif: 'horizon',
    bpm: 112,
    durationSec: 26,
    chords: [
      [50, 57, 60, 65], // Dm7
      [46, 53, 57, 62], // Bbmaj7
      [48, 55, 60, 64], // C
      [45, 52, 57, 60], // Am7
    ],
    arpPattern: [0, 2, 1, 3, 2, 1, 3, 2],
    arpDecay: 4.5,
    warmth: 0.38,
    drivingBass: true,
    kick: true,
    hat: true,
  },
  {
    id: 2,
    name: 'Velvet Rain',
    bg1: '#15192B',
    bg2: '#283655',
    glow: '#4D7EA8',
    accent: '#F4A261',
    orbX: 0.68,
    orbY: 0.32,
    motif: 'waves',
    bpm: 78,
    durationSec: 26,
    chords: [
      [53, 57, 60, 64], // Fmaj7
      [52, 55, 59, 62], // Em7
      [50, 53, 57, 60], // Dm7
      [48, 52, 55, 59], // Cmaj7
    ],
    arpPattern: [0, 1, 3, 2, 1, 2, 3, 0],
    arpDecay: 3.4,
    warmth: 0.22,
    drivingBass: false,
    kick: true,
    hat: false,
  },
  {
    id: 3,
    name: 'Glass Horizon',
    bg1: '#081C15',
    bg2: '#1B4332',
    glow: '#2D6A4F',
    accent: '#52B788',
    orbX: 0.48,
    orbY: 0.42,
    motif: 'rings',
    bpm: 70,
    durationSec: 28,
    chords: [
      [48, 55, 62, 64], // Cadd9
      [45, 52, 59, 60], // Am9
      [53, 60, 64, 67], // Fmaj9
      [43, 50, 57, 59], // G6
    ],
    arpPattern: [0, 2, 3, 1, 0, 3, 2, 1],
    arpDecay: 2.6,
    warmth: 0.16,
    drivingBass: false,
    kick: false,
    hat: false,
  },
  {
    id: 4,
    name: 'Neon Mirage',
    bg1: '#1A0826',
    bg2: '#6B0F49',
    glow: '#FF006E',
    accent: '#FFBE0B',
    orbX: 0.72,
    orbY: 0.58,
    motif: 'prism',
    bpm: 120,
    durationSec: 25,
    chords: [
      [45, 52, 57, 60], // Am7
      [43, 50, 55, 59], // G6
      [41, 48, 53, 57], // Fmaj7
      [40, 47, 52, 55], // Em7
    ],
    arpPattern: [0, 3, 2, 1, 3, 2, 0, 2],
    arpDecay: 5.5,
    warmth: 0.42,
    drivingBass: true,
    kick: true,
    hat: true,
  },
  {
    id: 5,
    name: 'Cedar & Strings',
    bg1: '#23160E',
    bg2: '#5C341F',
    glow: '#BC6C25',
    accent: '#DDA15E',
    orbX: 0.35,
    orbY: 0.52,
    motif: 'waves',
    bpm: 92,
    durationSec: 25,
    chords: [
      [55, 59, 62, 66], // Gmaj7
      [52, 55, 59, 62], // Em7
      [48, 55, 59, 64], // Cmaj7
      [50, 57, 62, 66], // D6
    ],
    arpPattern: [0, 1, 2, 3, 2, 1, 2, 3],
    arpDecay: 4.0,
    warmth: 0.2,
    drivingBass: false,
    kick: false,
    hat: false,
  },
  {
    id: 6,
    name: 'Orbital Drift',
    bg1: '#071426',
    bg2: '#0F3460',
    glow: '#00B4D8',
    accent: '#90E0EF',
    orbX: 0.55,
    orbY: 0.35,
    motif: 'rings',
    bpm: 102,
    durationSec: 26,
    chords: [
      [52, 59, 62, 66], // Em9
      [48, 55, 59, 62], // Cmaj9
      [50, 57, 60, 64], // D9sus4
      [47, 54, 59, 62], // Bm7
    ],
    arpPattern: [0, 2, 3, 2, 1, 3, 0, 2],
    arpDecay: 4.8,
    warmth: 0.28,
    drivingBass: true,
    kick: true,
    hat: true,
  },
  {
    id: 7,
    name: 'Amber Sunset',
    bg1: '#2B0D16',
    bg2: '#7A2034',
    glow: '#E76F51',
    accent: '#F4A261',
    orbX: 0.42,
    orbY: 0.44,
    motif: 'horizon',
    bpm: 84,
    durationSec: 26,
    chords: [
      [51, 55, 58, 62], // Ebmaj7
      [48, 55, 58, 62], // Cm9
      [46, 53, 57, 60], // Bb6
      [44, 51, 55, 58], // Abmaj7
    ],
    arpPattern: [0, 1, 3, 2, 3, 1, 2, 0],
    arpDecay: 3.2,
    warmth: 0.25,
    drivingBass: false,
    kick: true,
    hat: false,
  },
  {
    id: 8,
    name: 'Pulse Horizon',
    bg1: '#0B131E',
    bg2: '#133B3A',
    glow: '#1ED760',
    accent: '#7BF1A8',
    orbX: 0.62,
    orbY: 0.48,
    motif: 'prism',
    bpm: 124,
    durationSec: 25,
    chords: [
      [49, 56, 61, 64], // C#m7
      [45, 52, 57, 61], // Amaj7
      [47, 54, 59, 63], // B6
      [44, 51, 56, 59], // G#m7
    ],
    arpPattern: [0, 3, 1, 2, 3, 1, 0, 3],
    arpDecay: 5.8,
    warmth: 0.4,
    drivingBass: true,
    kick: true,
    hat: true,
  },
];

for (const track of tracks) {
  const wavPath = path.join(audioDir, `track-${track.id}.wav`);
  const pngPath = path.join(artDir, `cover-${track.id}.png`);
  generateMusicTrack(wavPath, track);
  generateArtworkCover(pngPath, track);
  console.log(`Generated track-${track.id}.wav & cover-${track.id}.png (${track.name})`);
}

// Generate sleek Resonance emerald/obsidian app icons & splash mark
function generateAppBrandIcon(filePath, size, transparentBg) {
  const bg = [10, 10, 13];
  const emerald = [30, 215, 96];
  const cyan = [0, 229, 255];

  writePng(filePath, size, size, (x, y, w, h) => {
    const nx = x / w - 0.5;
    const ny = y / h - 0.5;
    const dist = Math.sqrt(nx * nx + ny * ny);

    let alpha = transparentBg ? 0 : 255;
    let col = [...bg];

    if (!transparentBg) {
      const glow = Math.exp(-dist * dist * 6);
      col = mix(bg, [18, 42, 32], glow * 0.9);
    }

    // Outer resonance ring
    const ring = Math.exp(-Math.pow((dist - 0.29) * 52, 2));
    // 3 sculpted equalizer bars inside the circle
    const barW = 0.032;
    const barPositions = [
      { bx: -0.095, bh: 0.11 },
      { bx: 0, bh: 0.165 },
      { bx: 0.095, bh: 0.09 },
    ];
    let barAmt = 0;
    for (const b of barPositions) {
      const dx = Math.abs(nx - b.bx);
      const dy = Math.abs(ny);
      if (dx < barW && dy < b.bh) {
        barAmt = 1;
      } else {
        const capDist = Math.sqrt(
          Math.pow(Math.max(0, dx - barW), 2) + Math.pow(Math.max(0, dy - b.bh), 2),
        );
        barAmt = Math.max(barAmt, smoothstep(0.015, 0.0, capDist));
      }
    }

    const markAmt = Math.max(ring, barAmt);
    const markColor = mix(emerald, cyan, (nx + 0.3) * 0.9);
    col = mix(col, markColor, markAmt);
    if (transparentBg) {
      alpha = Math.min(255, Math.round(markAmt * 255));
    }

    return [col[0], col[1], col[2], alpha];
  });
}

generateAppBrandIcon(path.join(imagesDir, 'icon.png'), 512, false);
generateAppBrandIcon(path.join(imagesDir, 'android-icon-foreground.png'), 512, true);
generateAppBrandIcon(path.join(imagesDir, 'splash-icon.png'), 512, true);
generateAppBrandIcon(path.join(imagesDir, 'favicon.png'), 192, false);
console.log('Generated brand icons in assets/images/');
