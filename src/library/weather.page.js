// ---------- The weather ----------
// It rains and snows around the room, never on the books. It must be magic.

// often: times out of 100 that it comes up. light and sun: how much gets through the clouds.
const WEATHER = {
  clear: { often: 36, light: 1, sun: 1 },
  rain: { often: 18, light: 0.8, sun: 0.2 },
  storm: { often: 12, light: 0.66, sun: 0 },
  snow: { often: 15, light: 0.92, sun: 0.4 },
  fog: { often: 12, light: 0.88, sun: 0.3 },
  magic: { often: 7, light: 1, sun: 1 }, // a rainbow by day, northern lights by night
};

function randomWeather(luck = Math.random()) {
  let left = luck * 100;
  return Object.keys(WEATHER).find((name) => (left -= WEATHER[name].often) < 0) ?? "clear";
}

// Finds what is outside: 1 is the sky, 2 is the rock, the edge of the floor and the top of the walls, and 3 is the glass of the windows.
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
      outside[i] = z === FAR ? 1 : isWindow ? 3 : 2;
      if (isWindow) pic.glow[i] *= 0.7 + 0.3 * WEATHER[weather].light;
      if (outside[i] !== 2) continue;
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
  const { width, height, depth, outside } = pic, color = colors(SKY.fog[day ? "day" : "night"])[4].map((v) => v + (day ? 8 : 14));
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
    if (sx < 0 || sy < 0 || sx >= width || sy >= height || !outside[i] || (behind && outside[i] !== 1)) return;
    const o = i * 4;
    out[o] += (r - out[o]) * k; out[o + 1] += (g - out[o + 1]) * k; out[o + 2] += (b - out[o + 2]) * k;
  };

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
}
