// ---------- The sky and the weather ----------
// It rains and snows around the room, never on the books. It must be magic.

// often: times out of 100 that it comes up. light and sun: how much gets through the clouds. clouds: less makes more of them.
// day and night: the colors of the sky, from top to bottom.
const WEATHER = {
  clear: { often: 36, light: 1, sun: 1, clouds: 0.6, day: "7fa9d6 a3c3e0 cfd9dc f0d9b8 f6c79c", night: "090818 0f0d26 181336 251a47 372456" },
  rain: { often: 18, light: 0.8, sun: 0.2, clouds: 0.44, day: "61748a 76889b 8c9ca9 a2aeb5 b5bdbd", night: "080a14 0d111e 141a2a 1d2438 283047" },
  storm: { often: 12, light: 0.66, sun: 0, clouds: 0.4, day: "363f52 465064 596376 6e7685 848892", night: "05060d 0a0a18 110f24 1a1633 261e44" },
  snow: { often: 15, light: 0.92, sun: 0.4, clouds: 0.52, day: "93a8bd a9bbcb c0ced8 d5dee2 e6e9e6", night: "0e1229 171c38 222848 30375a 434a6c" },
  fog: { often: 12, light: 0.88, sun: 0.3, clouds: 0.5, day: "8fa3b3 a7b6c0 bfc9cd d3d9d8 e2e4df", night: "10121f 1a1d2e 272b3f 383c52 4b4e66" },
  magic: { often: 7, light: 1, sun: 1, clouds: 0.62, day: "6fa3dc 94bfe6 bfdcec e4e6d6 f8d9b4", night: "050a1c 08132a 0f1e38 1b2847 2b3158" }, // a rainbow by day, northern lights by night
};

function randomWeather(luck = Math.random()) {
  let left = luck * 100;
  return Object.keys(WEATHER).find((name) => (left -= WEATHER[name].often) < 0) ?? "clear";
}

const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4), 16)];
const mix = (from, to, k) => from.map((v, n) => v + (to[n] - v) * k);
const RAINBOW = ["d8504e", "ee9648", "f4dc6c", "72bf6c", "4f93d6", "8160bd"].map(rgb);
const AURORA = ["7af0a0", "3ec4a8", "965cd6"].map(rgb);

// Smooth random hills, for the clouds.
function noise(x, y, seed) {
  const i = Math.floor(x), j = Math.floor(y), ease = (k) => k * k * (3 - 2 * k), u = ease(x - i), v = ease(y - j);
  const a = random(i, j, seed), b = random(i + 1, j, seed), c = random(i, j + 1, seed), d = random(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function paintSky(day, weather) {
  const { clouds, day: dayColors, night } = WEATHER[weather], bands = (day ? dayColors : night).split(" ").map(rgb);
  const { width, height } = pic, moonX = width * 0.83, moonY = height * 0.13, r = Math.min(26, width * 0.07);
  const clean = weather === "clear" || weather === "magic", moon = clean || (weather === "snow" && !day);
  const arc = Math.min(width * 0.47, height * 0.74), thick = Math.max(3, Math.round(arc / 45));
  return (sx, sy, d) => {
    let color = bands[Math.round(clamp((sy / height) * (bands.length - 1) + d * 0.6, 0, bands.length - 1))];
    const cloud = noise(sx / 90, sy / 13, 93) * 0.65 + noise(sx / 34, sy / 6, 94) * 0.35 + d * 0.07;
    if (cloud > clouds) color = color.map((v) => v + (day ? 20 : 8) * (cloud > clouds + 0.1 ? 2 : 1) * (clean ? 1 : 0.7));
    if (day && weather === "magic") {
      const band = Math.floor((arc - Math.hypot(sx - width / 2, sy - height * 0.86)) / thick + d * 0.7);
      if (RAINBOW[band]) color = mix(color, RAINBOW[band], sy > height * 0.72 ? 0.3 : 0.58);
    }
    if (!moon) return color;
    const far = Math.hypot(sx - moonX, sy - moonY);
    if (far < r) {
      const u = (sx - moonX) / r, v = (sy - moonY) / r;
      if (day) return Math.hypot(u + 0.1, v + 0.1) < 0.8 ? [255, 246, 200] : [255, 226, 140];
      const shade = Math.hypot(u + 0.45, v - 0.2) < 0.95 ? 1 : 0;
      const hole = [[0.35, -0.3, 0.2], [-0.2, 0.35, 0.26], [0.45, 0.4, 0.14], [-0.35, -0.35, 0.14]].some(([a, b, k]) => Math.hypot(u - a, v - b) < k);
      return hole ? [196, 186, 176] : shade ? [236, 226, 200] : [214, 202, 184];
    }
    if (far < r * 2.6) color = color.map((v, n) => v + Math.round((1 - far / (r * 2.6)) * 5 + d) * [6, 6, 8][n]);
    if (clean && !day && random(sx, sy, 91) > 0.9982) return random(sx, sy, 92) > 0.7 ? [255, 246, 214] : [150, 146, 190];
    return color;
  };
}

// Finds what is outside: 1 is the sky, also through the windows, and 2 is the rock, the edge of the floor and the top of the walls.
// Then it wets it or covers it with snow.
function touchOutside(weather) {
  const { width, height, left, top, depth, nz } = pic, outside = (pic.outside = new Uint8Array(width * height)), roofs = (pic.roofs = []);
  const wet = weather === "rain" || weather === "storm";
  for (let sy = 0, i = 0; sy < height; sy++)
    for (let sx = 0; sx < width; sx++, i++) {
      const z = depth[i], x = sy + top + 0.5 + (sx + left + 0.5) / 2 + z, y = x - sx - left - 0.5, sign = z > 1e5;
      const isWindow = pic.mat[i] === MAT.pane || pic.mat[i] === MAT.darkpane;
      const isTower = x < 7 && y < 7 && nz[i] > 0.9;
      const isEdge = z > 0.9 && z < 1.1 && pic.mat[i] === MAT.stone;
      if (sign || (z !== FAR && !isWindow && !isEdge && z > -5 && x > -0.5 && y > -0.5 && !isTower)) {
        // A little snow on the sign too
        if (sign && weather === "snow" && pic.mat[i] <= MAT.wood) {
          const deep = 2 + Math.round(noise(sx / 5, 0, 95) * 2);
          for (let up = 1; up <= deep; up++) if (sy >= up && depth[i - up * width] < 1e5) { pic.mat[i] = MAT.white; pic.glow[i] = up === deep ? 0.72 : 0.95; break; }
        }
        continue;
      }
      outside[i] = z === FAR || isWindow ? 1 : 2;
      if (isWindow) pic.glow[i] *= 0.7 + 0.3 * WEATHER[weather].light;
      if (outside[i] === 1) continue;
      if (nz[i] > 0.9 && z > 0) roofs.push(i);
      if (wet) pic.tone[i] -= 0.14;
      if (weather === "snow") {
        const deep = 1 + Math.round(random(sx >> 1, 0, 96) * 2), drips = nz[i] < 0.5 && z > 0 && sy >= deep && nz[i - deep * width] > 0.9 && outside[i - deep * width];
        if ((nz[i] > 0.9 && (z > 1.1 || random(sx >> 2, sy >> 1, 97) > 0.3)) || drips) { pic.mat[i] = MAT.white; pic.tone[i] = 0.8; }
      }
    }
}

// A sea of fog that the rock sinks into.
function fogOver(out, day) {
  const { width, height, depth, outside } = pic, color = rgb((day ? WEATHER.fog.day : WEATHER.fog.night).split(" ")[4]).map((v) => v + (day ? 8 : 14));
  for (let sy = 0, i = 0; sy < height; sy++)
    for (let sx = 0; sx < width; sx++, i++) {
      if (!outside[i] || depth[i] > 0) continue;
      const wave = noise(sx / 60, sy / 11, 101) * 0.6 + noise(sx / 23, sy / 5, 102) * 0.3, sea = (sy / height - 0.66) * 3.4 + wave - 0.4;
      const k = Math.round(clamp(sea + DITHER[(sy & 3) * 4 + (sx & 3)] * 0.2, 0, 0.92) * 7) / 7;
      for (let c = 0; c < 3; c++) out[i * 4 + c] += (color[c] - out[i * 4 + c]) * k;
    }
}

// ---------- The weather that moves ----------

// One soft flash every 11 seconds or so. Gives its strength, from 0 to 1.
function lightning(time) {
  const turn = Math.floor(time / 11), since = time - turn * 11 - 3 - random(turn, 98) * 6;
  return { turn, power: since < 0 || since > 0.6 ? 0 : 1 - since / 0.6 };
}

function paintWeather(picture, out, time) {
  const { width, height, outside, roofs, weather, day } = picture, area = width * height;
  const blend = (sx, sy, [r, g, b], k, behind = false) => {
    const i = sy * width + sx;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height || !outside[i] || (behind && outside[i] === 2)) return;
    const o = i * 4;
    out[o] += (r - out[o]) * k; out[o + 1] += (g - out[o + 1]) * k; out[o + 2] += (b - out[o + 2]) * k;
  };
  const wrap = (v, size) => ((v % size) + size) % size;

  if (weather === "rain" || weather === "storm") {
    const storm = weather === "storm", color = day ? [226, 236, 244] : [150, 170, 215], lean = storm ? 0.55 : 0.25;
    for (let n = 0; n < area / (storm ? 420 : 640); n++) {
      const near = n % 3 === 0, long = near ? 9 : 5, speed = (near ? 330 : 230) + random(n, 1) * 60;
      const y = Math.floor(wrap(random(n, 2) * (height + 20) + time * speed, height + 20)) - 10, x = random(n, 3) * (width + height * lean);
      for (let v = 0; v < long; v++) blend(Math.floor(x - (y + v) * lean), y + v, color, near ? 0.45 : 0.24);
    }
    const beat = Math.floor(time * 8);
    for (let n = 0; n < roofs.length / 50; n++) {
      const i = roofs[Math.floor(random(n, beat, 4) * roofs.length)];
      blend(i % width, Math.floor(i / width) - 1, color, 0.7);
    }
  }

  if (weather === "storm") {
    const { turn, power } = lightning(time);
    if (power) {
      for (let i = 0; i < area; i++) {
        const light = power * (outside[i] ? 60 : 16), o = i * 4;
        out[o] += light * 0.85; out[o + 1] += light * 0.9; out[o + 2] += light;
      }
      // It falls on one side, so the room doesn't hide it.
      let x = width * (random(turn, 5) < 0.5 ? 0.06 + random(turn, 6) * 0.2 : 0.74 + random(turn, 6) * 0.2);
      for (let y = 0; y < height * 0.62; y++) {
        x += (random(y >> 4, turn, 7) - 0.5) * 2.6 + (random(y >> 1, turn, 8) - 0.5) * 1.6;
        if (outside[y * width + Math.floor(x)] !== 1) break; // it hits the walls
        for (let u = -2; u <= 3; u++) blend(Math.floor(x) + u, y, [246, 244, 255], power * (u === 0 || u === 1 ? 1 : 0.25), true);
      }
    }
  }

  if (weather === "snow") {
    for (let n = 0; n < area / 380; n++) {
      const near = n % 5 === 0, y = Math.floor(wrap(random(n, 1) * height + time * (near ? 34 : 16 + random(n, 2) * 10), height));
      const x = Math.floor(wrap(random(n, 3) * width + Math.sin(time * 0.7 + n) * 5 - y * 0.12, width)), k = near ? 1 : day ? 0.85 : 0.6;
      blend(x, y, [255, 255, 255], k);
      if (near) { blend(x + 1, y, [255, 255, 255], k); blend(x, y + 1, [236, 242, 250], k); blend(x + 1, y + 1, [220, 228, 242], k); }
    }
  }

  if (weather === "fog") {
    const color = day ? [240, 242, 238] : [112, 116, 142];
    for (let n = 0; n < 9 + width / 90; n++) {
      const wide = 50 + random(n, 1) * 90, high = 4 + random(n, 2) * 7, y = Math.floor(height * (n % 4 ? 0.55 + random(n, 3) * 0.4 : random(n, 3) * 0.5));
      const x = Math.floor(wrap(random(n, 4) * (width + 300) + time * (3 + random(n, 5) * 5), width + 300)) - 150;
      for (let v = -high; v <= high; v++)
        for (let u = -wide; u <= wide; u++) {
          const sx = Math.floor(x + u), sy = Math.floor(y + v);
          if (1 - (u / wide) ** 2 - (v / high) ** 2 > DITHER[(sy & 3) * 4 + (sx & 3)] + 0.5) blend(sx, sy, color, 0.38);
        }
    }
  }

  if (weather === "magic" && !day) {
    // Three curtains of light. Every column of pixels goes up and fades.
    const tall = Math.min(height, 600);
    for (let n = 0; n < 3; n++)
      for (let sx = 0; sx < width; sx++) {
        const u = sx / Math.max(width, 500), base = Math.floor(height * (0.2 + n * 0.11) + Math.sin(u * 7 + n * 2 + time * 0.16) * height * 0.06 + Math.sin(u * 17 - time * 0.23 + n) * height * 0.02);
        const shine = 0.35 + 0.65 * noise(sx / 11 + time * 0.5, n, 99), high = tall * (0.1 + 0.07 * noise(sx / 26 - time * 0.3, n, 100));
        for (let v = 0; v < high && v <= base; v++) {
          const sy = base - v, i = sy * width + sx, o = i * 4;
          if (outside[i] !== 1 || out[o] > 160) continue; // the room and the moon are in front
          const fade = v / high, d = DITHER[(sy & 3) * 4 + (sx & 3)], k = Math.round((Math.min(1, v / 4) * (1 - fade) * shine + d * 0.22) * 5) * 0.124;
          if (k <= 0) continue;
          const [r, g, b] = fade > 0.62 + d * 0.3 ? AURORA[2] : fade > 0.25 + d * 0.3 ? AURORA[1] : AURORA[0];
          out[o] += (r - out[o]) * k; out[o + 1] += (g - out[o + 1]) * k; out[o + 2] += (b - out[o + 2]) * k;
        }
      }
  }
}
