// ---------- The sky ----------

// day and night: the colors from top to bottom.
// clouds and nightClouds: from the lit top to the shaded base. cover: full skies have a roof of clouds.
const SKY = {
  clear: { day: "5296d8 74b0e6 9ccbf0 c9e4f3 f7ead6", clouds: "ffffff eaf3fb c6dbf0 9dbbdf", night: "070718 0d0c26 171336 251a48 3a2659", nightClouds: "4a4676 353160 28254d 1f1c3e" },
  rain: { cover: true, day: "61748a 71849a 8596a8 9babb6 b3bdc0", clouds: "b4bfc9 95a3b1 788797 5f6e80", night: "080a14 0d111e 141a2a 1d2438 2a324a", nightClouds: "3a4259 2b3247 1f2537 171c2b" },
  storm: { cover: true, day: "3d475b 4a5568 5d687a 737d8b 8d949c", clouds: "8a93a2 687285 4d576a 39424f", night: "05060d 0b0b19 121026 1c1836 2a2149", nightClouds: "403a5c 2c2845 1d1b32 131224" },
  snow: { cover: true, day: "9db3c8 b0c3d3 c5d4de d9e3e8 ebeeec", clouds: "f6f9fb dde6ed bfcdd9 a3b4c5", night: "0e1229 171c38 222848 30375a 474e72", nightClouds: "555c80 3f466a 2f3556 232845" },
  fog: { day: "9db0be b0bec7 c4cdd1 d6dcdb e4e6e1", clouds: "e6eae9 d8dedf c8d0d3 b9c3c8", night: "10121f 1a1d2e 272b3f 383c52 4d5069", nightClouds: "454a62 383c53 2d3145 24283a" },
  magic: { day: "4a93dc 71b1ea 9fd0f3 cbe8f2 fbe9cd", clouds: "ffffff f0f6fc d0e2f3 aac4e4", night: "050a1c 08132a 0f1e38 1b2847 2e345e", nightClouds: "35426a 273356 1c2745 141d36" },
};

const rgb = (hex) => [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4), 16)];
const colors = (list) => list.split(" ").map(rgb);
const mix = (from, to, k) => from.map((v, n) => v + (to[n] - v) * k);
const RAINBOW = colors("d8504e ee9648 f4dc6c 72bf6c 4f93d6 8160bd");
const AURORA = colors("7af0a0 3ec4a8 965cd6");

// Smooth random hills.
function noise(x, y, seed) {
  const i = Math.floor(x), j = Math.floor(y), ease = (k) => k * k * (3 - 2 * k), u = ease(x - i), v = ease(y - j);
  const a = random(i, j, seed), b = random(i + 1, j, seed), c = random(i, j + 1, seed), d = random(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// The color of the sky at a height, from 0 at the top to 1.
function skyColor(bands, k) {
  const at = clamp(k, 0, 1) * (bands.length - 1), n = Math.min(bands.length - 2, Math.floor(at));
  return mix(bands[n], bands[n + 1], at - n);
}

function moonPlace() {
  return { x: pic.width * 0.83, y: pic.height * 0.13, r: clamp(pic.width * 0.06, 14, 34) };
}

function paintSky(day, weather) {
  const bands = colors(SKY[weather][day ? "day" : "night"]), steps = 22;
  const { width, height } = pic, moon = moonPlace(), r = moon.r;
  const clean = weather === "clear" || weather === "magic";
  const arc = Math.min(width * 0.47, height * 0.74), thick = Math.max(3, Math.round(arc / 45));
  return (sx, sy, d) => {
    let color = skyColor(bands, Math.round((sy / height) * steps + d * 0.5) / steps);
    if (day && weather === "magic") {
      const band = Math.floor((arc - Math.hypot(sx - width / 2, sy - height * 0.86)) / thick + d * 0.7);
      if (RAINBOW[band]) color = mix(color, RAINBOW[band], sy > height * 0.72 ? 0.3 : 0.58);
    }
    if (!clean && (day || weather !== "snow")) return color;
    const far = Math.hypot(sx - moon.x, sy - moon.y);
    if (far < r) {
      const u = (sx - moon.x) / r, v = (sy - moon.y) / r;
      if (day) return Math.hypot(u + 0.1, v + 0.1) < 0.8 ? [255, 246, 200] : [255, 226, 140];
      const shade = Math.hypot(u + 0.45, v - 0.2) < 0.95 ? 1 : 0;
      const hole = [[0.35, -0.3, 0.2], [-0.2, 0.35, 0.26], [0.45, 0.4, 0.14], [-0.35, -0.35, 0.14]].some(([a, b, k]) => Math.hypot(u - a, v - b) < k);
      return hole ? [196, 186, 176] : shade ? [236, 226, 200] : [214, 202, 184];
    }
    const ring = Math.ceil((far / r - 1) * 2.4 + d * 0.3); // a soft light around it, in three rings
    if (ring < 4) color = mix(color, day ? [255, 240, 190] : [150, 140, 190], (4 - ring) * 0.07);
    if (clean && !day && random(sx, sy, 91) > 0.9985) return random(sx, sy, 92) > 0.7 ? [255, 246, 214] : [150, 146, 190];
    return color;
  };
}

// A cloud is a heap of balls on a flat base, lit from the side of the sun. Each pixel has a tone from 1, lit, to 4, or 0 where there is no cloud.
function cloudShape(wide, high, seed) {
  const tones = new Uint8Array(wide * high), balls = [], count = 3 + Math.round((wide / high) * 0.8), peak = 0.35 + random(seed, 1) * 0.3;
  const add = (x, r, y) => balls.push([clamp(x, r + 1, wide - r - 1), y, r]);
  for (let n = 0; n < count; n++) {
    const u = (n + 0.35 + random(n, seed, 2) * 0.3) / count, hill = 1 - Math.abs(u - peak) / (u < peak ? peak : 1 - peak), tall = high * (0.36 + 0.6 * hill * (0.7 + random(n, seed, 3) * 0.3));
    const r = Math.max((wide / count) * 0.56, Math.min(tall * 0.56, high * 0.42));
    add(u * wide, r, high - Math.max(tall, r * 0.9) + r);
    if (tall > r * 1.3) add(u * wide + (random(n, seed, 4) - 0.5) * r, r * 1.15, high - r * 0.5); // what holds it up
    add(u * wide + (random(n, seed, 5) - 0.5) * r * 2.4, r * 0.45, high - tall * (0.35 + random(n, seed, 6) * 0.35)); // a small bump
    if (n) add((n / count) * wide, Math.min((wide / count) * 0.62, high * 0.34), high * 0.78); // no gap between this one and the last
  }
  for (let y = 0; y < high; y++)
    for (let x = 0; x < wide; x++) {
      let front = 0, light = 0;
      for (const [cx, cy, r] of balls) {
        const dx = (x + 0.5 - cx) / r, dy = (y + 0.5 - cy) / r, inside = 1 - dx * dx - dy * dy;
        if (inside <= 0) continue;
        // The balls melt into each other, so there are no hard lines between them.
        const weight = inside ** 3;
        front += weight;
        light += weight * (dx * 0.42 - dy * 0.85);
      }
      const corner = high * 0.16 - (high - y - 0.5); // round corners below
      if (!front || (corner > 0 && Math.min(x, wide - 1 - x) < corner * 1.8)) continue;
      light = light / front + 0.42 - (y / high) * 0.72 + DITHER[(y & 3) * 4 + (x & 3)] * 0.08;
      tones[y * wide + x] = light > 0.38 ? 1 : light > 0.02 ? 2 : light > -0.36 ? 3 : 4;
    }
  return tones;
}

// Three rows of clouds: the far ones are small, pale and slow.
function makeClouds(day, weather) {
  const { width, height } = pic, look = SKY[weather], bands = colors(look[day ? "day" : "night"]), tones = colors(look[day ? "clouds" : "nightClouds"]);
  const scale = clamp(height / 640, 0.7, 1.7), clouds = [];
  const row = (seed, every, wide, high, from, to, speed, haze) => {
    const count = Math.max(1, Math.round(width / (every * scale))), track = width + wide * 1.4 * scale;
    for (let n = 0; n < count; n++) {
      const w = Math.round(wide * scale * (0.7 + random(n, seed, 5) * 0.6)), h = Math.round(high * scale * (0.7 + random(n, seed, 6) * 0.6)), y = Math.round(height * (from + (to - from) * random(n, seed, 7)));
      clouds.push({ x: ((n + random(n, seed, 8) * 0.7) / count) * track, y, wide: w, high: h, track, speed: speed * (0.85 + random(n, seed, 9) * 0.3), tones: cloudShape(w, h, n * 7 + seed), colors: tones.map((tone) => mix(tone, skyColor(bands, (y + h) / height), haze).map(Math.round)) });
    }
  };
  if (look.cover) {
    row(1, 120, 90, 22, 0.42, 0.66, 1.5, 0.5);
    row(2, 95, 190, 58, 0.08, 0.26, 2.6, 0.22);
    row(3, 85, 250, 80, -0.1, 0.02, 4, 0);
  } else {
    row(1, 170, 70, 15, 0.56, 0.78, 1, 0.5);
    row(2, 260, 130, 42, 0.2, 0.46, 2, 0.16);
    row(3, 460, 210, 72, 0.03, 0.2, 3.2, 0);
  }
  return clouds;
}

// ---------- The sky that moves ----------

const wrap = (v, size) => ((v % size) + size) % size;

// Something that happens now and then. Gives which time it is and how far it has got, from 0 to 1, or nothing.
function sometimes(time, every, long, seed) {
  const turn = Math.floor(time / every), since = time - turn * every - random(turn, seed) * (every - long);
  return since < 0 || since > long ? null : { turn, k: since / long };
}

const BIRD = [["#...#", ".#.#.", "..#.."], [".....", "#####", "..#.."], ["..#..", ".###.", "#...#"], [".....", "#####", "..#.."]];
const BAT = [["#.....#", "##.#.##", ".#####.", "...#..."], [".......", ".#.#.#.", "#######", "#..#..#"]];

function paintMovingSky(picture, out, time) {
  const { width, height, outside, weather, day, clouds } = picture, clean = weather === "clear" || weather === "magic";
  const dot = (sx, sy, [r, g, b], k = 1) => {
    const i = sy * width + sx, o = i * 4;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height || outside[i] !== 1) return;
    out[o] += (r - out[o]) * k; out[o + 1] += (g - out[o + 1]) * k; out[o + 2] += (b - out[o + 2]) * k;
  };

  if (clean && !day) {
    // Some stars shine more and less
    for (let n = 0; n < (width * height) / 14000; n++) {
      const x = Math.floor(random(n, 1, 93) * width), y = Math.floor(random(n, 2, 93) * height * 0.8), shine = Math.sin(time * (0.6 + random(n, 3, 93)) + n * 2.4);
      dot(x, y, [255, 250, 225], 0.35 + 0.65 * Math.max(0, shine));
      if (shine > 0.75) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) dot(x + u, y + v, [190, 186, 230], (shine - 0.75) * 2.4);
    }
    const star = sometimes(time, 19, 0.8, 94);
    if (star) {
      const left = random(star.turn, 95) < 0.5, x = width * (left ? 0.05 : 0.95) + (left ? 1 : -1) * star.k * height * 0.4, y = height * (0.05 + random(star.turn, 96) * 0.15 + star.k * 0.16);
      for (let n = 0; n < 26; n++) dot(Math.round(x - (left ? n : -n)), Math.round(y - n * 0.4), [255, 250, 230], (1 - n / 26) * Math.sin(Math.PI * star.k));
    }
  }
  if (weather === "magic" && !day) paintAurora(picture, out, time);

  for (const cloud of clouds) {
    const x = Math.floor(wrap(cloud.x + time * cloud.speed, cloud.track)) - cloud.wide, from = Math.max(0, -x), to = Math.min(cloud.wide, width - x);
    for (let v = Math.max(0, -cloud.y); v < cloud.high && cloud.y + v < height; v++)
      for (let u = from, i = (cloud.y + v) * width + x + u, c = v * cloud.wide + u; u < to; u++, i++, c++) {
        if (!cloud.tones[c] || outside[i] !== 1) continue;
        const color = cloud.colors[cloud.tones[c] - 1], o = i * 4;
        out[o] = color[0]; out[o + 1] = color[1]; out[o + 2] = color[2];
      }
  }

  // Smoke, that the wind takes
  const { x: cx, y: cy, z: cz } = picture.chimney;
  for (let n = 0; n < 7; n++) {
    const age = wrap(time * 0.13 + n / 7, 1), r = 2 + age * 7, x = Math.round(cx - cy - picture.left + age * age * 34 + Math.sin(age * 7 + n) * 2), y = Math.round((cx + cy) / 2 - cz - picture.top - age * 52);
    for (let v = -9; v <= 9; v++)
      for (let u = -9; u <= 9; u++) {
        const far = Math.hypot(u, v) / r;
        if (far < 1 && 1 - age > 0.25 + far * 0.3 + DITHER[((y + v) & 3) * 4 + ((x + u) & 3)] * 0.5) dot(x + u, y + v, day ? [236, 236, 238] : [104, 98, 128], 0.62);
      }
  }

  // A few birds go by, or bats at night.
  const flock = clean && sometimes(time, 31, 14, 97);
  if (flock) {
    const back = random(flock.turn, 98) < 0.5, x = (back ? 1 - flock.k : flock.k) * (width + 80) - 40, y = height * (0.1 + random(flock.turn, 99) * 0.3);
    const wings = day ? BIRD : BAT, color = day ? [52, 62, 92] : [18, 14, 34];
    for (let n = 0; n < 3 + (flock.turn % 3); n++) {
      const rows = wings[Math.floor(time * 5 + n * 1.3) % wings.length], bx = Math.round(x + (back ? 1 : -1) * n * 11), by = Math.round(y + (n % 2 ? n : -n) * 5 + Math.sin(time * 1.4 + n) * 4);
      rows.forEach((row, v) => [...row].forEach((c, u) => c === "#" && dot(bx + u, by + v, color)));
    }
  }
}

// Three curtains of light. Every column of pixels goes up and fades.
function paintAurora({ width, height, outside }, out, time) {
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
