// ---------- What moves ----------
// Paints the sky, the weather, who lives there, fire, bubbles and blinking eyes over the finished picture.

function paintMoving(picture, out, time) {
  const { width, height, left, top, depth } = picture;
  const set = (x, y, z, dx, dy, name, level, lift = 2) => {
    const sx = Math.round(x - y + dx) - left, sy = Math.round((x + y) / 2 - z + dy) - top;
    if (sx < 0 || sy < 0 || sx >= width || sy >= height) return;
    const i = sy * width + sx;
    if ((x + y - 2 * (sy + top + 0.5)) / 2 + lift < depth[i]) return;
    const color = RAMP[MAT[name] * 8 + clamp(level, 0, 7)];
    out[i * 4] = color >> 16; out[i * 4 + 1] = (color >> 8) & 255; out[i * 4 + 2] = color & 255;
  };
  paintMovingSky(picture, out, time);
  paintWeather(picture, out, time);
  paintLife(picture, out, time, set);
  const beat = Math.floor(time * 8);
  for (const m of picture.moving) {
    if (m.kind === "flame") {
      const f = Math.floor(random(m.seed, beat >> 1) * 3);
      const rows = [["  5 ", " 56 ", " 675", " 575", "  4 "], ["    ", " 5  ", " 66 ", " 575", "  4 "], ["   5", "  56", " 675", " 574", "  4 "]][f];
      rows.forEach((row, r) => [...row].forEach((c, n) => c !== " " && set(m.x, m.y, m.z, n - 2, r - 5, "fire", +c)));
    } else if (m.kind === "fire") {
      for (let u = 0; u < m.wide; u++) {
        const k = 1 - Math.abs(u - m.wide / 2 + 0.5) / (m.wide / 2);
        const high = m.high * (0.25 + 0.75 * k) * (0.55 + 0.45 * Math.sin(u * 1.3 + beat * 0.9) * Math.sin(u * 0.6 - beat * 0.55) + random(u, beat, 3) * 0.3);
        for (let v = 0; v < high; v++) set(m.x, m.y, m.z, u - m.wide / 2, -v, "fire", Math.round(6.4 - (v / high) * 4.6 - (1 - k) * 1.6), 4);
      }
    } else if (m.kind === "flag") {
      for (let u = 1; u < 20; u++)
        for (let v = 0; v < 11; v++) {
          if (u > 12 && Math.abs(v - 5) < (u - 12) * 0.7) continue;
          const wave = Math.sin(u * 0.5 - time * 3) * u * 0.08;
          set(m.x, m.y, m.z, u, v + Math.round(wave), v === 0 || v === 10 ? "gold" : "purple", (v === 0 || v === 10 ? 4 : 3) + (Math.cos(u * 0.5 - time * 3) > 0.3 ? 1 : 0), 30);
        }
    } else if (m.kind === "bubbles") {
      for (let n = 0; n < 7; n++) {
        const life = (time * (0.25 + random(n, 1) * 0.2) + random(n, 2)) % 1, a = n * 2.4;
        const x = Math.cos(a) * m.r * 0.7, up = life * m.high;
        if (life < 0.3) { set(m.x, m.y, m.z, x, Math.sin(a) * 2 - 1, m.color, 6, 14); set(m.x, m.y, m.z, x + 1, Math.sin(a) * 2 - 1, m.color, 5, 14); set(m.x, m.y, m.z, x, Math.sin(a) * 2 - 2, m.color, 7, 14); }
        else set(m.x, m.y, m.z, x + Math.sin(life * 9 + n) * 2, -up, m.color, life > 0.75 ? 3 : 5, 14);
      }
    } else if (m.kind === "sparks") {
      for (let n = 0; n < m.count; n++) {
        const life = (time * (0.1 + random(n, 5) * 0.1) + random(n, 6)) % 1, a = n * 2.4 + time * 0.4;
        const level = Math.round(4 + Math.sin(life * Math.PI) * 3);
        set(m.x, m.y, m.z, Math.cos(a) * m.r, -life * m.high + 6, m.color, level, 20);
        if (n % 3 === 0 && level > 6) for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) set(m.x, m.y, m.z, Math.cos(a) * m.r + u, -life * m.high + 6 + v, m.color, 5, 20);
      }
    } else if (m.kind === "portal") {
      for (let v = -26; v < 26; v++)
        for (let u = -16; u < 16; u++) {
          const far = Math.hypot(u / 15, v / 24);
          if (v > 0 ? far > 1 : Math.abs(u) > 15) continue;
          const turn = Math.sin(Math.atan2(v / 1.6, u) * 3 + far * 9 - time * 2) + Math.sin(far * 14 + time * 1.4) * 0.5;
          const level = Math.round(3.6 + turn * 1.5 + (1 - far) * 2.6 + DITHER[((v & 3) * 4) + (u & 3)]);
          const x = m.side ? m.middle + u : 3.2, y = m.side ? 3.2 : m.middle + u;
          set(x, y, m.up + v, 0, 0, far < 0.3 ? "crystal" : "purple", level, 1.5);
        }
    } else if (m.kind === "blink") {
      if ((time * 0.35 + random(m.seed, 1) * 9) % 1 > 0.05) continue;
      const wide = m.rows[0].length;
      m.rows.forEach((row, r) => { for (let c = 0; c < wide; c++) if (row[m.flip ? wide - 1 - c : c] === "e") set(m.x, m.y, m.z, c - (wide >> 1), r - m.rows.length, "black", 1, 3); });
    } else if (m.kind === "zzz") {
      for (let n = 0; n < 2; n++) {
        const life = (time * 0.22 + n / 2 + random(m.seed, 2)) % 1;
        if (life > 0.85) continue;
        const rows = life > 0.45 || m.big ? ["###", " # ", "###"] : ["##", "##"];
        if (life > 0.45 || m.big) [[0, 0], [1, 0], [2, 0], [1, 1], [0, 2], [1, 2], [2, 2]].forEach(([u, v]) => set(m.x, m.y, m.z, u + 4 + life * 6, v - life * 16, "white", 7, 30));
        else set(m.x, m.y, m.z, 3 + life * 6, -life * 16, "white", 6, 30);
      }
    }
  }
}
