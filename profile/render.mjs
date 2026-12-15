// Draws every profile card (light and dark) into profile/cards/ and writes README.md.
// Everything is built from squares, like the GitHub contribution graph.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const cardsDir = path.join(here, 'cards');
const config = JSON.parse(fs.readFileSync(path.join(here, 'config.json'), 'utf8'));
fs.mkdirSync(cardsDir, { recursive: true });

// ---------- colours ----------
const THEMES = {
  light: {
    bg: '#F4F7FC', border: '#D5DFEE', text: '#0B1630', sub: '#5B6B88',
    sq: ['#E6ECF5', '#BCD0F0', '#7FA4E3', '#1F5BC4', '#12306E'],
  },
  dark: {
    bg: '#0A1020', border: '#1B2A44', text: '#EAF0FB', sub: '#8FA3C4',
    sq: ['#111C33', '#17325E', '#1F5BC4', '#3B82F6', '#8DBBFF'],
  },
};
const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => {
  const x = hexToRgb(a), y = hexToRgb(b);
  return rgbToHex(x.map((v, i) => v + (y[i] - v) * t));
};
// 7 shades of the accent (without the empty colour)
function shades7(theme) {
  const s = THEMES[theme].sq.slice(1);
  return Array.from({ length: 7 }, (_, i) => {
    const p = (i / 6) * (s.length - 1);
    const k = Math.min(Math.floor(p), s.length - 2);
    return mix(s[k], s[k + 1], p - k);
  });
}

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = (n) => Number(n.toFixed(2));
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CHAR_W = 0.6; // JetBrains Mono advance in em
const textWidth = (s, size) => s.length * size * CHAR_W;
function wrap(str, maxChars) {
  const words = str.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars) { lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}
const warnings = [];

// ---------- data ----------
const dataFile = path.join(here, 'data', 'github.json');
const real = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : null;
const SAMPLE = !real;
function sampleData() {
  const r = rng(7);
  const days = [];
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 52 * 7 - end.getUTCDay());
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const x = r();
    const bursty = Math.sin(d.getTime() / 8.64e7 / 9) > 0.15;
    const count = bursty ? (x < 0.25 ? 0 : Math.ceil(x * 9)) : x < 0.7 ? 0 : Math.ceil(x * 3);
    days.push({ date: d.toISOString().slice(0, 10), count });
  }
  return {
    commits: 612, prs: 41, issues: 17, stars: 12, repos: 39, followers: 3,
    totalContributions: days.reduce((a, b) => a + b.count, 0),
    calendar: days,
    languages: [
      { name: 'JavaScript', size: 46 }, { name: 'TypeScript', size: 22 }, { name: 'CSS', size: 18 },
      { name: 'HTML', size: 10 }, { name: 'PHP', size: 4 },
    ],
  };
}
const data = real ?? sampleData();

// ---------- fonts (JetBrains Mono, subset per card) ----------
const fontDir = path.join(root, 'node_modules', '@fontsource', 'jetbrains-mono', 'files');
const fontBuf = {
  400: fs.readFileSync(path.join(fontDir, 'jetbrains-mono-latin-400-normal.woff2')),
  700: fs.readFileSync(path.join(fontDir, 'jetbrains-mono-latin-700-normal.woff2')),
};

// ---------- animation CSS ----------
function animCss(D) {
  return `
@media (prefers-reduced-motion:no-preference){
.pop,.drop,.flip,.fade,.slide,.draw,.sweep{animation-duration:${D}s;animation-iteration-count:infinite;animation-fill-mode:backwards;animation-timing-function:ease-out;transform-box:fill-box;transform-origin:center}
.pop{animation-name:pop}.drop{animation-name:drop}.flip{animation-name:flip}.fade{animation-name:fade}.slide{animation-name:slide}.draw{animation-name:draw;animation-timing-function:linear}.sweep{animation-name:sweep;animation-timing-function:ease-in-out;transform-box:view-box}
}
@keyframes pop{0%{opacity:0;transform:scale(.2)}3%{opacity:1;transform:scale(1)}88%{opacity:1;transform:scale(1)}93%,100%{opacity:0;transform:scale(.2)}}
@keyframes drop{0%{opacity:0;transform:translateY(-40px)}4%{opacity:1;transform:none}88%{opacity:1;transform:none}93%,100%{opacity:0;transform:translateY(-40px)}}
@keyframes flip{0%{opacity:0;transform:scaleX(.05)}4%{opacity:1;transform:scaleX(1)}88%{opacity:1;transform:scaleX(1)}93%,100%{opacity:0;transform:scaleX(.05)}}
@keyframes fade{0%{opacity:0}3%{opacity:1}88%{opacity:1}93%,100%{opacity:0}}
@keyframes slide{0%{opacity:0;transform:translateX(-26px)}4%{opacity:1;transform:none}88%{opacity:1;transform:none}93%,100%{opacity:0;transform:translateX(-26px)}}
@keyframes draw{0%{stroke-dashoffset:var(--L);opacity:1}18%{stroke-dashoffset:0;opacity:1}88%{stroke-dashoffset:0;opacity:1}93%,100%{stroke-dashoffset:0;opacity:0}}
@keyframes sweep{0%,26%{transform:translateX(-220px);opacity:1}46%{transform:translateX(900px);opacity:1}47%,100%{transform:translateX(900px);opacity:0}}
`;
}

// ---------- card builder ----------
class Card {
  constructor({ id, w, h, theme, D, label }) {
    Object.assign(this, { id, w, h, theme, D, label });
    this.t = THEMES[theme];
    this.s7 = shades7(theme);
    this.parts = [];
    this.defs = [];
    this.chars = { 400: new Set(' '), 700: new Set(' ') };
  }
  add(s) { this.parts.push(s); }
  text(x, y, str, { size = 18, weight = 400, fill, anchor = 'start', extra = '' } = {}) {
    for (const ch of str) this.chars[weight].add(ch);
    this.add(`<text x="${f(x)}" y="${f(y)}" font-size="${size}" font-weight="${weight}" fill="${fill ?? this.t.text}" text-anchor="${anchor}" ${extra}>${esc(str)}</text>`);
  }
  rect(x, y, w, h, fill, { rx = 2.5, stroke, sw = 1, extra = '' } = {}) {
    return `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw}"` : ''} ${extra}/>`;
  }
  g(cls, delay, inner, extra = '') {
    return `<g class="${cls}" style="animation-delay:${f(delay)}s${extra}">${inner}</g>`;
  }
  sampleLabel() {
    if (!SAMPLE) return;
    this.add(this.rect(this.w - 150, 28, 11, 11, this.t.sq[3]));
    this.text(this.w - 132, 38, 'Sample data', { size: 14, fill: this.t.sub });
  }
  async finish() {
    let fonts = '';
    for (const wt of [400, 700]) {
      const chars = [...this.chars[wt]].join('');
      if (chars.trim().length === 0 && wt === 700) continue;
      const sub = await subsetFont(fontBuf[wt], chars, { targetFormat: 'woff2' });
      fonts += `@font-face{font-family:'JB';font-weight:${wt};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`;
    }
    const css = `${fonts}text{font-family:'JB',ui-monospace,Menlo,Consolas,monospace}${animCss(this.D)}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img" aria-label="${esc(this.label)}">
<title>${esc(this.label)}</title>
<style>${css}</style>
<defs>${this.defs.join('')}</defs>
<rect x=".5" y=".5" width="${this.w - 1}" height="${this.h - 1}" rx="14" fill="${this.t.bg}" stroke="${this.t.border}"/>
${this.parts.join('\n')}
</svg>`;
    fs.writeFileSync(path.join(cardsDir, `${this.id}-${this.theme}.svg`), svg);
    return svg.length;
  }
}
function titleBar(c, name, sub) {
  c.add(c.rect(36, 30, 11, 11, c.t.sq[3]));
  c.add(c.rect(51, 30, 11, 11, c.t.sq[2]));
  c.add(c.rect(66, 30, 11, 11, c.t.sq[1]));
  c.text(94, 41, name, { size: 18, weight: 700 });
  if (sub) c.text(94 + textWidth(name, 18) + 14, 41, sub, { size: 15, fill: c.t.sub });
}

// ---------- icons ----------
const iconBySlug = new Map();
for (const v of Object.values(simpleIcons)) if (v && v.slug && v.path) iconBySlug.set(v.slug, v);
const LINE_ICONS = {
  code: 'M8 7 3 12l5 5M16 7l5 5-5 5M14 5l-4 14',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18',
  linkedin: 'M4 4h16v16H4zM8 10.5V17M8 7.6v.01M12 17v-6.5M12 13.4a2.8 2.8 0 0 1 5.6 0V17',
};
function icon(c, slugOrLine, x, y, size, color) {
  const sc = size / 24;
  const si = iconBySlug.get(slugOrLine);
  if (si) return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(sc)})"><path d="${si.path}" fill="${color}"/></g>`;
  const line = LINE_ICONS[slugOrLine] ?? LINE_ICONS.code;
  if (!LINE_ICONS[slugOrLine]) warnings.push(`No logo for "${slugOrLine}", drew a simple icon instead.`);
  return `<g transform="translate(${f(x)} ${f(y)}) scale(${f(sc)})"><path d="${line}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}

// brand colour from simple-icons; very dark brands are lightened on the dark theme
function brandColor(slug, theme, fallback) {
  const si = iconBySlug.get(slug);
  if (!si) return fallback;
  let hex = '#' + si.hex;
  const [r, g, b] = hexToRgb(hex);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (theme === 'dark' && lum < 0.3) hex = mix(hex, '#FFFFFF', 0.5);
  if (theme === 'light' && lum > 0.8) hex = mix(hex, '#000000', 0.12);
  return hex;
}

// ---------- photo -> squares ----------
async function avatarBuffer() {
  const dl = path.join(here, 'data', 'avatar.img');
  const b64 = path.join(here, 'avatar.b64');
  if (fs.existsSync(dl)) return fs.readFileSync(dl);
  if (fs.existsSync(b64)) return Buffer.from(fs.readFileSync(b64, 'utf8').trim(), 'base64');
  return sharp({ create: { width: 160, height: 160, channels: 3, background: '#BAC6DC' } }).jpeg().toBuffer();
}
async function photoGrid(N = 40) {
  const R = 160;
  const { data: px } = await sharp(await avatarBuffer()).resize(R, R, { fit: 'cover' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => (y * R + x) * 3;
  // background colour = median colour along the border
  const border = [];
  for (let i = 0; i < R; i++) { border.push(at(i, 0), at(i, R - 1), at(0, i), at(R - 1, i)); }
  const med = [0, 1, 2].map((ch) => { const v = border.map((p) => px[p + ch]).sort((a, b) => a - b); return v[v.length >> 1]; });
  const dist = (p) => Math.hypot(px[p] - med[0], px[p + 1] - med[1], px[p + 2] - med[2]);
  const TOL = 58;
  const isBg = new Uint8Array(R * R);
  const stack = [];
  for (let i = 0; i < R; i++) for (const [x, y] of [[i, 0], [i, R - 1], [0, i], [R - 1, i]]) stack.push([x, y]);
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || y < 0 || x >= R || y >= R) continue;
    const k = y * R + x;
    if (isBg[k]) continue;
    if (dist(at(x, y)) > TOL) continue;
    isBg[k] = 1;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const cell = R / N;
  const bg = new Uint8Array(N * N);
  const lum = new Float32Array(N * N);
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      let nb = 0, n = 0, l = 0;
      for (let y = Math.floor(gy * cell); y < Math.floor((gy + 1) * cell); y++) {
        for (let x = Math.floor(gx * cell); x < Math.floor((gx + 1) * cell); x++) {
          n++;
          if (isBg[y * R + x]) nb++;
          else { const p = at(x, y); l += 0.2126 * px[p] + 0.7152 * px[p + 1] + 0.0722 * px[p + 2]; }
        }
      }
      const k = gy * N + gx;
      bg[k] = nb > n * 0.55 ? 1 : 0;
      lum[k] = n - nb > 0 ? l / (n - nb) : 0;
    }
  }
  const fg = [...lum].filter((_, i) => !bg[i]).sort((a, b) => a - b);
  const lo = fg[Math.floor(fg.length * 0.04)], hi = fg[Math.floor(fg.length * 0.96)];
  const tv = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) tv[i] = Math.max(0, Math.min(1, (lum[i] - lo) / (hi - lo || 1)));
  return { N, bg, t: tv };
}

// ---------- 5x7 pixel font ----------
const GLYPHS = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#', B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.####|#....|#....|#....|#....|#....|.####', D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####', F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.####|#....|#....|#.###|#...#|#...#|.###.', H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '#####|..#..|..#..|..#..|..#..|..#..|#####', J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#', L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#', N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#', R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.', T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.', V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#', X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..', Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  0: '.###.|#..##|#.#.#|##..#|#...#|#...#|.###.', 1: '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  2: '.###.|#...#|....#|...#.|..#..|.#...|#####', 3: '####.|....#|....#|.###.|....#|....#|####.',
  4: '#...#|#...#|#...#|#####|....#|....#|....#', 5: '#####|#....|####.|....#|....#|#...#|.###.',
  6: '.###.|#....|#....|####.|#...#|#...#|.###.', 7: '#####|....#|...#.|..#..|.#...|.#...|.#...',
  8: '.###.|#...#|#...#|.###.|#...#|#...#|.###.', 9: '.###.|#...#|#...#|.####|....#|....#|.###.',
  '<': '...#.|..#..|.#...|#....|.#...|..#..|...#.', '>': '.#...|..#..|...#.|....#|...#.|..#..|.#...', '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  ' ': '.....|.....|.....|.....|.....|.....|.....', '-': '.....|.....|.....|#####|.....|.....|.....',
};

const CARD_NAMES = ['header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects-title', 'project-0', 'project-1', 'project-2', 'project-3', 'link-0', 'link-1', 'link-2', 'link-3', 'footer'];

// =====================================================================
// 1. HEADER 1280x420
// =====================================================================
async function header(theme) {
  const c = new Card({ id: 'header', w: 1280, h: 420, theme, D: 13, label: `${config.username}: ${config.name}, ${config.role}, ${config.location}` });
  const sh = c.s7;
  // square art: rippling grid with a </> mark
  const N = 40, pitch = 8.5, px0 = 40, py0 = 40, size = 7.2;
  const mid = (N - 1) / 2;
  const mark = new Set();
  [...'</>'].forEach((ch, li) => {
    GLYPHS[ch].split('|').forEach((row, ry) => [...row].forEach((v, rx) => {
      if (v !== '#') return;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) mark.add(`${3 + li * 12 + rx * 2 + dx},${13 + ry * 2 + dy}`);
    }));
  });
  const rings = new Map();
  for (let gx = 0; gx < N; gx++) {
    for (let gy = 0; gy < N; gy++) {
      const d = Math.hypot(gx - mid, gy - mid);
      let fill = c.t.sq[0];
      if (d <= 19.6) {
        const t = 0.5 + 0.5 * Math.sin(d * 0.75);
        fill = t > 0.7 ? sh[1] : t > 0.4 ? c.t.sq[1] : c.t.sq[0];
        if (gx >= 1 && gx <= 38 && gy >= 11 && gy <= 28) fill = c.t.sq[0];
      }
      const ring = Math.round(d);
      rings.set(ring, (rings.get(ring) ?? '') + c.rect(px0 + gx * pitch, py0 + gy * pitch, size, size, fill, { rx: 1.6 }));
    }
  }
  [...rings.keys()].sort((p, q) => p - q).forEach((ring) => c.add(c.g('pop', 0.15 + ring * 0.07, rings.get(ring))));
  for (let gx = 0; gx < N; gx++) {
    let col = '';
    for (let gy = 0; gy < N; gy++) if (mark.has(`${gx},${gy}`)) col += c.rect(px0 + gx * pitch, py0 + gy * pitch, size, size, sh[6], { rx: 1.6 });
    if (col) c.add(c.g('pop', 1.3 + gx * 0.03, col));
  }
  // name grid
  const name = config.name.toUpperCase().slice(0, 8);
  const nameCols = name.length * 6 - 1;
  const gridCols = Math.max(nameCols + 4, 45);
  const gridRows = 11;
  const gp = Math.min(17.5, 800 / gridCols);
  const gx0 = 440, gy0 = 44;
  const off = Math.floor((gridCols - nameCols) / 2);
  const lit = new Set();
  [...name].forEach((ch, li) => {
    const rows = (GLYPHS[ch] ?? GLYPHS[' ']).split('|');
    rows.forEach((row, ry) => [...row].forEach((v, rx) => { if (v === '#') lit.add(`${off + li * 6 + rx},${2 + ry}`); }));
  });
  const r = rng(11);
  const cell = gp - 3.2;
  for (let cx = 0; cx < gridCols; cx++) {
    let col = '';
    for (let cy = 0; cy < gridRows; cy++) {
      const x = r();
      const lvl = x < 0.55 ? 0 : x < 0.8 ? 1 : x < 0.93 ? 2 : x < 0.985 ? 3 : 4;
      col += c.rect(gx0 + cx * gp, gy0 + cy * gp, cell, cell, c.t.sq[lvl], { rx: 2.4 });
    }
    c.add(c.g('fade', 0.1 + cx * 0.02, col));
  }
  let clip = '';
  for (let cx = 0; cx < gridCols; cx++) {
    let col = '';
    for (let cy = 0; cy < gridRows; cy++) {
      if (!lit.has(`${cx},${cy}`)) continue;
      col += c.rect(gx0 + cx * gp, gy0 + cy * gp, cell, cell, c.t.sq[4], { rx: 2.4 });
      clip += `<rect x="${f(gx0 + cx * gp)}" y="${f(gy0 + cy * gp)}" width="${f(cell)}" height="${f(cell)}" rx="2.4"/>`;
    }
    if (col) c.add(c.g('pop', 1.0 + cx * 0.05, col));
  }
  c.defs.push(`<clipPath id="nm">${clip}</clipPath>`);
  c.defs.push(`<linearGradient id="sw" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity="${theme === 'light' ? 0.7 : 0.55}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  c.add(`<g clip-path="url(#nm)"><rect class="sweep" style="animation-delay:0s" x="${gx0 - 20}" y="${gy0}" width="180" height="${f(gridRows * gp)}" fill="url(#sw)"/></g>`);
  // role + location
  const roleLines = wrap(config.role, 60);
  roleLines.forEach((ln, i) => c.add(c.g('fade', 3.2 + i * 0.3, '', '')));
  c.parts.pop(); // (placeholder-free: groups are built below)
  roleLines.forEach((ln, i) => {
    const before = c.parts.length;
    c.text(gx0, 300 + i * 30, ln, { size: 22, weight: 700 });
    const t = c.parts.pop();
    c.add(c.g('slide', 3.0 + i * 0.25, t));
  });
  const ly = 300 + roleLines.length * 30 + 12;
  c.add(c.g('slide', 3.4, c.rect(gx0, ly - 12, 13, 13, c.t.sq[3]) + `<text x="${gx0 + 24}" y="${ly}" font-size="17" fill="${c.t.sub}">${esc(config.location)}</text>`));
  for (const ch of config.location) c.chars[400].add(ch);
  return c.finish();
}

// =====================================================================
// 2. ABOUT (icon bullets)
// =====================================================================
async function about(theme) {
  const items = config.about;
  const rowH = 66, top = 96;
  const h = top + items.length * rowH + 14;
  const plain = items.map((it) => it.parts.map((p) => p[0]).join('')).join('; ');
  const c = new Card({ id: 'about', w: 1280, h, theme, D: 12, label: 'About me: ' + plain });
  titleBar(c, 'about', 'who am i');
  const ACC = {
    amber: ['#B45309', '#FBBF24'], blue: ['#1F5BC4', '#60A5FA'], purple: ['#6D28D9', '#A78BFA'],
    rose: ['#BE123C', '#FB7185'], green: ['#15803D', '#4ADE80'],
  };
  const GLYPH = {
    briefcase: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18',
    cap: 'M2 9l10-5 10 5-10 5zM6 11.5V16c3 2.6 9 2.6 12 0v-4.5',
    code: LINE_ICONS.code,
    bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
    check: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6',
  };
  const tx = (x, y, s, o) => { c.text(x, y, s, o); return c.parts.pop(); };
  items.forEach((it, i) => {
    const cy = top + i * rowH + rowH / 2 - 6;
    const d = 0.4 + i * 0.7;
    const col = (ACC[it.color] ?? ACC.blue)[theme === 'light' ? 0 : 1];
    if (i > 0) c.add(`<line x1="40" x2="1240" y1="${f(top + i * rowH - 6)}" y2="${f(top + i * rowH - 6)}" stroke="${c.t.border}" stroke-width="1"/>`);
    const bs = 44, bx = 40, by = cy - bs / 2;
    let badge = c.rect(bx, by, bs, bs, mix(c.t.bg, col, theme === 'light' ? 0.12 : 0.18), { rx: 11, stroke: mix(c.t.bg, col, 0.4), sw: 1.5 });
    badge += `<g transform="translate(${f(bx + 10)} ${f(by + 10)}) scale(${f(24 / 24)})"><path d="${GLYPH[it.icon] ?? GLYPH.code}" fill="none" stroke="${col}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    c.add(c.g('pop', d, badge));
    let x = 108, row = '';
    const size = 20;
    for (const [s, bold] of it.parts) {
      row += tx(x, cy + 7, s, { extra: 'xml:space="preserve"', size, weight: bold ? 700 : 400, fill: bold ? c.t.text : c.t.sub === c.t.text ? c.t.text : (theme === 'light' ? '#2A3A5C' : '#C9D6EE') });
      x += textWidth(s, size);
    }
    if (x > 1000) warnings.push(`About line ${i + 1} is long and may touch the tag.`);
    if (it.tag) row += tx(1240, cy + 6, it.tag, { size: 16, fill: c.t.sub, anchor: 'end' });
    c.add(c.g('slide', d + 0.15, row));
  });
  return c.finish();
}

// =====================================================================
// 3. STACK
// =====================================================================
async function stack(theme) {
  const items = config.stack.slice(0, 16);
  const perRow = 8, gap = 16, tile = (1280 - 80 - gap * 7) / 8;
  const rows = Math.ceil(items.length / perRow);
  const h = 84 + rows * tile + (rows - 1) * gap + 40;
  const c = new Card({ id: 'stack', w: 1280, h, theme, D: 13, label: 'Tech stack: ' + items.map((i) => i.label).join(', ') });
  titleBar(c, 'stack', `ls ~/stack | wc -l  ${items.length}`);
  items.forEach((it, i) => {
    const col = i % perRow, row = Math.floor(i / perRow);
    const x = 40 + col * (tile + gap), y = 84 + row * (tile + gap);
    let inner = c.rect(x, y, tile, tile, theme === 'light' ? '#FFFFFF' : c.t.sq[0], { rx: 10, stroke: c.t.border, sw: 1.5 });
    inner += icon(c, it.slug, x + tile / 2 - 24, y + 28, 48, brandColor(it.slug, theme, c.t.sq[3]));
    const before = c.parts.length;
    c.text(x + tile / 2, y + tile - 24, it.label, { size: 16, weight: 700, anchor: 'middle' });
    inner += c.parts.pop();
    c.add(c.g('flip', 0.3 + i * 0.12, inner));
  });
  return c.finish();
}

// =====================================================================
// 4. STATS (half)
// =====================================================================
async function stats(theme) {
  const c = new Card({ id: 'stats', w: 630, h: 360, theme, D: 12, label: `Stats, last 12 months: ${data.commits} commits, ${data.prs} pull requests, ${data.issues} issues, ${data.stars} stars, ${data.repos} repos` });
  titleBar(c, 'stats', 'last 12 months');
  c.sampleLabel();
  const vals = [['commits', data.commits], ['PRs', data.prs], ['issues', data.issues], ['stars', data.stars], ['repos', data.repos]];
  const max = Math.max(...vals.map((v) => v[1]), 10);
  const maxBlocks = 11, colW = (630 - 80) / 5, base = 300, bh = 14, bg = 4;
  vals.forEach(([label, n], i) => {
    const cx = 40 + colW * i + colW / 2;
    const blocks = n <= 0 ? 0 : Math.max(1, Math.round((Math.log(n + 1) / Math.log(max + 1)) * maxBlocks));
    for (let k = 0; k < blocks; k++) {
      const y = base - (k + 1) * (bh + bg) + bg;
      const col = c.s7[Math.min(6, Math.round((k / Math.max(1, maxBlocks - 1)) * 6))];
      c.add(c.g('drop', 0.3 + i * 0.3 + k * 0.07, c.rect(cx - 28, y, 56, bh, col, { rx: 3 })));
    }
    const topY = base - blocks * (bh + bg) - 6;
    const before = c.parts.length;
    c.text(cx, topY, String(n), { size: 22, weight: 700, anchor: 'middle' });
    const t = c.parts.pop();
    c.add(c.g('fade', 0.5 + i * 0.3 + blocks * 0.07, t));
    c.text(cx, base + 28, label, { size: 15, fill: c.t.sub, anchor: 'middle' });
  });
  return c.finish();
}

// =====================================================================
// 5. LANGUAGES (half)
// =====================================================================
async function languages(theme) {
  const c = new Card({ id: 'languages', w: 630, h: 360, theme, D: 13, label: 'Top languages by code size' });
  titleBar(c, 'languages', 'each square is 1%');
  c.sampleLabel();
  const langs = data.languages.filter((l) => l.size > 0);
  const total = langs.reduce((a, b) => a + b.size, 0) || 1;
  const top = langs.slice(0, 5);
  const otherSize = langs.slice(5).reduce((a, b) => a + b.size, 0);
  const entries = top.map((l) => ({ name: l.name, size: l.size }));
  if (otherSize > 0) entries.push({ name: 'Other', size: otherSize });
  // largest-remainder rounding to 100 squares
  const raw = entries.map((e) => (e.size / total) * 100);
  const sq = raw.map(Math.floor);
  let left = 100 - sq.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { sq[i]++; left--; } });
  const colors = entries.map((e, i) => (e.name === 'Other' ? c.t.sq[1] : c.s7[Math.max(0, 6 - i)]));
  let idx = 0;
  const pitch = 25, size = 21, x0 = 40, y0 = 80;
  entries.forEach((e, ei) => {
    for (let k = 0; k < sq[ei]; k++, idx++) {
      const gx = idx % 10, gy = Math.floor(idx / 10);
      c.add(c.g('pop', 0.2 + idx * 0.028, c.rect(x0 + gx * pitch, y0 + gy * pitch, size, size, colors[ei], { rx: 3 })));
    }
  });
  entries.forEach((e, i) => {
    const y = 110 + i * 38;
    let inner = c.rect(330, y - 14, 16, 16, colors[i], { rx: 3 });
    const pct = `${((e.size / total) * 100).toFixed(1)}%`;
    c.text(358, y, e.name.length > 12 ? e.name.slice(0, 11) + '…' : e.name, { size: 18, weight: 700 });
    inner += c.parts.pop();
    c.text(590, y, pct, { size: 18, fill: c.t.sub, anchor: 'end' });
    inner += c.parts.pop();
    c.add(c.g('slide', 0.6 + i * 0.3, inner));
  });
  return c.finish();
}

// =====================================================================
// 6. STREAK (full width)
// =====================================================================
function streaks(days) {
  let longest = { len: 0, s: -1, e: -1 }, run = 0, rs = 0;
  days.forEach((d, i) => {
    if (d.count > 0) { if (run === 0) rs = i; run++; if (run >= longest.len) longest = { len: run, s: rs, e: i }; }
    else run = 0;
  });
  let cur = { len: 0, s: -1, e: -1 };
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--; // today may not be counted yet
  const e = i;
  while (i >= 0 && days[i].count > 0) i--;
  if (e >= 0 && e > i) cur = { len: e - i, s: i + 1, e };
  return { longest, cur };
}
const fmtDate = (s, withYear = false) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
const range = (days, r) => (r.len === 0 ? 'no streak yet' : `${fmtDate(days[r.s].date)} - ${fmtDate(days[r.e].date, true)}`);

async function streak(theme) {
  const days = data.calendar;
  const st = streaks(days);
  const c = new Card({ id: 'streak', w: 1280, h: 380, theme, D: 14, label: `Contribution graph: ${data.totalContributions} contributions, current streak ${st.cur.len} days, longest streak ${st.longest.len} days` });
  titleBar(c, 'streak', 'contribution graph');
  c.sampleLabel();
  const first = new Date(days[0].date + 'T00:00:00Z');
  const startOffset = first.getUTCDay();
  const max = Math.max(...days.map((d) => d.count), 1);
  const pitch = 15, size = 12, x0 = 40, y0 = 104;
  const pos = (i) => { const n = i + startOffset; return [x0 + Math.floor(n / 7) * pitch, y0 + (n % 7) * pitch]; };
  // months
  let lastM = -1;
  days.forEach((d, i) => {
    const m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    const dow = new Date(d.date + 'T00:00:00Z').getUTCDay();
    if (m !== lastM && (dow === 0 || i === 0)) { lastM = m; const [x] = pos(i); c.text(x, y0 - 10, new Date(d.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), { size: 12, fill: c.t.sub }); }
  });
  const weeks = Math.floor((days.length - 1 + startOffset) / 7) + 1;
  for (let w = 0; w < weeks; w++) {
    let col = '';
    for (let r = 0; r < 7; r++) {
      const i = w * 7 + r - startOffset;
      if (i < 0 || i >= days.length) continue;
      const cnt = days[i].count;
      const lvl = cnt === 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((cnt / max) * 4)));
      const [x, y] = pos(i);
      col += c.rect(x, y, size, size, c.t.sq[lvl], { rx: 2.5 });
    }
    c.add(c.g('fade', 0.1 + w * 0.03, col));
  }
  // longest streak, one day at a time
  if (st.longest.len > 0) {
    const per = Math.min(0.16, 3.2 / st.longest.len);
    for (let k = 0, i = st.longest.s; i <= st.longest.e; i++, k++) {
      const [x, y] = pos(i);
      c.add(c.g('pop', 2.2 + k * per, c.rect(x - 1.5, y - 1.5, size + 3, size + 3, theme === 'light' ? '#C2410C' : '#FDBA74', { rx: 3 })));
      c.add(c.g('pop', 2.2 + k * per, c.rect(x, y, size, size, c.t.sq[4], { rx: 2.5 })));
    }
  }
  c.add(c.rect(40, 232, 12, 12, theme === 'light' ? '#C2410C' : '#FDBA74', { rx: 3 }));
  c.text(62, 243, 'longest streak, lit up day by day', { size: 15, fill: c.t.sub });
  c.text(40, 290, `${range(days, st.longest)}`, { size: 17, fill: c.t.text });
  // right-hand numbers
  const bx = 900;
  const block = (y, num, label, sub, d) => {
    c.text(bx, y, String(num), { size: 44, weight: 700 }); let inner = c.parts.pop();
    c.text(bx, y + 28, label, { size: 17, weight: 700, fill: c.t.sq[3] }); inner += c.parts.pop();
    if (sub) { c.text(bx, y + 50, sub, { size: 14, fill: c.t.sub }); inner += c.parts.pop(); }
    c.add(c.g('slide', d, inner));
  };
  block(110, data.totalContributions, 'total contributions', 'last 12 months', 0.8);
  block(205, `${st.cur.len}d`, 'current streak', range(days, st.cur), 1.2);
  block(300, `${st.longest.len}d`, 'longest streak', range(days, st.longest), 1.6);
  // fix: third block sits at the card bottom, so tighten the card
  return c.finish();
}

// =====================================================================
// 7. PROJECTS
// =====================================================================
async function projectsTitle(theme) {
  const c = new Card({ id: 'projects-title', w: 1280, h: 110, theme, D: 11, label: 'Projects' });
  c.text(40, 66, 'projects', { size: 32, weight: 700 });
  c.text(40 + textWidth('projects', 32) + 18, 66, `${config.projects.length} repos`, { size: 20, fill: c.t.sub });
  for (let i = 0; i < 18; i++) {
    const lvl = [1, 2, 3, 2, 4, 3, 1, 2, 3, 4, 2, 1, 3, 4, 2, 3, 1, 2][i];
    c.add(c.g('pop', 0.2 + i * 0.07, c.rect(820 + i * 24, 42, 19, 19, c.t.sq[lvl], { rx: 3.5 })));
  }
  c.text(1240, 84, '', { size: 1 });
  return c.finish();
}
async function project(theme, i) {
  const p = config.projects[i];
  const c = new Card({ id: `project-${i}`, w: 630, h: 200, theme, D: 11 + (i % 2), label: `Project ${p.name}: ${p.description} (${p.language}; ${p.tags.join(', ')})` });
  for (let k = 0; k < 6; k++) c.add(c.g('pop', 0.2 + k * 0.1, c.rect(494 + k * 16, 24, 12, 12, c.t.sq[[1, 2, 3, 4, 3, 2][k]], { rx: 2.5 })));
  c.text(36, 62, p.name.length > 24 ? p.name.slice(0, 23) + '…' : p.name, { size: 24, weight: 700 });
  const lines = wrap(p.description, 46).slice(0, 2);
  lines.forEach((ln, k) => c.text(36, 100 + k * 26, ln, { size: 17, fill: c.t.sub }));
  const langColor = { JavaScript: '#F1E05A', TypeScript: '#3178C6', PHP: '#4F5D95', CSS: '#563D7C', HTML: '#E34C26' }[p.language] ?? c.t.sq[3];
  c.add(c.rect(36, 154, 14, 14, langColor, { rx: 3.5 }));
  c.text(58, 167, p.language, { size: 16, weight: 700 });
  let x = 58 + textWidth(p.language, 16) + 24;
  p.tags.slice(0, 3).forEach((tg) => {
    const w = textWidth(tg, 14) + 22;
    c.add(c.rect(x, 150, w, 26, c.t.sq[0], { rx: 6, stroke: c.t.border }));
    c.text(x + w / 2, 168, tg, { size: 14, fill: c.t.sq[3] === c.t.sq[2] ? c.t.text : theme === 'light' ? c.t.sq[3] : c.t.sq[4], anchor: 'middle' });
    x += w + 8;
  });
  if (x > 600) warnings.push(`Project "${p.name}" tags are wide and may touch the edge.`);
  return c.finish();
}

// =====================================================================
// 8. LINKS
// =====================================================================
async function link(theme, i) {
  const l = config.links[i];
  const c = new Card({ id: `link-${i}`, w: 294, h: 90, theme, D: 11, label: `${l.label} link` });
  const slug = { github: 'github', linkedin: 'linkedin', mail: 'mail', globe: 'globe', instagram: 'instagram' }[l.type] ?? 'globe';
  c.add(c.g('pop', 0.2, icon(c, slug, 30, 29, 32, c.t.sq[3])));
  c.add(c.g('slide', 0.35, ''));
  c.parts.pop();
  c.text(80, 52, l.label, { size: 21, weight: 700 });
  const t = c.parts.pop();
  c.add(c.g('slide', 0.35, t));
  for (let k = 0; k < 4; k++) c.add(c.g('pop', 0.3 + k * 0.1, c.rect(222 + k * 15, 66, 11, 11, c.t.sq[k + 1], { rx: 2.5 })));
  return c.finish();
}

// =====================================================================
// 9. FOOTER
// =====================================================================
async function footer(theme) {
  const c = new Card({ id: 'footer', w: 1280, h: 170, theme, D: 12, label: 'git push origin main. Everything up-to-date.' });
  c.text(40, 58, '$', { size: 24, weight: 700, fill: c.t.sq[3] });
  c.text(68, 58, 'git push origin main', { size: 24, weight: 700 });
  const n = 48, pitch = 24.5;
  for (let i = 0; i < n; i++) {
    const lvl = 1 + Math.floor((i / n) * 4);
    c.add(c.g('pop', 0.8 + i * 0.045, c.rect(40 + i * pitch, 84, 19, 19, c.t.sq[Math.min(4, lvl)], { rx: 3.5 })));
  }
  c.text(40, 144, 'Everything up-to-date', { size: 20, fill: c.t.sub });
  const t = c.parts.pop();
  c.add(c.g('fade', 3.2, t));
  return c.finish();
}

// ---------- run ----------
let total = 0;
for (const theme of ['light', 'dark']) {
  total += await header(theme);
  total += await about(theme);
  total += await stack(theme);
  total += await stats(theme);
  total += await languages(theme);
  total += await streak(theme);
  total += await projectsTitle(theme);
  for (let i = 0; i < config.projects.length; i++) total += await project(theme, i);
  for (let i = 0; i < config.links.length; i++) total += await link(theme, i);
  total += await footer(theme);
}

// ---------- README ----------
const pic = (id, alt, width) => `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${id}-dark.svg">
  <img src="profile/cards/${id}-light.svg" alt="${esc(alt)}" width="${width}">
</picture>`;
const linked = (url, id, alt, width) => `<a href="${esc(url)}">
${pic(id, alt, width)}
</a>`;
const readme = [
  `<div align="center">`,
  pic('header', `${config.username}: ${config.role}, ${config.location}`, '100%'),
  pic('about', 'About me', '100%'),
  pic('stack', 'Tech stack', '100%'),
  pic('stats', 'GitHub stats as towers of blocks', '49%') + '\n' + pic('languages', 'Top languages as a 10 by 10 grid', '49%'),
  pic('streak', 'Contribution graph and streaks', '100%'),
  pic('projects-title', 'Projects', '100%'),
  `<p align="center">\n` + config.projects.map((p, i) => linked(p.url, `project-${i}`, `${p.name}: ${p.description}`, '49%')).join('\n') + `\n</p>`,
  `<p align="center">\n` + config.links.map((l, i) => linked(l.url, `link-${i}`, `${l.label}`, '23%')).join('\n') + `\n</p>`,
  pic('footer', 'git push origin main, everything up-to-date', '100%'),
  `</div>`,
  '',
].join('\n\n');
fs.writeFileSync(path.join(root, 'README.md'), readme);

console.log(`Wrote ${CARD_NAMES.length === 0 ? 0 : fs.readdirSync(cardsDir).length} SVG files (${(total / 1024).toFixed(0)} KB) and README.md${SAMPLE ? ' using SAMPLE data' : ' using real data'}.`);
for (const w of warnings) console.warn('Note:', w);
