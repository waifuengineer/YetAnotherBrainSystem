// ---------- Things in the library ----------
// (x, y, z) is the middle of the base of a thing, unless it hangs from a wall.
// side says which wall: 0 is the left one (looks to +x), 1 the right one (looks to +y).

const BAY = 36; // width of a bookcase with its space
const LEVEL = 102; // height of a floor
const CORNER = 15; // the bays start here, away from the corner

const pick = (list, a, b, c) => list[Math.floor(random(a, b, c) * list.length)];

// A box against a wall: along the wall, away from it, and up.
function wallBox(side, along, away, z, length, depth, h, material, texture, solid) {
  if (side) box(along, away, z, length, depth, h, material, texture, solid);
  else box(away, along, z, depth, length, h, material, texture, solid);
}
const wallSpot = (side, along, away) => (side ? [along, away] : [away, along]);

// Balls in a row, for ropes, tails and tubes that are not upright.
function rod(a, b, r0, r1, material, texture, solid = false) {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / Math.max(0.6, Math.min(r0, r1) * 0.6));
  for (let s = 0; s <= steps; s++) {
    const k = s / steps, r = r0 + (r1 - r0) * k;
    ball(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, r, r, r, material, texture, solid);
  }
}

// ---------- Textures ----------

const grain = (seed) => (x, y, z, face) => {
  const long = face === 2 ? x + y * 0.13 : z;
  const wide = face === 0 ? y : face === 1 ? x : y;
  return (random(Math.floor(wide), Math.floor(long / 9 + random(Math.floor(wide), seed) * 9), seed) - 0.5) * 0.22;
};

function bricks(x, y, z, face) {
  if (face === 2) return 0.12 + (random(Math.floor(x / 5), Math.floor(y / 5)) - 0.5) * 0.2;
  const along = (face === 0 ? y : x) + 400, row = Math.floor(z / 7);
  const shifted = along + (row & 1) * 7, column = Math.floor(shifted / 14);
  const u = shifted - column * 14, v = z - row * 7;
  if (v < 1 || u < 1) return -0.42;
  const tone = (random(column, row, face + 5) - 0.5) * 0.3;
  return tone + (v > 6 ? 0.12 : 0) + (random(Math.floor(along), Math.floor(z), 9) > 0.93 ? -0.14 : 0);
}

function planks(x, y, z, face) {
  if (face !== 2) return grain(4)(x, y, z, face);
  const row = Math.floor(x / 7), long = y + random(row, 3) * 60, piece = Math.floor(long / 44);
  const u = x - row * 7, v = long - piece * 44;
  if (u < 1) return -0.4;
  if (v < 1) return -0.34;
  if ((v < 3 || v > 42) && u > 3 && u < 4.2) return -0.3; // nails
  return (random(row, piece, 8) - 0.5) * 0.3 + (random(Math.floor(x), Math.floor(long / 8), 2) - 0.5) * 0.16;
}

// ---------- Books ----------

const LEATHERS = [
  ["red", "wine"], ["blue", "teal"], ["green", "teal"], ["purple", "wine"], ["orange", "red"], ["teal", "green"],
  ["brown", "orange"], ["yellow", "orange"], ["wine", "purple"], ["blue", "purple"], ["green", "yellow"], ["ginger", "brown"], ["gray", "blue"], ["pink", "wine"],
];

function leather(tag, book) {
  const [main, other] = LEATHERS[tag % LEATHERS.length], luck = random(tag, book, 1);
  return MAT[luck < 0.76 ? main : luck < 0.95 ? other : "cream"];
}

// A standing book. Only the spine and the top show.
function book(side, along, away, z, thick, deep, high, tag, number) {
  const color = leather(tag, number), style = Math.floor(random(tag, number, 2) * 6), base = (random(tag, number, 3) - 0.5) * 0.34;
  const front = side ? 1 : 0;
  wallBox(side, along, away, z, thick, deep, high, color, (x, y, up, face) => {
    const h = Math.floor(up - z), u = Math.floor((side ? x : y) - along);
    if (face === 2) {
      const edge = u === 0 || (thick > 2 && u === thick - 1);
      if (!edge) mat = MAT.paper;
      return edge ? base : -0.1;
    }
    if (face !== front) return base - 0.1;
    const top = high - 1 - h;
    if (style === 0 && (h === 2 || top === 2)) { mat = MAT.gold; return -0.05; }
    if (style === 1 && (h === 1 || h === 3 || top === 1)) return base - 0.34;
    if (style === 2 && top > 1 && top < 5 && thick > 2) { mat = MAT.cream; return u === 0 ? -0.35 : -0.12; }
    if (style === 3 && (h === 1 || top === 1 || (top === 4 && u === 1))) { mat = MAT.gold; return -0.05; }
    if (style === 4 && top > 2 && top < 8 && u === 1 && top % 2) { mat = MAT.gold; return -0.1; }
    return base + (u === 0 ? 0.16 : u === thick - 1 && thick > 2 ? -0.18 : 0);
  }, false);
}

// A book on its side. long is its longest side.
function flatBook(x, y, z, w, d, high, tag, number) {
  const color = leather(tag, number), base = (random(tag, number, 3) - 0.5) * 0.3, turned = random(tag, number, 5) > 0.5;
  box(x, y, z, w, d, high, color, (px, py, up, face) => {
    if (face === 2) {
      const u = Math.min(px - x, x + w - px), v = Math.min(py - y, y + d - py);
      if (u > 1 && u < 2 && v > 1 || v > 1 && v < 2 && u > 1) { mat = MAT.gold; return -0.2; }
      return base + 0.06;
    }
    const h = Math.floor(up - z);
    if (face === (turned ? 0 : 1) && h > 0 && h < high - 1) { mat = MAT.paper; return h % 2 ? -0.05 : -0.2; }
    return base;
  });
}

// Loose books, one over the other.
function pile(x, y, z, books) {
  let up = z;
  for (const { tag, number } of books) {
    const luck = (n) => random(tag, number, n), w = 11 - Math.floor(luck(6) * 3), d = 9 - Math.floor(luck(7) * 2), high = 3 + Math.floor(luck(8) * 2);
    flatBook(Math.round(x - w / 2 + luck(9) * 3 - 1), Math.round(y - d / 2 + luck(10) * 3 - 1), up, w, d, high, tag, number);
    up += high;
  }
}

const PER_SHELF = 10, PER_CASE = 5 * PER_SHELF;
const BASE = 15; // the label with the section goes on the base
const caseHigh = (shelves) => BASE + shelves * 14 + 5;
// Ways to share a shelf of 30 pixels between 10 books. A 0 leaves space for something else.
const ROWS = [
  [3, 2, 4, 3, 3, 2, 3, 4, 2, 3],
  [2, 3, 3, 2, 4, 3, 4, 2, 3, 3],
  [4, 2, 3, 3, 2, 3, 2, 4, 3, 3],
  [3, 2, 2, 3, 2, 0, 2, 3, 2, 3, 2],
  [2, 3, 2, 0, 3, 2, 2, 3, 2, 2, 3],
  [3, 3, 2, 3, 4, 2, 3, -4],
  [-4, 3, 4, 2, 3, 3, 2, 3],
];

// Print letters as lines of ink, from 0 to 1. The first number is how wide the letter is when there is space.
const STROKES = {
  A: "3 0,0 0,.7 .5,1 1,.7 1,0|0,.38 1,.38", B: "3 0,0 0,1 .75,1 1,.8 .75,.55 0,.55|.75,.55 1,.3 .75,0 0,0", C: "3 1,.85 .7,1 .3,1 0,.75 0,.25 .3,0 .7,0 1,.15",
  D: "3 0,0 0,1 .6,1 1,.7 1,.3 .6,0 0,0", E: "3 1,1 0,1 0,0 1,0|0,.52 .7,.52", F: "3 1,1 0,1 0,0|0,.52 .7,.52", G: "3 1,.85 .7,1 .3,1 0,.75 0,.25 .3,0 1,0 1,.42 .6,.42",
  H: "3 0,0 0,1|1,0 1,1|0,.52 1,.52", I: "2 0,1 1,1|.5,1 .5,0|0,0 1,0", J: "3 1,1 1,.25 .7,0 .3,0 0,.25", K: "3 0,0 0,1|1,1 0,.45 1,0", L: "3 0,1 0,0 1,0", M: "4 0,0 0,1 .5,.45 1,1 1,0",
  N: "3 0,0 0,1 1,0 1,1", O: "3 .3,0 0,.25 0,.75 .3,1 .7,1 1,.75 1,.25 .7,0 .3,0", P: "3 0,0 0,1 .75,1 1,.78 .75,.48 0,.48", Q: "3 .3,0 0,.25 0,.75 .3,1 .7,1 1,.75 1,.25 .7,0 .3,0|.6,.3 1,-.1",
  R: "3 0,0 0,1 .75,1 1,.78 .75,.5 0,.5|.5,.5 1,0", S: "3 1,.85 .7,1 .3,1 0,.8 .2,.58 .8,.42 1,.2 .7,0 .3,0 0,.15", T: "2 0,1 1,1|.5,1 .5,0", U: "3 0,1 0,.25 .3,0 .7,0 1,.25 1,1",
  V: "4 0,1 .5,0 1,1", W: "4 0,1 0,0 .5,.55 1,0 1,1", X: "3 0,0 1,1|0,1 1,0", Y: "2 0,1 0,.7 .5,.45 1,.7 1,1|.5,.45 .5,0", Z: "3 0,1 1,1 0,0 1,0",
  0: "3 .3,0 0,.25 0,.75 .3,1 .7,1 1,.75 1,.25 .7,0 .3,0|.2,.2 .8,.8", 1: "2 0,.8 .5,1 .5,0|0,0 1,0", 2: "3 0,.8 .3,1 .8,1 1,.75 0,0 1,0", 3: "3 0,1 .8,1 1,.78 .7,.52 .3,.52|.7,.52 1,.28 .8,0 0,0",
  4: "3 .8,0 .8,1 0,.3 1,.3", 5: "3 1,1 0,1 0,.58 .7,.58 1,.35 .7,0 0,0", 6: "3 .9,1 .3,.9 0,.5 0,.2 .3,0 .7,0 1,.25 .7,.5 0,.45", 7: "3 0,1 1,1 .4,0", 8: "3 .3,.52 0,.78 .3,1 .7,1 1,.78 .7,.52 .3,.52 0,.25 .3,0 .7,0 1,.25 .7,.52",
  9: "3 1,.55 .3,.5 0,.75 .3,1 .7,1 1,.8 1,.4 .7,0 .2,0", ".": "0 0,0 0,.02", "?": "3 0,.8 .3,1 .8,1 1,.75 .5,.45 .5,.3|.5,.02 .5,0", "+": "2 .5,.2 .5,.7|0,.45 1,.45", "#": "3 .2,0 .2,1|.8,0 .8,1|0,.3 1,.3|0,.7 1,.7", " ": "1 ",
};
// Accents, as pixels over the letter
const MARKS = { "\u0301": "011", "\u0300": "110", "\u0302": "010", "\u0303": "111", "\u0308": "101" };
const LABEL_WIDE = 32;

// The part of the name that fits. Long names use narrow letters, then only the first word, and then end in a dot.
function labelText(name) {
  let text = [...name.normalize("NFD").toUpperCase()].map((c) => (/[\s_\-/:.]/.test(c) ? " " : STROKES[c] || MARKS[c] ? c : /\p{M}/u.test(c) ? "" : "?")).join("").replace(/ +/g, " ").trim();
  const letterWide = (c, thin) => Math.min(+STROKES[c][0], thin && !"MW".includes(c) ? 2 : 9);
  const width = (thin) => [...text].reduce((w, c) => w + (STROKES[c] ? letterWide(c, thin) + 2 : 0), -1);
  if (width(true) > LABEL_WIDE) text = text.split(" ")[0];
  while (width(true) > LABEL_WIDE) text = text.replace(/\.$/, "").slice(0, -1) + ".";
  const thin = width(false) > LABEL_WIDE;
  return { text, wide: width(thin), letterWide: (c) => letterWide(c, thin) };
}

// A strip of old parchment on the base of the bookcase, with the section in print letters that follow its slope.
function label(side, along, z, name) {
  const wide = 35, high = 13, a = along + (side ? 1 : 0), seed = hashText(name), front = side ? 1 : 0;
  wallBox(side, a, 13, z + 1, wide, 1, high, MAT.paper, (x, y, up, face) => {
    const u = Math.floor((side ? x : y) - a), v = Math.floor(up - z - 1), edge = Math.min(u, wide - 1 - u), rim = Math.min(v, high - 1 - v);
    if (edge < 1 && random(v, seed + (u < 9 ? 1 : 2)) < 0.5) return NaN; // torn ends
    if (rim < 1 && random(u >> 1, seed, v) < 0.2) return NaN;
    if (face !== front) return -0.2;
    return 0.6 - (edge < 2 ? 0.2 : 0) - (rim < 1 ? 0.24 : 0) - (random(u >> 2, v >> 1, seed) > 0.82 ? 0.12 : 0);
  }, false);
  // Paints a pixel only where the parchment shows.
  const paint = (i, material, level) => {
    const px = (i % pic.width) + pic.left + 0.5, py = Math.floor(i / pic.width) + pic.top + 0.5;
    if (pic.mat[i] !== MAT.paper || Math.abs(pic.depth[i] - (side ? 14 - py + px / 2 : 14 - py - px / 2)) > 0.1) return;
    pic.mat[i] = MAT[material]; pic.glow[i] = level;
  };
  const { text, wide: textWide, letterWide } = labelText(name);
  const ink = new Map(), tall = 8;
  let at = 1.5 + Math.round((wide - 2 - textWide) / 2), last = at;
  const line = (u0, v0, u1, v1, first) => {
    const steps = Math.ceil(Math.hypot(u1 - u0, v1 - v0) * 6) + 1;
    for (let k = 0; k <= steps; k++) {
      const u = u0 + ((u1 - u0) * k) / steps, v = 2.6 + v0 + ((v1 - v0) * k) / steps;
      const [x, y] = wallSpot(side, side ? a + u : a + wide - u, 14), sx = x - y - pic.left - 0.5, sy = (x + y) / 2 - (z + 1 + v) - pic.top - 0.5, i = Math.floor(sx), j = Math.floor(sy);
      for (const [ii, jj] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) {
        const touch = (1 - Math.abs(sx - ii)) * (1 - Math.abs(sy - jj)), key = jj * pic.width + ii;
        if (touch > (ink.get(key)?.touch ?? 0)) ink.set(key, { touch, first });
      }
    }
  };
  [...text].forEach((c, k) => {
    if (MARKS[c]) return [...MARKS[c]].forEach((on, u) => on === "1" && line(last + u, tall + 0.7, last + u, tall + 0.7, k === 1));
    const w = letterWide(c);
    for (const stroke of STROKES[c].slice(2).split("|")) {
      const p = stroke.split(" ").filter(Boolean).map((q) => q.split(",").map(Number));
      for (let n = 1; n < p.length; n++) line(at + p[n - 1][0] * w, p[n - 1][1] * (tall - 1), at + p[n][0] * w, p[n][1] * (tall - 1), k === 0);
    }
    last = at + (w - 2) / 2;
    at += w + 2;
  });
  for (const [i, { touch, first }] of ink) if (touch > 0.44) paint(i, first ? "red" : "darkwood", (touch > 0.6 ? 0.14 : 0.42) + (first ? 0.15 : 0));
}

// It has from 2 to 5 shelves. They fill from the middle one, up and down.
function bookcase(side, along, z, { section, books, shelves }) {
  const a = along + 1, wood = pick([MAT.darkwood, MAT.wood, MAT.wood, MAT.oak], section, 20), look = grain(section + 7), high = caseHigh(shelves);
  const front = side ? 1 : 0, seed = section * 31 + books[0].number;
  wallBox(side, a, 0, z, 34, 1, high, wood, -0.5);
  wallBox(side, a, 0, z, 34, 13, BASE, wood, look);
  for (const edge of [a, a + 32]) {
    wallBox(side, edge, 0, z, 2, 13, high - 3, wood, look);
    for (const h of [BASE + 2, high - 9]) wallBox(side, edge, 13, z + h, 2, 1, 3, MAT.gold, -0.2, false);
  }
  for (let s = 1; s <= shelves; s++) wallBox(side, a + 2, 0, z + BASE - 1 + s * 14, 30, 12, 1, wood, 0.05);
  // Cornice, with a color of its books in the middle.
  wallBox(side, a - 1, 0, z + high - 5, 36, 14, 2, wood, 0.12);
  wallBox(side, a - 1, 0, z + high - 3, 36, 15, 3, wood, look);
  wallBox(side, a + 13, 14, z + high - 4, 8, 2, 6, wood, 0.1);
  wallBox(side, a + 15, 16, z + high - 3, 4, 1, 4, leather(books[0].tag, 0), (x, y, up, face) => (face === front ? 0.35 : 0.1), false);

  const middle = (shelves - 1) / 2, order = Array.from({ length: shelves }, (_, s) => s).sort((s, t) => Math.abs(s - middle) - Math.abs(t - middle) || t - s);
  let next = 0;
  for (const s of order) {
    const up = z + BASE + s * 14, row = pick(ROWS, seed, s, 21);
    let at = a + 2, left = Math.min(PER_SHELF, books.length - next);
    if (left <= 0) {
      if (random(seed, s, 22) > 0.3) trinket(side, a + 6 + Math.floor(random(seed, s, 23) * 18), up, seed + s);
      continue;
    }
    for (const thick of row) {
      if (left <= 0) break;
      if (thick === 0) { trinket(side, at + 3, up, seed + s); at += 6; continue; }
      if (thick < 0) {
        let h = 0;
        for (let n = 0; n < -thick - 1 && left > 0; n++, left--, next++) {
          const { tag, number } = books[next], long = 9 - Math.floor(random(tag, number, 24) * 2), high = 2 + Math.floor(random(tag, number, 25) * 2);
          const [x, y] = wallSpot(side, at, 3);
          flatBook(x, y, up + h, side ? long : 8, side ? 8 : long, high, tag, number);
          h += high;
        }
        at += 10;
        continue;
      }
      const { tag, number } = books[next], high = 8 + Math.floor(random(tag, number, 26) * 5), deep = 7 + Math.floor(random(tag, number, 27) * 2);
      const last = left === 1 && at < a + 26;
      if (last) for (let k = 0; k < 5; k++) book(side, at + 2 - Math.floor(k / 2), 2, up + k * 2, thick, deep, 2, tag, number); // leans on the others
      else book(side, at, 2, up, thick, deep, high, tag, number);
      at += thick; left--; next++;
    }
  }
}

// A small picture in a gold frame: a night, a cat or a potion.
const PAINTINGS = [
  ["bbbbbbbbbbbbbb", "bbbbbbbbbwwbbb", "bwbbbbbbwwbbbb", "bbbbbwbbwwbbbb", "bbbbbbbbbwwbwb", "bbbtbbbbbbbbbb", "bbtttbbbbtbbbb", "btttttbbtttbbb", "ttttttttttttbb", "gggggggggggggg"],
  ["rrrrrrrrrrrrrr", "rrrkrrrrkrrrrr", "rrrkkrrkkrrrrr", "rrrkkkkkkrrrrr", "rrrkykkykrrrrr", "rrrkkkkkkrrrrr", "rrrrkkkkkkrrkr", "rrrrkkkkkkkrkr", "rrrrkkkkkkkkkr", "wwwwwwwwwwwwww"],
  ["cccccccccccccc", "ccccccoocccccc", "ccccccggcccccc", "ccccccggcccccc", "cccccgggcccccc", "ccccgggggggccc", "cccgggyggggccc", "cccggggygggccc", "ccccggggggcccc", "oooooooooooooo"],
];
const PAINTS = { b: ["blue", -0.35], w: ["cream", 0.2], t: ["teal", -0.2], g: ["green", 0], r: ["wine", 0.1], k: ["black", -0.1], y: ["yellow", 0.4], c: ["paper", -0.1], o: ["oak", 0] };

function painting(side, along, z, seed) {
  const rows = PAINTINGS[seed % PAINTINGS.length], front = side ? 1 : 0;
  wallBox(side, along, 0, z, 18, 2, 14, MAT.gold, (x, y, up, face) => {
    const u = Math.floor((side ? x : y) - along) - 2, v = 11 - Math.floor(up - z), paint = PAINTS[rows[v]?.[side ? u : 13 - u]];
    if (face !== front || !paint) return u < -1 || v > 10 ? -0.25 : 0.05;
    mat = MAT[paint[0]];
    return paint[1];
  }, false);
}

// Small things between the books.
function trinket(side, along, z, seed) {
  const [x, y] = wallSpot(side, along, 7), kind = Math.floor(random(seed, 30) * 6);
  if (kind === 0) skull(x, y, z);
  else if (kind === 1) bottle(x, y, z, "slime");
  else if (kind === 2) bottle(x, y, z, "purple");
  else if (kind === 3) bottle(x, y, z, "orange");
  else if (kind === 4) { tube(x, y, z, 2, 2.4, 1.6, MAT.gold, 0, false); ball(x, y, z + 5, 2.6, 2.6, 2.8, MAT.crystal, 0.3, false); }
  else for (let n = 0; n < 3; n++) wallBox(side, along - 3, 3, z + n * 2, 6 - n, 7, 2, MAT.paper, -0.1 * n, false);
}

function skull(x, y, z) {
  ball(x, y, z + 4.5, 2.8, 2.8, 2.8, MAT.cream, 0.05, false);
  box(x - 1.5, y - 1.5, z, 3, 3, 3, MAT.cream, -0.05, false);
  dots(x, y, z + 4, ["k.k"], { k: ["black", -0.6] }, 3);
}

function bottle(x, y, z, color, size = 1) {
  tube(x, y, z, 5 * size, 2.2 * size, 1.9 * size, MAT[color], (px, py, up, nx) => (nx > 0.75 ? 0.5 : up > z + 3.6 * size ? 0.35 : 0.1), false);
  tube(x, y, z + 5 * size, 2, 0.9, 0.9, MAT.glass, 0.1, false);
  tube(x, y, z + 5 * size + 2, 1, 1.2, 1.2, MAT.wood, 0.2, false);
}

// A small flat drawing in front of a thing. lift brings it closer to the reader.
function dots(x, y, z, rows, key, lift = 2, flip = false) {
  sprite(x + lift, y + lift, z + lift, rows, key, flip);
}

// ---------- Candles and fire ----------

function flame(x, y, z, size = 1) {
  pic.moving.push({ kind: "flame", x, y, z, size, seed: Math.floor(x * 7 + y * 13 + z) });
}

function candle(x, y, z, high = 6, reach = 46, power = 0.5) {
  tube(x, y, z, high, 1.5, 1.4, MAT.cream, (px, py, up) => (up > z + high - 2 ? 0.5 : 0.1), false);
  flame(x, y, z + high);
  light(x + 1, y + 1, z + high + 4, reach, power, null, 13);
}

function candlestick(x, y, z, reach = 60) {
  tube(x, y, z, 2, 4, 3, MAT.gold);
  tube(x, y, z + 2, 22, 1, 1, MAT.gold, 0, false);
  ball(x, y, z + 12, 1.8, 1.8, 1.8, MAT.gold, 0.1, false);
  tube(x, y, z + 24, 2, 1.5, 3, MAT.gold, 0, false);
  candle(x, y, z + 26, 6, reach, 0.62);
}

// Hangs under a balcony.
function lantern(x, y, z, drop = 7) {
  box(x - 0.5, y - 0.5, z - drop, 1, 1, drop, MAT.iron, 0, false);
  tube(x, y, z - drop - 2, 2, 2.6, 0.8, MAT.gold, 0, false);
  tube(x, y, z - drop - 7, 5, 2, 2, MAT.fire, () => { glow = 0.72; return 0; }, false);
  tube(x, y, z - drop - 8, 1, 2.6, 2.6, MAT.gold, 0, false);
  light(x + 0.5, y + 0.5, z - drop - 5, 62, 0.62, null, 15);
}

function fireplace(z) {
  const from = CORNER + 2, wide = 32, deep = 15;
  box(from, 0, z, 6, deep, 34, MAT.stone, bricks);
  box(from + wide - 6, 0, z, 6, deep, 34, MAT.stone, bricks);
  box(from, 0, z + 34, wide, deep, 12, MAT.stone, bricks);
  for (let n = 0; n < 5; n++) box(from + 5 + n, 0, z + 34 - (n < 3 ? 3 - n : 1), 1, deep - 1, 4, MAT.stone, -0.1); // round corners of the mouth
  for (let n = 0; n < 5; n++) box(from + wide - 6 - n, 0, z + 34 - (n < 3 ? 3 - n : 1), 1, deep - 1, 4, MAT.stone, -0.1);
  box(from + 6, 0, z, wide - 12, 2, 34, MAT.brick, (x, y, up, face) => bricks(x, y, up, face) - 0.25);
  box(from - 2, 0, z + 46, wide + 4, deep + 4, 3, MAT.darkwood, grain(1));
  box(from + 3, 0, z + 49, wide - 6, deep - 3, 28, MAT.stone, bricks);
  box(from - 2, deep, z, wide + 4, 7, 2, MAT.stone, bricks);
  for (const [x, y] of [[8, 6], [12, 10], [16, 6]]) rod([from + x, y, z + 3], [from + x + 5, y + 1, z + 4], 1.8, 1.6, MAT.darkwood, -0.1);
  pic.moving.push({ kind: "fire", x: from + wide / 2, y: 9, z: z + 3, wide: 17, high: 20 });
  light(from + wide / 2, 25, z + 13, 150, 0.95, null, 34);
  light(from + wide / 2, 12, z + 8, 40, 0.42);
  // On the shelf.
  candle(from + 2, 15, z + 49, 5, 40, 0.4);
  skull(from + wide - 4, 14, z + 49);
  bottle(from + 9, 15, z + 49, "slime");
  bottle(from + wide - 10, 15, z + 49, "purple");
}

// ---------- Walls ----------

const WINDOW = { wide: 20, from: 20, straight: 26, round: 14 };
const windowOpen = (u, v) => {
  if (Math.abs(u) > WINDOW.wide / 2 || v < 0) return false;
  if (v > WINDOW.straight && (Math.abs(u) / (WINDOW.wide / 2)) ** 1.7 + (v - WINDOW.straight) / WINDOW.round > 1) return false;
  return Math.abs(u) > 0.9 && Math.abs(v % 10) > 0.9;
};

function gothicWindow(side, along, z, day) {
  const middle = along + BAY / 2, base = z + WINDOW.from;
  const glass = (x, y, up) => {
    const u = (side ? x : y) - middle, v = up - base;
    const reach = Math.abs(u) / (WINDOW.wide / 2 + 2.5);
    if (v < -2 || reach > 1 || (v > WINDOW.straight && reach ** 1.7 + (v - WINDOW.straight) / (WINDOW.round + 3) > 1)) return NaN;
    if (!windowOpen(u, v)) { mat = MAT.stone; return windowOpen(u * 0.86, v) || v < 0 ? -0.1 : 0.25; }
    const pane = Math.floor((u + 40) / 10) * 7 + Math.floor(v / 10);
    mat = day ? MAT.pane : MAT.darkpane;
    const slant = (u + v + 80) % 23;
    glow = (day ? 0.78 : 0.5) + (random(pane, side) - 0.5) * 0.2 + (slant < 2 ? 0.16 : 0) + v * 0.003;
    if (v > WINDOW.straight + 1) { mat = [MAT.red, MAT.purple, MAT.yellow][Math.floor(Math.abs(u) / 3.4) % 3]; glow -= 0.05; }
    return 0;
  };
  wallBox(side, middle - 14, 0, base - 3, 28, 1.2, 48, MAT.stone, glass, false);
  wallBox(side, middle - 14, 0, base - 5, 28, 5, 3, MAT.stone, 0.15);
  return { side, at: middle, z: base, open: windowOpen };
}

function wall(side, along, length, z, h) {
  if (side) box(along, -7, z, length, 7, h, MAT.stone, bricks);
  else box(-7, along, z, 7, length, h, MAT.stone, bricks);
}

function balcony(side, along, length, z, open) {
  const deep = 31;
  wallBox(side, along, 0, z - 4, length, deep, 4, MAT.floor, (x, y, up, face) => (side ? planks(y, x, up, face) : planks(x, y, up, face)));
  wallBox(side, along, deep, z - 5, length, 1, 6, MAT.darkwood, 0.1);
  // Brackets
  for (let n = 0; n < 9; n++) wallBox(side, along - 1, 0, z - 6 - n * 2, 2, 24 - n * 2.6, 2, MAT.darkwood, 0);
  // Railing
  const start = along ? 0 : deep - 2; // the two rails meet in the corner
  for (let n = start; n < length; n += 6) {
    const post = n === start;
    wallBox(side, along + n, deep - 2, z, post ? 2 : 1, post ? 2 : 1, post ? 15 : 12, MAT.darkwood, post ? 0.15 : 0.05, false);
  }
  wallBox(side, along + start, deep - 2, z + 12, length - start, 2, 2, MAT.wood, 0.1, false);
  if (open) endRail(side, along + length, z);
}

function endRail(side, along, z) {
  wallBox(side, along - 2, 29, z, 2, 2, 15, MAT.darkwood, 0.15, false);
  wallBox(side, along - 2, 18, z + 4, 1, 12, 1, MAT.wood, 0.1, false); // low, so the label shows
}

function ladder(side, along, away, z, h, wide = 8) {
  const lean = (up) => away - Math.floor(up / 21);
  for (let up = 0; up < h; up += 7) {
    const high = Math.min(7, h - up);
    for (const u of [0, wide + 2]) wallBox(side, along + u, lean(up), z + up, 2, 2, high, MAT.oak, -0.05, false);
    wallBox(side, along + 2, lean(up), z + up + 4, wide, 1, 2, MAT.oak, 0.1, false);
  }
}

// Herbs and a small shelf, where a bookcase may come later.
function emptyBay(side, along, z, seed) {
  wallBox(side, along + 5, 0, z + 50, 26, 8, 2, MAT.wood, 0.1);
  for (const u of [8, 26]) wallBox(side, along + u, 0, z + 45, 2, 5, 5, MAT.darkwood, 0);
  const colors = ["slime", "orange", "purple", "blue", "red"];
  for (let n = 0; n < 4; n++) {
    const [x, y] = wallSpot(side, along + 9 + n * 6, 4);
    if (n === 2) skull(x, y, z + 52); else bottle(x, y, z + 52, colors[(seed + n) % 5]);
  }
  wallBox(side, along + 4, 1, z + 40, 28, 1, 1, MAT.darkwood, 0.1, false);
  for (let n = 0; n < 4; n++) {
    const [x, y] = wallSpot(side, along + 7 + n * 7, 3);
    for (let k = 0; k < 9; k++) ball(x + (random(n, k, 1) - 0.5) * 3, y + (random(n, k, 2) - 0.5) * 3, z + 38 - k * 1.3, 1.5, 1.5, 1.6, MAT[["green", "purple", "green", "yellow"][n]], (random(n, k) - 0.5) * 0.4, false);
  }
}

// ---------- Furniture ----------

function table(x, y, z, w, d, h, wood = MAT.wood) {
  for (const [u, v] of [[-w / 2 + 1, -d / 2 + 1], [w / 2 - 3, -d / 2 + 1], [-w / 2 + 1, d / 2 - 3], [w / 2 - 3, d / 2 - 3]]) box(x + u, y + v, z, 2, 2, h - 2, wood, -0.05);
  box(x - w / 2 + 1, y - d / 2 + 1, z + h - 5, w - 2, d - 2, 3, wood, -0.1);
  box(x - w / 2, y - d / 2, z + h - 2, w, d, 2, wood, (px, py, up, face) => (face === 2 ? (Math.floor(py - y + 40) % 6 === 0 ? -0.25 : 0.05 + (random(Math.floor(py), Math.floor(px / 6)) - 0.5) * 0.16) : 0));
}

function openBook(x, y, z) {
  box(x - 6, y - 5, z, 12, 10, 1, MAT.red, 0);
  box(x - 5, y - 4, z + 1, 10, 8, 1, MAT.paper, (px, py, up, face) => {
    if (face !== 2) return -0.1;
    if (Math.abs(px - x) < 1) return -0.3;
    return Math.floor(py - y + 20) % 2 && Math.abs(Math.abs(px - x) - 2.8) < 1.8 && random(Math.floor(px), Math.floor(py)) > 0.2 ? -0.22 : 0.12;
  });
}

function roundRug(x, y, r, main = "wine", second = "gold") {
  tube(x, y, 0, 1, r, r, MAT[main], (px, py, up, nx, ny, nz) => {
    const u = px - x, v = py - y, far = Math.hypot(u, v) / r;
    if (nz < 0.9) return -0.2;
    const gold = (k) => { mat = MAT[second]; return k; };
    if (far > 0.93) return gold(-0.15);
    if (far > 0.8) { mat = MAT.blue; return Math.floor(Math.atan2(v, u) * r * 0.32) % 2 ? -0.1 : -0.3; }
    if (far > 0.74) return gold(-0.15);
    // A star with five points
    for (let n = 0; n < 5; n++) {
      const a = (n * Math.PI * 4) / 5 + 0.6, b = a + (Math.PI * 4) / 5;
      const ax = Math.cos(a) * 0.72, ay = Math.sin(a) * 0.72, bx = Math.cos(b) * 0.72, by = Math.sin(b) * 0.72;
      const k = clamp(((u / r - ax) * (bx - ax) + (v / r - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
      if (Math.hypot(u / r - ax - (bx - ax) * k, v / r - ay - (by - ay) * k) * r < 0.8) return gold(0.05);
    }
    return (random(Math.floor(px), Math.floor(py)) - 0.5) * 0.14;
  }, false);
}

function longRug(x, y, w, d, main = "red") {
  box(x - w / 2, y - d / 2, 0, w, d, 1, MAT[main], (px, py, up, face) => {
    const u = Math.min(px - x + w / 2, x + w / 2 - px), v = Math.min(py - y + d / 2, y + d / 2 - py), edge = Math.min(u, v);
    if (v < 1.5 && d > w || u < 1.5 && w >= d) { mat = MAT.cream; return Math.floor(d > w ? px : py) % 2 ? NaN : -0.1; }
    if (edge > 3 && edge < 4.5) { mat = MAT.gold; return -0.15; }
    if (edge > 5.5 && edge < 8) { mat = MAT.blue; return Math.floor((px + py) / 2) % 2 ? -0.05 : -0.3; }
    if (edge > 8.5 && edge < 9.5) { mat = MAT.gold; return -0.15; }
    const k = Math.abs(((px - x + 200) % 14) - 7) + Math.abs(((py - y + 200) % 14) - 7);
    if (edge > 10 && k < 3) { mat = MAT.gold; return -0.05; }
    if (edge > 10 && k > 6 && k < 7.5) return -0.28;
    return (random(Math.floor(px), Math.floor(py)) - 0.5) * 0.12;
  }, false);
}

function cauldron(x, y, z) {
  for (const [u, v] of [[-7, 5], [6, -7], [6, 6]]) tube(x + u, y + v, z, 6, 1.2, 1.6, MAT.iron, 0.1, false);
  for (let n = 0; n < 5; n++) rod([x + Math.cos(n * 1.3) * 8, y + Math.sin(n * 1.3) * 8, z + 1], [x, y, z + 2.5], 1.4, 1.2, MAT.wood, -0.05);
  pic.moving.push({ kind: "fire", x, y: y + 1, z: z + 1, wide: 11, high: 8 });
  ball(x, y, z + 13, 11.5, 11.5, 9.5, MAT.iron, (px, py, up, nx, ny) => (up > z + 19 ? NaN : nx > 0.45 && nx < 0.6 && ny > 0.2 ? 0.5 : 0.05));
  tube(x, y, z + 18, 3, 10, 11, MAT.iron, (px, py, up, nx, ny, nz) => {
    if (nz < 0.9) return 0.3;
    const far = Math.hypot(px - x, py - y);
    if (far > 9.2) return 0.35;
    mat = MAT.slime; glow = 0.62 + Math.sin(far * 1.4 + Math.atan2(py - y, px - x) * 2) * 0.12;
    return 0;
  });
  light(x, y, z + 28, 72, 0.85, [0.25, 0.95, 0.3], 26);
  light(x + 9, y + 9, z + 3, 44, 0.6, null, 0);
  pic.moving.push({ kind: "bubbles", x, y, z: z + 21, color: "slime", r: 8, high: 26 });
}

function crystalBall(x, y, z) {
  tube(x, y, z, 2, 9, 9, MAT.purple, -0.1);
  tube(x, y, z + 2, 14, 3, 2.4, MAT.darkwood, grain(3));
  tube(x, y, z + 16, 2, 8, 8, MAT.darkwood, 0.1);
  tube(x, y, z + 18, 3, 6, 4, MAT.gold, 0);
  ball(x, y, z + 27, 7.5, 7.5, 7.5, MAT.crystal, (px, py, up, nx, ny, nz) => {
    glow = 0.42 + nz * 0.26 + Math.sin(px * 0.9 + Math.cos(up * 0.8) * 2 - py * 0.7) * 0.13;
    if (nz > 0.75 && nx > ny + 0.1) glow = 1;
    return 0;
  });
  light(x, y, z + 34, 70, 0.75, [0.5, 0.35, 1], 26);
  pic.moving.push({ kind: "sparks", x, y, z: z + 28, r: 13, high: 20, color: "crystal", count: 5 });
}

function globe(x, y, z) {
  tube(x, y, z, 2, 6, 5, MAT.wood, 0.1);
  tube(x, y, z + 2, 7, 1.5, 1.5, MAT.wood, 0.1, false);
  ball(x, y, z + 18, 9, 9, 9, MAT.blue, (px, py, up, nx, ny, nz) => {
    const a = Math.atan2(ny, nx) * 2.2, land = Math.sin(a * 1.7 + nz * 3) + Math.sin(a * 0.9 - nz * 5 + 1) + Math.sin(nz * 7 + a);
    if (land > 0.55) { mat = MAT.green; return land > 1.1 ? 0.25 : 0; }
    return land > 0.3 ? 0.3 : 0.05;
  });
  for (let n = 0; n < 40; n++) {
    const a = (n / 40) * Math.PI * 2;
    ball(x + Math.cos(a) * 7.6, y - Math.cos(a) * 7.6, z + 18 + Math.sin(a) * 11, 0.9, 0.9, 0.9, MAT.gold, 0.1, false);
  }
}

function armchair(x, y, z, color = "wine") {
  const c = MAT[color], soft = (px, py, up, face) => (face === 2 ? 0.1 : (Math.floor(px + py) % 6 === 0 && Math.floor(up) % 6 === 0 ? -0.3 : 0));
  box(x - 9, y - 9, z, 2, 2, 3, MAT.darkwood); box(x + 7, y - 9, z, 2, 2, 3, MAT.darkwood); box(x - 9, y + 7, z, 2, 2, 3, MAT.darkwood); box(x + 7, y + 7, z, 2, 2, 3, MAT.darkwood);
  box(x - 10, y - 10, z + 3, 20, 20, 6, c, soft);
  box(x - 10, y - 10, z + 9, 5, 20, 18, c, soft); // back
  box(x - 9, y - 8, z + 27, 4, 16, 2, c, 0.1);
  box(x - 6, y - 10, z + 9, 16, 4, 7, c, soft);
  box(x - 6, y + 6, z + 9, 16, 4, 7, c, soft);
  box(x - 5, y - 6, z + 9, 14, 12, 3, c, 0.2);
  box(x + 9, y - 10, z + 14, 1, 4, 2, MAT.gold, 0, false); box(x + 9, y + 6, z + 14, 1, 4, 2, MAT.gold, 0, false);
}

function alchemyTable(x, y, z) {
  table(x, y, z, 22, 40, 18, MAT.oak);
  const up = z + 18;
  // A round flask over a flame, with a glass pipe to a bottle
  tube(x - 3, y - 10, up, 4, 3, 3, MAT.iron, 0, false);
  ball(x - 3, y - 10, up + 9, 5, 5, 5, MAT.slime, (px, py, h, nx, ny, nz) => { if (h > up + 10) { mat = MAT.glass; return nz > 0.7 ? 0.7 : 0.25; } glow = 0.6; return 0; }, false);
  tube(x - 3, y - 10, up + 13, 6, 1.4, 1.4, MAT.glass, 0.3, false);
  rod([x - 3, y - 10, up + 19], [x - 3, y - 2, up + 21], 1, 1, MAT.glass, 0.3);
  rod([x - 3, y - 2, up + 21], [x - 3, y + 3, up + 8], 1, 1, MAT.glass, 0.3);
  tube(x - 3, y + 3, up, 9, 3.4, 2, MAT.purple, (px, py, h) => { glow = h < up + 6 ? 0.55 : 0; return 0.3; }, false);
  light(x + 2, y - 6, up + 12, 40, 0.5, [0.3, 0.9, 0.3], 12);
  bottle(x + 6, y - 14, up, "orange", 1.3);
  bottle(x + 6, y - 7, up, "blue");
  bottle(x + 7, y + 9, up, "red", 1.2);
  openBook(x + 4, y + 2, up);
  candle(x - 6, y + 14, up, 7, 56, 0.6);
  skull(x + 3, y + 15, up);
}

function telescope(x, y, z) {
  const top = [x, y, z + 26];
  for (const [u, v] of [[-7, 7], [8, -4], [7, 8]]) rod([x + u, y + v, z + 1], top, 1.1, 1.1, MAT.wood, 0.05);
  rod([x + 5, y + 9, z + 20], [x - 1, y - 2, z + 31], 2.2, 2.6, MAT.gold, 0, true);
  rod([x - 1, y - 2, z + 31], [x - 8, y - 15, z + 43], 3.2, 3.6, MAT.gold, 0.05, true);
  ball(x - 1, y - 2, z + 31, 3.9, 3.9, 3.9, MAT.darkwood, 0.2, false);
  ball(x - 8, y - 15, z + 43, 4.3, 4.3, 4.3, MAT.gold, 0.2, false);
}

function orrery(x, y, z) {
  tube(x, y, z, 3, 10, 9, MAT.darkwood, 0.1);
  tube(x, y, z + 3, 24, 1.5, 1.2, MAT.gold, 0, false);
  const middle = z + 32;
  ball(x, y, middle, 5, 5, 5, MAT.fire, (px, py, up, nx, ny, nz) => { glow = 0.62 + nz * 0.2; return 0; }, false);
  light(x, y, middle + 2, 78, 0.8, null, 24);
  [[11, 1.8, "red", 1], [16, 2.4, "teal", 2.6], [22, 3.4, "orange", 4.4], [28, 2.8, "blue", 5.8]].forEach(([r, size, color, a], n) => {
    for (let k = 0; k < r * 5; k++) {
      const b = (k / (r * 5)) * Math.PI * 2;
      ball(x + Math.cos(b) * r, y + Math.sin(b) * r, middle + Math.sin(b + n) * r * 0.16, 0.7, 0.7, 0.7, MAT.gold, 0, false);
    }
    const p = [x + Math.cos(a) * r, y + Math.sin(a) * r, middle + Math.sin(a + n) * r * 0.16];
    ball(...p, size, size, size, MAT[color], 0.15, false);
    if (n === 2) tube(p[0], p[1], p[2], 0.8, size + 2.5, size + 2.5, MAT.yellow, (px, py) => (Math.hypot(px - p[0], py - p[1]) < size + 0.8 ? NaN : 0), false);
  });
}

function portal(side, along, z) {
  const middle = along + BAY / 2, up = z + 30;
  for (let n = 0; n <= 26; n++) {
    const a = Math.PI * (n / 26) * 1.24 - Math.PI * 0.12;
    const u = Math.cos(a) * 17, v = Math.sin(a) * 25;
    wallBox(side, Math.round(middle + u - 3), 0, Math.round(up + v - 3), 6, 9 + (n % 2), 6, MAT.stone, () => (random(n, 4) - 0.5) * 0.3 + 0.05);
  }
  for (const u of [-20, 14]) wallBox(side, middle + u, 0, z, 6, 11, 26, MAT.stone, bricks);
  wallBox(side, middle - 22, 0, z, 44, 16, 3, MAT.stone, bricks);
  wallBox(side, middle - 15, 0, z + 3, 30, 3, 54, MAT.purple, (x, y, h) => {
    const u = (side ? x : y) - middle, v = h - up;
    if (v > 0 && (u / 16) ** 2 + (v / 25) ** 2 > 1) return NaN;
    glow = 0.5;
    return 0;
  }, false);
  const [x, y] = wallSpot(side, middle, 4);
  pic.moving.push({ kind: "portal", side, middle, z, up });
  const [lx, ly] = wallSpot(side, middle, 14);
  light(lx, ly, up, 110, 1.1, [0.75, 0.25, 1], 40);
  pic.moving.push({ kind: "sparks", x: x + 8, y: y + 8, z: z + 24, r: 18, high: 40, color: "purple", count: 9 });
}

function plant(x, y, z, seed = 1, size = 1) {
  tube(x, y, z, 7 * size, 3.4 * size, 4.8 * size, MAT.ginger, (px, py, up) => (up > z + 5 * size ? 0.15 : -0.1));
  for (let n = 0; n < 16; n++) {
    const a = n * 2.4 + seed, r = (3 + random(n, seed) * 7) * size, h = (9 + random(n, seed, 2) * 11) * size;
    rod([x, y, z + 6 * size], [x + Math.cos(a) * r, y + Math.sin(a) * r, z + h], 0.8, 1.7 * size, MAT[seed % 2 ? "green" : "teal"], (random(n, seed, 3) - 0.4) * 0.5);
  }
  if (seed % 3 === 0) for (let n = 0; n < 5; n++) { const a = n * 2.4 + seed, r = (3 + random(n, seed) * 7) * size; ball(x + Math.cos(a) * r, y + Math.sin(a) * r, z + (11 + random(n, seed, 2) * 11) * size, 1.6, 1.6, 1.6, MAT.pink, 0.4, false); }
}

function chest(x, y, z) {
  box(x - 7, y - 10, z, 14, 20, 8, MAT.wood, (px, py, up, face) => { if (face !== 2 && (Math.abs(py - y) > 8 || Math.abs(py - y) < 1.5)) { mat = MAT.gold; return -0.1; } return grain(7)(px, py, up, face); });
  box(x - 7, y - 10, z + 8, 3, 20, 12, MAT.wood, (px, py) => { if (Math.abs(py - y) > 8) { mat = MAT.gold; return -0.1; } return 0; });
  for (let n = 0; n < 40; n++) ball(x - 2 + random(n, 1) * 8, y - 8 + random(n, 2) * 16, z + 8 + random(n, 3) * 3.5 * (1 - Math.abs(random(n, 2) - 0.5)), 1.3, 1.3, 0.9, MAT.gold, 0.15 + random(n, 4) * 0.3, false);
}

function barrel(x, y, z) {
  tube(x, y, z, 7, 5.5, 7, MAT.wood, (px, py, up) => { if (up < z + 3 && up > z + 1) { mat = MAT.iron; return 0.1; } return Math.floor(Math.atan2(py - y, px - x) * 5) % 2 ? 0.05 : -0.1; });
  tube(x, y, z + 7, 7, 7, 5.5, MAT.wood, (px, py, up, nx, ny, nz) => { if (nz > 0.9) return Math.floor(px) % 3 ? 0.05 : -0.2; if (up > z + 11 && up < z + 13) { mat = MAT.iron; return 0.1; } return Math.floor(Math.atan2(py - y, px - x) * 5) % 2 ? 0.05 : -0.1; });
}

function scrolls(x, y, z, seed) {
  tube(x, y, z, 9, 4.5, 5, MAT.brown, (px, py, up) => (Math.floor(up) % 3 ? 0 : -0.2));
  for (let n = 0; n < 5; n++) tube(x + (random(n, seed) - 0.5) * 6, y + (random(n, seed, 1) - 0.5) * 6, z + 4, 11 + random(n, seed, 2) * 6, 1.4, 1.4, MAT.paper, random(n, seed) * 0.2, false);
}

// A lectern with an open book.
function lectern(x, y, z) {
  tube(x, y, z, 2, 6, 5, MAT.darkwood, 0.1);
  tube(x, y, z + 2, 18, 1.8, 1.8, MAT.darkwood, 0.1, false);
  box(x - 6, y - 7, z + 20, 12, 14, 2, MAT.wood, 0.1);
  openBook(x, y, z + 22);
}

// ---------- Animals ----------

const CAT_COATS = [
  { b: ["black", 0.35], d: ["black", 0.05], l: ["black", 0.7], w: ["black", 0.7], e: ["yellow", 0, 0.8], n: ["pink", 0] },
  { b: ["ginger", 0.25], d: ["ginger", -0.25], l: ["ginger", 0.6], w: ["white", 0.4], e: ["green", 0, 0.75], n: ["pink", 0.2] },
  { b: ["white", 0.3], d: ["cream", 0], l: ["white", 0.6], w: ["white", 0.6], e: ["blue", 0, 0.7], n: ["pink", 0.2] },
  { b: ["gray", 0.2], d: ["gray", -0.25], l: ["gray", 0.5], w: ["white", 0.3], e: ["orange", 0, 0.7], n: ["pink", 0.1] },
  { b: ["cream", 0.3], d: ["brown", -0.35], l: ["cream", 0.6], w: ["brown", -0.2], e: ["blue", 0, 0.75], n: ["brown", -0.5] },
  { b: ["white", 0.3], d: ["ginger", 0.1], l: ["white", 0.6], w: ["white", 0.6], e: ["green", 0, 0.75], n: ["pink", 0.2] },
  { b: ["brown", 0.2], d: ["brown", -0.3], l: ["brown", 0.5], w: ["cream", 0.2], e: ["yellow", 0, 0.8], n: ["pink", 0.1] },
];

const CAT_SIT = [
  "..k.....k........",
  ".kbk...kdk.......",
  ".kbdkkkddk.......",
  ".kbbdbdbdk.......",
  "kbbbbdbbbbk......",
  "kbekbbbekbk......",
  "kbekbbbekbk...kk.",
  "kbbwwnwwbbk..kddk",
  ".kbbwwwbbk...kbbk",
  "..kkbbbkkk....kbk",
  "..kbllllbbk...kdk",
  ".kbbllllbbdk..kbk",
  ".kbbllllbbbk..kdk",
  ".kbbblllbbddkkbbk",
  ".kbbbllbbbbbkbdk.",
  ".kbwkblkbbbdkbbk.",
  ".kwwkwwkbbbbkkk..",
  "..kkkkkkkkkkk....",
];
const CAT_SLEEP = [
  "......kkkkkkk......",
  "...kkkbdbbdbbkkk...",
  "..kbbdbbdbbdbbbbk..",
  ".kbbbdbbdbbdbbdbbk.",
  ".kbkbbbkbbbbbbdbbbk",
  "kbdbkkkbdkbbbbbbdbk",
  "kbbbbbbbbbkbbbbbbbk",
  "kbkkbbkkbbkbbbdbbdk",
  "kbbwnwwbbkddbbbbbbk",
  ".kbwwwbbkbbdbbddbk.",
  "..kkkkkkddbbbbkkk..",
  ".......kkkkkkk.....",
];
const CAT_LOAF = [
  "..k.....k..........",
  ".kbk...kdk.........",
  ".kbdkkkddk.kkkkk...",
  ".kbbdbdbdkkbdbbbkk.",
  "kbbbbdbbbbkbdbbdbbk",
  "kbekbbbekbkbbbbdbbk",
  "kbekbbbekbkbbbbbbbk",
  "kbbwwnwwbbkbbdbbdbk",
  ".kbbwwwbbkbbbdbbdbk",
  ".kkbllllkbbbbbbbbbk",
  ".kbwwkwwkbbbbbbbbk.",
  "..kkkkkkkkkkkkkkk..",
];

function cat(x, y, z, pose, coat, flip = false) {
  const rows = { sit: CAT_SIT, sleep: CAT_SLEEP, loaf: CAT_LOAF }[pose];
  const key = { ...CAT_COATS[coat % CAT_COATS.length], k: ["black", -0.35] };
  tube(x, y, z, 0.6, 6, 6, MAT.black, -0.5, false); // its shadow
  sprite(x + 3, y + 3, z, rows, key, flip);
  pic.cats.push({ x, y, z });
  if (pose !== "sleep") pic.moving.push({ kind: "blink", x: x + 3, y: y + 3, z, rows, coat: key, flip, seed: Math.floor(x * 3 + y + z) });
  else pic.moving.push({ kind: "zzz", x: x + 3, y: y + 3, z: z + 13, seed: Math.floor(x + y) });
}

const OWL = [
  ".kk.....kk.",
  ".kbkkkkkbk.",
  "kbbbbbbbbbk",
  "kbwwwbwwwbk",
  "kbwewnwewbk",
  "kbwwwnwwwbk",
  "kbbbbbbbbbk",
  "kdblblblbdk",
  "kddblblbddk",
  "kddlblblddk",
  ".kddblbddk.",
  "..kkgkgkk..",
];
function owl(x, y, z) {
  sprite(x, y, z, OWL, { k: ["brown", -0.6], b: ["brown", 0.2], d: ["brown", -0.15], l: ["cream", 0.1], w: ["cream", 0.3], e: ["yellow", 0, 0.75], n: ["orange", 0.2], g: ["gold", 0] });
}

// Sleeps on its treasure. Only for people with a lot of notes.
function dragon(x, y, z, s = 1.4) {
  const scales = (px, py, up, nx, ny, nz) => {
    const row = Math.floor(up * 0.55 + (px + py) * 0.12), k = Math.floor((px - py) * 0.4 + (row & 1) * 0.5) + row;
    if (nx + ny > 1.05 && nz < 0.35) { mat = MAT.yellow; return Math.floor(up / 2) % 2 ? -0.1 : 0.05; }
    return (k % 2 ? 0.1 : -0.06) + (nz > 0.86 ? 0.14 : 0);
  };
  const heap = 33 * s;
  tube(x, y, z, 8 * s, heap, 10 * s, MAT.gold, (px, py) => (random(Math.floor(px / 2), Math.floor(py / 2)) - 0.45) * 0.5);
  for (let n = 0; n < 620; n++) {
    const a = random(n, 1) * 6.3, r = Math.sqrt(random(n, 2)) * heap * 1.12;
    ball(x + Math.cos(a) * r, y + Math.sin(a) * r, z + Math.max(0.6, (1 - r / heap) * 11 * s), 1.6, 1.6, 0.9, MAT.gold, random(n, 4) * 0.5 - 0.1, false);
  }
  for (let n = 0; n < 9; n++) { const a = n * 0.7 + 0.3; ball(x + Math.cos(a) * heap * 0.9, y + Math.sin(a) * heap * 0.9, z + 3, 2.2, 2.2, 2.2, MAT[["red", "crystal", "slime"][n % 3]], 0.4, false); }
  // Body in a circle, from the tail to the neck
  for (let n = 0; n <= 120; n++) {
    const k = n / 120, a = 2.75 + k * 5.15, r = (20 - k * 2) * s, size = (1.3 + Math.sin(Math.min(1, k * 1.15) * Math.PI * 0.62) * 8 - Math.max(0, k - 0.72) * 14) * s;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r, pz = z + 4 * s + size * 0.75;
    ball(px, py, pz, size, size, size * 0.95, MAT.teal, scales);
    if (n % 6 === 0 && k < 0.95) tube(px, py, pz + size * 0.85, 2.5 * s + size * 0.3, 1.5 * s, 0.2, MAT.orange, 0.2, false);
  }
  // Folded wing, five fingers with skin between them
  const from = [x + 2 * s, y - 15 * s, z + 21 * s], tip = (k) => [x + (22 - k * 20) * s, y + (-22 + k * 34) * s, z + (9 + Math.sin(k * 2.6) * 12) * s];
  for (let n = 0; n <= 80; n++) rod(from, tip(n / 80), 0.9, 0.9, MAT.orange, -0.12 + ((n % 20) / 20) * 0.2);
  for (let n = 0; n <= 4; n++) rod(from, tip(n / 4), 1.5 * s, 0.8 * s, MAT.teal, 0.3);
  // Head
  const hx = x + 14 * s, hy = y + 19 * s, hz = z + 12 * s;
  ball(hx, hy, hz, 6.6 * s, 6.6 * s, 5.6 * s, MAT.teal, scales);
  ball(hx + 6 * s, hy + 5 * s, hz - 2 * s, 5 * s, 5 * s, 3.6 * s, MAT.teal, (px, py, up, nx, ny, nz) => (nz > 0.8 ? 0.2 : 0));
  for (const [u, v] of [[-4, 3], [3, -4]]) rod([hx + u * s, hy + v * s, hz + 4 * s], [hx + (u * 1.6 - 6) * s, hy + (v * 1.6 - 6) * s, hz + 12 * s], 1.8 * s, 0.6, MAT.cream, 0.15);
  dots(hx, hy, hz + 2 * s, ["k.........k", ".kk.....kk."], { k: ["black", -0.6] }, 9 * s);
  dots(hx + 6 * s, hy + 5 * s, hz, ["k...k"], { k: ["black", -0.6] }, 6 * s);
  light(x + 30 * s, y + 30 * s, z + 40, 110, 0.62);
  pic.moving.push({ kind: "zzz", x: hx + 8 * s, y: hy + 6 * s, z: hz + 9 * s, seed: 3, big: true });
}

// ---------- Small groups that fill the floor ----------

function readingTable(x, y, seed) {
  table(x, y, 0, 22, 34, 14, MAT.wood);
  openBook(x + 2, y - 8, 14);
  openBook(x + 2, y + 9, 14);
  // A lamp with a green shade
  tube(x - 5, y, 14, 1, 3, 3, MAT.gold, 0, false);
  tube(x - 5, y, 15, 6, 0.8, 0.8, MAT.gold, 0, false);
  tube(x - 5, y, 21, 4, 4.6, 2.4, MAT.slime, () => { glow = 0.5; return 0; }, false);
  light(x + 1, y + 1, 24, 66, 0.7, null, 12);
  for (const v of [-8, 9]) { tube(x + 17, y + v, 0, 8, 1.2, 1.2, MAT.darkwood, 0, false); tube(x + 17, y + v, 8, 3, 4.6, 4.2, MAT[seed % 2 ? "red" : "blue"], 0.1); }
}

function crates(x, y, seed) {
  const side = (px, py, up, face) => { const u = (face === 0 ? py - y : px - x) + 40, k = Math.floor(up) % 9; return k === 0 || Math.floor(u) % 5 === 0 ? -0.25 : 0.05; };
  box(x - 8, y - 9, 0, 13, 13, 9, MAT.oak, side);
  box(x - 7, y + 5, 0, 10, 10, 9, MAT.oak, side);
  box(x - 6, y - 7, 9, 10, 10, 9, MAT.wood, side);
  bottle(x - 1, y + 10, 9, seed % 2 ? "purple" : "slime", 1.3);
  scrolls(x + 11, y, 0, seed);
}

function statue(x, y) {
  box(x - 7, y - 7, 0, 14, 14, 4, MAT.stone, 0.1);
  box(x - 5, y - 5, 4, 10, 10, 10, MAT.stone, 0);
  box(x - 6, y - 6, 14, 12, 12, 2, MAT.stone, 0.15);
  sprite(x + 2, y + 2, 16, CAT_SIT, { b: ["gold", 0.45], d: ["gold", 0.1], l: ["gold", 1], w: ["gold", 1], e: ["slime", 0, 0.8], n: ["gold", -0.3], k: ["gold", -0.55] });
}

function candles(x, y, seed) {
  for (let n = 0; n < 5; n++) candle(x + (random(n, seed) - 0.5) * 16, y + (random(n, seed, 1) - 0.5) * 16, 0, 3 + Math.floor(random(n, seed, 2) * 8), n ? 26 : 74, n ? 0.25 : 0.7);
}

function floatingCandle(x, y, z) {
  const behind = z - Math.min(x, y) + 14; // where it is seen against the wall
  if (((behind % LEVEL) + LEVEL) % LEVEL < BASE + 4 || ((behind % LEVEL) + LEVEL) % LEVEL > LEVEL - 18) z += 38; // don't cover a label
  tube(x, y, z, 7, 1.4, 1.4, MAT.cream, 0.3, false);
  flame(x, y, z + 7);
  light(x, y, z + 9, 58, 0.45, null, 12);
}

// Crystals under the rock
function crystals(x, y, z, seed) {
  const color = seed % 3 ? "crystal" : "glass";
  for (let n = 0; n < 5; n++) {
    const u = (random(n, seed, 3) - 0.5) * 12, h = 7 + random(n, seed, 4) * 11;
    tube(x + u, y - u, z - h, h, 0.3, 2 + random(n, seed) * 1.4, MAT[color], (px, py, up, nx) => { glow = 0.4 + (nx > 0.4 ? 0.28 : 0) + (up - z + h) / h * 0.12; return 0; }, false);
  }
  light(x + 4, y + 4, z - 9, 46, 0.7, seed % 3 ? [0.5, 0.35, 1] : [0.2, 0.7, 0.8], 22);
}
