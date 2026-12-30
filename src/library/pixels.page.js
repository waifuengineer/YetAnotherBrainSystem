// ---------- Isometric pixels ----------
// The room is made of boxes, balls and tubes. One unit is one pixel.
// x goes right and down on the screen, y goes left and down, z goes up:
//   screen x = x - y, screen y = (x + y) / 2 - z
// Moving along (1, 1, 1) stays on the same pixel, so that is the direction we look along.

// Same number for the same input, so the room is the same on every visit.
function random(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h | 0;
}

const clamp = (x, low, high) => (x < low ? low : x > high ? high : x);

// Order in which the pixels of a 4x4 square light up. This is what makes the shading look dotted.
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16 - 0.5);

// Each material is a row of colors, from shadow to light.
const COLORS = {
  darkwood: "120b1c 22121f 371b26 52292a 70392e 914f36 b56f45 d89a63",
  wood: "180e1f 2f1826 4e2729 713a2d 955234 b87240 d99a58 f3c988",
  oak: "20131f 3d2229 623830 8a5539 b17a48 d0a05f e8c584 fbe8b6",
  floor: "140d1e 271626 40222b 5c3330 7a4937 996445 ba875b dcb27f",
  stone: "14121f 23202f 353142 4b4556 645d6b 81797f a39a96 cbc1b0",
  brick: "1a1120 2f1c2c 4a2c36 673f41 855449 a36f57 c19172 e0bd98",
  rock: "0f0d1a 1b1828 2b2638 3e374a 544b5c 6e6370 8d8186 b3a7a0",
  grass: "0f1a22 16302c 1f4a33 33683a 548644 80a650 b0c566 dde48f",
  gold: "2a1520 52291f 81461f b06c23 d8982f f2c24a fce27f fff7c9",
  iron: "0c0b16 171624 262537 3a394d 545367 737284 9a99a4 c9c8c8",
  paper: "33212b 5c4140 8a6a56 b29370 d1b68b e8d3a7 f5e8c6 fffbe9",
  red: "1f0b1c 3d0f22 621829 8c2630 b43c38 d65e48 ec8c66 fcc49a",
  wine: "1b0a1e 330f2a 511836 732544 963a54 b65868 d28387 ecb7ae",
  orange: "26101a 4a1c1c 76301f a34a23 cc6b2c e8913f f8b961 ffe0a0",
  yellow: "2a1a1c 4f331f 7a5522 a67c2a cda03a e8c255 f8de83 fff5c0",
  green: "0b1620 12282b 1a4034 285c3c 407b47 639a55 92ba6e c8dc9d",
  teal: "0a1524 0f2836 164049 235d5f 387d77 599e8f 8bc0a9 c4e0c8",
  blue: "0d1028 161d42 202f61 2f4a84 466ba4 6a92c0 9abada d0dff0",
  purple: "150b28 281442 40215f 5d347d 7d4e9b 9f72b8 c39fd3 e6cfea",
  cream: "2f2230 554248 836b64 ad9582 cdb89e e4d4b9 f4e9d2 fffaea",
  black: "09080f 100e1a 1a1726 272335 383347 4f495d 6e677a 989098",
  white: "2a2636 4a4559 726c7e 9b95a0 beb9bc dcd7d3 f0ece4 fffdf6",
  gray: "171622 292836 3f3d4d 595766 767380 95929a b5b2b5 d9d6d2",
  ginger: "27121b 4b211e 783a22 a75827 d07c34 ea9f4e f8c47a ffe8b8",
  brown: "160e18 2a1a22 432a2b 5f3f36 7e5a47 9e7a5f bf9e80 e0c8aa",
  pink: "2a1424 512338 80384c ab5460 cf787c e8a19a f6c9b8 ffeada",
  slime: "082018 0d3a22 16602b 2b8a30 55b43a 8fda4e c8f57a f2ffc0",
  crystal: "160e38 2a1c66 47329a 6c55c8 9682e6 bdb0f8 dfd8ff ffffff",
  glass: "0c1830 15304e 245272 3c7c98 62a8b8 96cfd0 c9ebe2 f4fff6",
  pane: "0c1830 15304e 245272 3c7c98 62a8b8 96cfd0 c9ebe2 f4fff6", // windows by day
  darkpane: "0d1028 161d42 202f61 2f4a84 466ba4 6a92c0 9abada d0dff0", // and by night
  fire: "5a1a14 9c2f16 d9531a f5842a ffb545 ffdc74 fff3b0 ffffff",
};
const NAMES = Object.keys(COLORS);
const MAT = Object.fromEntries(NAMES.map((name, i) => [name, i]));
const RAMP = NAMES.flatMap((name) => COLORS[name].split(" ").map((hex) => parseInt(hex, 16)));

const FAR = -1e9;
const CELL = 2; // size of the cubes that block the light

function createPicture(width, height, left, top, size, tall) {
  const n = width * height;
  const cells = Math.ceil(size / CELL) + 2;
  return {
    width, height, left, top, cells,
    layers: Math.ceil(tall / CELL) + 2,
    solid: new Uint8Array(cells * cells * (Math.ceil(tall / CELL) + 2)),
    depth: new Float32Array(n).fill(FAR),
    mat: new Uint8Array(n),
    tone: new Float32Array(n), // lighter or darker than the material
    glow: new Float32Array(n), // above 0 it shines by itself
    nx: new Float32Array(n), ny: new Float32Array(n), nz: new Float32Array(n),
    lights: [],
    moving: [],
    cats: [],
  };
}

let pic; // the picture we are drawing on
let mat, glow; // a texture can change these for its pixel

function plot(i, depth, nx, ny, nz, tone) {
  pic.depth[i] = depth;
  pic.mat[i] = mat;
  pic.glow[i] = glow;
  pic.tone[i] = tone;
  pic.nx[i] = nx; pic.ny[i] = ny; pic.nz[i] = nz;
}

// Marks the space that a shape takes, so the light can't go through it.
function block(x, y, z, w, d, h, inside) {
  const { cells, layers, solid } = pic;
  const from = (v) => Math.max(0, Math.round(v / CELL));
  const x1 = Math.min(cells, Math.round((x + w) / CELL)), y1 = Math.min(cells, Math.round((y + d) / CELL)), z1 = Math.min(layers, Math.round((z + h) / CELL));
  for (let k = from(z); k < z1; k++)
    for (let j = from(y); j < y1; j++)
      for (let i = from(x); i < x1; i++)
        if (!inside || inside((i + 0.5) * CELL, (j + 0.5) * CELL, (k + 0.5) * CELL)) solid[(k * cells + j) * cells + i] = 1;
}

// Calls draw(i, x, y) for the pixels that a shape can touch. x and y are the point at z = 0.
function pixels(x0, y0, z0, x1, y1, z1, draw) {
  const { width, height, left, top } = pic;
  const ax = Math.max(0, Math.floor(x0 - y1) - left), bx = Math.min(width, Math.ceil(x1 - y0) - left);
  const ay = Math.max(0, Math.floor((x0 + y0) / 2 - z1) - top), by = Math.min(height, Math.ceil((x1 + y1) / 2 - z0) - top);
  for (let sy = ay; sy < by; sy++)
    for (let sx = ax; sx < bx; sx++) {
      const a = (sx + left + 0.5) / 2, b = sy + top + 0.5;
      draw(sy * width + sx, b + a, b - a);
    }
}

// texture(x, y, z, face) returns the tone. face: 0 looks to +x, 1 to +y, 2 up. NaN leaves a hole.
function box(x, y, z, w, d, h, material, texture, solid = true) {
  const x1 = x + w, y1 = y + d, z1 = z + h;
  if (solid) block(x, y, z, w, d, h);
  pixels(x, y, z, x1, y1, z1, (i, px, py) => {
    const tx = x1 - px, ty = y1 - py;
    const t = Math.min(tx, ty, z1);
    if (t <= Math.max(x - px, y - py, z) || t <= pic.depth[i]) return;
    const face = t === z1 ? 2 : t === tx ? 0 : 1;
    mat = material; glow = 0;
    const tone = texture ? (typeof texture === "number" ? texture : texture(px + t, py + t, t, face)) : 0;
    if (tone === tone) plot(i, t, face === 0 ? 1 : 0, face === 1 ? 1 : 0, face === 2 ? 1 : 0, tone);
  });
}

function ball(cx, cy, cz, rx, ry, rz, material, texture, solid = true) {
  if (solid && rx > 2) block(cx - rx, cy - ry, cz - rz, rx * 2, ry * 2, rz * 2, (x, y, z) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2 < 0.8);
  const a = 1 / rx ** 2, b = 1 / ry ** 2, c = 1 / rz ** 2, sum = a + b + c;
  pixels(cx - rx, cy - ry, cz - rz, cx + rx, cy + ry, cz + rz, (i, px, py) => {
    const x = px - cx, y = py - cy, z = -cz;
    const half = (x * a + y * b + z * c) / sum;
    const inside = half * half - (x * x * a + y * y * b + z * z * c - 1) / sum;
    if (inside < 0) return;
    const t = -half + Math.sqrt(inside);
    if (t <= pic.depth[i]) return;
    const nx = (x + t) * a, ny = (y + t) * b, nz = (z + t) * c, length = Math.hypot(nx, ny, nz);
    mat = material; glow = 0;
    const tone = texture ? (typeof texture === "number" ? texture : texture(px + t, py + t, t, nx / length, ny / length, nz / length)) : 0;
    if (tone === tone) plot(i, t, nx / length, ny / length, nz / length, tone);
  });
}

// An upright tube. With two radiuses it is a cone, r0 below and r1 above.
function tube(cx, cy, z0, h, r0, r1, material, texture, solid = true) {
  const z1 = z0 + h, r = Math.max(r0, r1), slope = (r1 - r0) / h;
  if (solid && r > 1.5) block(cx - r, cy - r, z0, r * 2, r * 2, h, (x, y, z) => Math.hypot(x - cx, y - cy) < r0 + slope * (z - z0));
  pixels(cx - r, cy - r, z0, cx + r, cy + r, z1, (i, px, py) => {
    const x = px - cx, y = py - cy;
    let t = FAR, nx = 0, ny = 0, nz = 1;
    if ((x + z1) ** 2 + (y + z1) ** 2 <= r1 * r1) t = z1;
    else {
      const k = r0 - slope * z0; // radius = k + slope * t
      const a = 2 - slope * slope, half = (x + y - k * slope) / a, inside = half * half - (x * x + y * y - k * k) / a;
      if (inside < 0) return;
      t = -half + Math.sqrt(inside);
      if (t < z0 || t > z1) return;
      const length = Math.hypot(x + t, y + t) || 1;
      nx = (x + t) / length; ny = (y + t) / length; nz = -slope;
    }
    if (t <= pic.depth[i]) return;
    mat = material; glow = 0;
    const tone = texture ? (typeof texture === "number" ? texture : texture(px + t, py + t, t, nx, ny, nz)) : 0;
    if (tone === tone) plot(i, t, nx, ny, nz, tone);
  });
}

// A flat drawing that faces the reader. (x, y, z) is the middle of its base.
// rows are lines of letters, key says what each letter is: [material, tone, glow].
function sprite(x, y, z, rows, key, flip) {
  const wide = rows[0].length, baseX = Math.round(x - y) - (wide >> 1) - pic.left, baseY = Math.round((x + y) / 2 - z) - rows.length - pic.top;
  rows.forEach((row, r) => {
    for (let c = 0; c < wide; c++) {
      const paint = key[row[flip ? wide - 1 - c : c]];
      const sx = baseX + c, sy = baseY + r;
      if (!paint || sx < 0 || sy < 0 || sx >= pic.width || sy >= pic.height) continue;
      const i = sy * pic.width + sx;
      const a = (sx + pic.left + 0.5) / 2, b = sy + pic.top + 0.5;
      const t = (x + y - 2 * b) / 2 + 1; // on the upright plane through (x, y)
      if (t <= pic.depth[i]) continue;
      mat = MAT[paint[0]]; glow = paint[2] ?? 0;
      plot(i, t, 0.5, 0.5, 0.6, paint[1] ?? 0);
    }
  });
}

// ---------- Light ----------

// color is [r, g, b] for magic light, or nothing for candle light.
function light(x, y, z, reach, power, color, halo = 0) {
  pic.lights.push({ x, y, z, reach, power, color, halo });
}

function isSolid(x, y, z) {
  const i = (x / CELL) | 0, j = (y / CELL) | 0, k = (z / CELL) | 0;
  if (x < 0 || y < 0 || z < 0 || i >= pic.cells || j >= pic.cells || k >= pic.layers) return 0;
  return pic.solid[(k * pic.cells + j) * pic.cells + i];
}

function reaches(x, y, z, light, wiggle) {
  let dx = light.x + wiggle * 3 - x, dy = light.y - wiggle * 3 - y, dz = light.z + wiggle * 2 - z;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) / CELL);
  dx /= steps; dy /= steps; dz /= steps;
  for (let s = 1; s < steps - 2; s++) if (isSolid(x + dx * s, y + dy * s, z + dz * s)) return false;
  return true;
}

// Turns shapes and lights into colors. sky(sx, sy) gives the color of the pixels with nothing on them.
// sun, when there are windows: { windows, color, power }.
function develop({ day, light, sky, sun }) {
  const { width, height, left, top, depth, nx, ny, nz } = pic;
  const n = width * height;
  const warm = (pic.warm = new Float32Array(n)); // the light without its color
  const tint = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const ambient = (day ? 0.52 : 0.33) * light;

  for (let sy = 0, i = 0; sy < height; sy++)
    for (let sx = 0; sx < width; sx++, i++) {
      if (depth[i] === FAR || pic.glow[i]) continue;
      const x = sy + top + 0.5 + (sx + left + 0.5) / 2 + depth[i], y = x - sx - left - 0.5, z = depth[i];
      // Corners and the space under things are darker.
      let near = 0;
      const ox = x + nx[i] * 2, oy = y + ny[i] * 2, oz = z + nz[i] * 2;
      for (const reach of [3, 7, 13]) {
        near += isSolid(ox + nx[i] * reach, oy + ny[i] * reach, oz + nz[i] * reach) * 1.4;
        near += isSolid(ox + reach, oy, oz + reach * 0.5) + isSolid(ox - reach, oy, oz + reach * 0.5);
        near += isSolid(ox, oy + reach, oz + reach * 0.5) + isSolid(ox, oy - reach, oz + reach * 0.5) + isSolid(ox, oy, oz + reach) * 1.4;
      }
      const facing = 0.7 + nz[i] * 0.34 + nx[i] * 0.1 - ny[i] * 0.06;
      warm[i] = ambient * facing * (1 - Math.min(0.62, near * 0.052));
      if (z < -1) warm[i] = (day ? 0.5 : 0.36) * (0.78 + nx[i] * 0.3 - ny[i] * 0.1) * clamp(1.1 + z / 190, 0.45, 1);

      if (sun) for (const w of sun.windows) {
        // Follow the ray back to the wall and see if it comes in through the glass.
        const away = w.side ? y : x, along = (w.side ? x : y) - away * 0.32 - w.at, up = z + away * 0.95 - w.z;
        if (away < 1 || away > 95 || !w.open(along, up)) continue;
        const facingSun = nz[i] * 0.8;
        if (facingSun < 0.4 || z < -0.5 || z > 30) continue;
        const source = w.side ? { x: x - away * 0.32, y: 1, z: z + away * 0.95 } : { x: 1, y: y - away * 0.32, z: z + away * 0.95 };
        if (!reaches(x + nx[i] * 2.5, y + ny[i] * 2.5, z + nz[i] * 2.5, source, 0)) continue;
        const strength = sun.power * facingSun * (1 - away / 130);
        warm[i] += strength * (day ? 0.75 : 0.12);
        for (let c = 0; c < 3; c++) tint[c][i] += strength * sun.color[c];
      }
    }

  for (const lamp of pic.lights) {
    const cx = lamp.x - lamp.y - left, cy = (lamp.x + lamp.y) / 2 - lamp.z - top, r = lamp.reach;
    const x0 = Math.max(0, Math.floor(cx - r * 1.45)), x1 = Math.min(width, Math.ceil(cx + r * 1.45));
    const y0 = Math.max(0, Math.floor(cy - r * 1.3)), y1 = Math.min(height, Math.ceil(cy + r * 1.3));
    for (let sy = y0; sy < y1; sy++)
      for (let sx = x0; sx < x1; sx++) {
        const i = sy * width + sx;
        if (depth[i] === FAR || pic.glow[i]) continue;
        const x = sy + top + 0.5 + (sx + left + 0.5) / 2 + depth[i], y = x - sx - left - 0.5, z = depth[i];
        const dx = lamp.x - x, dy = lamp.y - y, dz = lamp.z - z, far = Math.hypot(dx, dy, dz);
        if (far >= r) continue;
        const facing = (dx * nx[i] + dy * ny[i] + dz * nz[i]) / (far + 0.01);
        if (facing <= 0) continue;
        const fade = 1 - far / r;
        const amount = lamp.power * fade * fade * (0.35 + 0.65 * facing);
        if (amount < 0.015) continue;
        const wiggle = DITHER[(sy & 3) * 4 + (sx & 3)];
        if (!reaches(x + nx[i] * 2.5, y + ny[i] * 2.5, z + nz[i] * 2.5, lamp, wiggle)) continue;
        if (lamp.color) for (let c = 0; c < 3; c++) tint[c][i] += amount * lamp.color[c];
        else warm[i] += amount;
      }
  }

  // Lines: dark where something is in front of something else, light where a top meets a side.
  const line = (i, sx, sy) => {
    const d = depth[i];
    let edge = 0;
    if (sx > 0 && depth[i - 1] - d > 4) edge -= 0.16;
    if (sx < width - 1 && depth[i + 1] - d > 4) edge -= 0.16;
    if (sy < height - 1 && depth[i + width] - d > 4) edge -= 0.08;
    if (sy > 0 && depth[i - width] - d > 4) edge -= 0.22;
    if (nz[i] > 0.9 && sy < height - 1 && nz[i + width] < 0.4 && Math.abs(depth[i + width] - d) < 3) edge += 0.13;
    return Math.max(-0.34, edge);
  };

  const halo = new Float32Array(n * 3);
  for (const lamp of pic.lights) {
    if (!lamp.halo) continue;
    const cx = lamp.x - lamp.y - left, cy = (lamp.x + lamp.y) / 2 - lamp.z - top, r = lamp.halo;
    const color = lamp.color ?? [1, 0.55, 0.2];
    for (let sy = Math.max(0, Math.floor(cy - r)); sy < Math.min(height, cy + r); sy++)
      for (let sx = Math.max(0, Math.floor(cx - r)); sx < Math.min(width, cx + r); sx++) {
        const far = Math.hypot(sx - cx, sy - cy) / r;
        if (far >= 1) continue;
        const i = sy * width + sx;
        if (depth[i] > 1e5) continue; // the big sign
        for (let c = 0; c < 3; c++) halo[i * 3 + c] += (1 - far) ** 2 * 0.36 * color[c];
      }
  }

  const out = new Uint8ClampedArray(n * 4);
  const step = (v, d) => Math.round(v * 9 + d * 0.9) / 9;
  for (let sy = 0, i = 0; sy < height; sy++)
    for (let sx = 0; sx < width; sx++, i++) {
      const d = DITHER[(sy & 3) * 4 + (sx & 3)];
      let r, g, b;
      if (depth[i] === FAR) [r, g, b] = sky(sx, sy, d);
      else {
        const level = pic.glow[i] ? pic.glow[i] * 7 : (warm[i] * (1 + pic.tone[i]) + pic.tone[i] * 0.12) * 7 * (1 + line(i, sx, sy)) + d * 0.5;
        const color = RAMP[pic.mat[i] * 8 + clamp(Math.round(level), 0, 7)];
        r = color >> 16; g = (color >> 8) & 255; b = color & 255;
        if (!pic.glow[i]) {
          // Magic light and moonlight color what they touch.
          const own = RAMP[pic.mat[i] * 8 + 5];
          r += step(tint[0][i], d) * (60 + (own >> 16) * 0.6);
          g += step(tint[1][i], d) * (60 + ((own >> 8) & 255) * 0.6);
          b += step(tint[2][i], d) * (60 + (own & 255) * 0.6);
        }
      }
      const o = i * 4;
      out[o] = r + step(halo[i * 3], d) * 190;
      out[o + 1] = g + step(halo[i * 3 + 1], d) * 190;
      out[o + 2] = b + step(halo[i * 3 + 2], d) * 190;
      out[o + 3] = 255;
    }
  return out;
}
