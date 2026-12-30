// ---------- The room ----------
// A tag with 3 notes gets a bookcase, and another one each time it fills up. See getLibrary in src/notes.ts.
// The bookcases are placed in the order they opened, so new notes add to the room and move nothing.

// Places on the walls, in the order they open. They never change place.
const PLACES = [];
for (let level = 0; level < 9; level++)
  for (let bay = 0; bay < 24; bay++)
    for (const side of [0, 1]) {
      let kind = "case";
      if (side === 1 && bay === 0 && level === 0) kind = "fireplace";
      else if (side === 0 && bay === 5 && level === 0) kind = "portal";
      else if (side === 1 ? bay % 4 === 1 : bay % 4 === 3) kind = "window";
      PLACES.push({ side, bay, level, kind, order: bay + level * 2.3 + side * 0.4 });
    }
PLACES.sort((a, b) => a.order - b.order);

// tags: [{ id, notes, name }], where the name is only for the labels.
// cases: the id of the tag of each bookcase, in the order they opened.
function planRoom({ total, tags, cases: opened }) {
  const byId = new Map(tags.map((tag) => [tag.id, { ...tag, seed: hashText(String(tag.id)), cases: 0 }]));
  const cases = opened.map((id) => {
    const tag = byId.get(id), first = PER_CASE * tag.cases++;
    return { name: tag.name, tag: tag.seed, first, books: Math.min(PER_CASE, tag.notes - first) };
  });

  const places = [];
  let used = 0;
  for (const place of PLACES) {
    if (place.order > 1.4 && used >= cases.length) break;
    places.push(place.kind === "case" ? { ...place, case: cases[used++] } : place);
  }
  let bays = 1 + Math.max(...places.map((p) => p.bay));

  // Loose books, for the tags that are still small. The floor grows if they don't fit.
  const loose = [...byId.values()].filter((tag) => !tag.cases).flatMap((tag) => Array.from({ length: tag.notes }, (_, number) => ({ tag: tag.seed, number })));
  let spots = pileSpots(bays);
  while (loose.length > spots.length * PER_PILE && bays < 22) spots = pileSpots(++bays);
  const high = Math.max(loose.length > 12 ? PER_PILE : 3, Math.ceil(loose.length / spots.length));
  const piles = [];
  for (let n = 0; n < loose.length; n += high) piles.push({ at: spots[piles.length], books: loose.slice(n, n + high) });
  return { total, tagCount: tags.length, places, bays, piles };
}

const PER_PILE = 6;

// Where the loose books go: on the table, near the walls, and then in the corners of the floor tiles.
function pileSpots(bays) {
  const spots = [[59, 53, 14], [51, 64, 14], [82, 40, 0], [40, 80, 0]];
  for (let far = 4; far < bays * 2; far++)
    for (let i = 1; i < far; i++) {
      const j = far - i;
      if (hasTile(bays, i, j)) spots.push([CORNER + i * BAY, CORNER + j * BAY, 0]);
    }
  return spots;
}

const hasTile = (bays, i, j) => i >= 0 && j >= 0 && i < bays && j < bays && (i + j <= Math.max(2, Math.ceil(bays * 0.75)) || i < 1 || j < 1);
const spot = (i, j) => [CORNER + (i + 0.5) * BAY, CORNER + (j + 0.5) * BAY];

function drawFloor(bays) {
  for (let i = 0; i < bays; i++)
    for (let j = 0; j < bays; j++) {
      if (!hasTile(bays, i, j)) continue;
      const x = i ? CORNER + i * BAY : -7, y = j ? CORNER + j * BAY : -7, w = CORNER + (i + 1) * BAY - x, d = CORNER + (j + 1) * BAY - y;
      const endX = !hasTile(bays, i + 1, j), endY = !hasTile(bays, i, j + 1);
      box(x, y, -4, w, d, 4, MAT.floor, planks);
      if (endX) box(x + w, y, -5, 3, d + (endY ? 3 : 0), 6, MAT.stone, bricks);
      if (endY) box(x, y + d, -5, w, 3, 6, MAT.stone, bricks);
      box(x, y, -15, w, d, 11, MAT.stone, (a, b, z, face) => bricks(a, b, z + 700, face));
      // The rock that keeps it in the air, deeper in the middle
      const step = 6;
      for (let u = 0; u < 6; u++)
        for (let v = 0; v < 6; v++) {
          const px = CORNER + i * BAY + u * step, py = CORNER + j * BAY + v * step, side = Math.abs(px - py) / (bays * BAY);
          const front = (hasTile(bays, i + 1, j) ? 3 : 0) + (hasTile(bays, i, j + 1) ? 3 : 0);
          const deep = 8 + front * 3 + Math.max(0, 1 - side * 1.3) * (22 + bays * 9) + (random(px >> 3, py >> 3, 41) + random(px, py, 40)) * (6 + bays);
          box(px, py, -15 - deep, step, step, deep, MAT.rock, (a, b, z, face) => (random(Math.floor((face ? a : b) / 3), Math.floor(z / 5), face) - 0.5) * 0.35 + (random(px, py, 42) - 0.5) * 0.35, false);
          if (bays > 3 && random(px, py, 43) > 0.985 && (endX || endY)) crystals(px + 4, py + 4, -14 - deep * 0.8, px + py);
        }
    }
}

// Ladders stand in front of a window, so they cover no label. They are seen 21 pixels to the side of where they stand.
function drawLadders(plan, level) {
  let found = false;
  for (const side of [0, 1]) {
    const windows = plan.places.filter((p) => p.side === side && p.level === level - 1 && p.kind === "window" && plan.places.some((q) => q.side === side && q.level === level && q.bay === p.bay));
    if (!windows.length) continue;
    ladder(side, CORNER + Math.max(...windows.map((p) => p.bay)) * BAY + 33, 36, (level - 1) * LEVEL, LEVEL + 4);
    found = true;
  }
  if (!found) ladder(0, 31, 36, (level - 1) * LEVEL, LEVEL + 4, 4); // a thin one in the corner
}

function drawWalls(plan, windows, day) {
  for (const side of [0, 1])
    for (let bay = 0; bay < plan.bays; bay++) {
      const levels = 1 + Math.max(0, ...plan.places.filter((p) => p.side === side && p.bay === bay).map((p) => p.level));
      const from = bay ? CORNER + bay * BAY : -7, length = CORNER + (bay + 1) * BAY - from, h = levels * LEVEL + 6;
      wall(side, from, length, 0, h);
      if (side) box(from, -9, h, length, 12, 4, MAT.stone, 0.18); else box(-9, from, h, 12, length, 4, MAT.stone, 0.18);
      for (let n = bay ? 2 : 14; n < length - 6; n += 12) if (side) box(from + n, -8, h + 4, 7, 9, 6, MAT.stone, bricks); else box(-8, from + n, h + 4, 9, 7, 6, MAT.stone, bricks);
    }
  // A pillar in the corner
  const top = LEVEL * (1 + Math.max(...plan.places.filter((p) => p.bay === 0).map((p) => p.level)));
  box(0, 0, 0, 12, 12, top, MAT.stone, bricks);
  box(-8, -8, top, 15, 15, 17, MAT.stone, bricks);
  tube(0, 0, top + 17, 26, 0.9, 0.9, MAT.iron, 0.2, false);
  ball(0, 0, top + 44, 1.8, 1.8, 1.8, MAT.gold, 0.4, false);
  pic.moving.push({ kind: "flag", x: 0, y: 0, z: top + 41 });

  for (let level = 1; plan.places.some((p) => p.level === level); level++) drawLadders(plan, level);

  for (const place of plan.places) {
    const { side, bay, level } = place, along = CORNER + bay * BAY, z = level * LEVEL;
    if (level) {
      const next = plan.places.some((p) => p.side === side && p.level === level && p.bay === bay + 1);
      balcony(side, bay ? along : 0, bay ? BAY : BAY + CORNER, z, !next);
      const [x, y] = wallSpot(side, along + BAY * 0.5, 26);
      lantern(x, y, z - 4);
      const highest = !plan.places.some((p) => p.side === side && p.bay === bay && p.level === level + 1);
      if (highest) candle(...wallSpot(side, along + 16, 30), z + 14, 5, 84, 0.8);
    }
    if (place.kind === "fireplace") fireplace(z);
    else if (place.kind === "portal") portal(side, along, z);
    else if (place.kind === "window") { windows.push(gothicWindow(side, along, z, day)); if (level) plant(...wallSpot(side, along + 10, 10), z, bay + level, 0.8); }
    else if (place.case) bookcase(side, along, z, place.case.tag, place.case.books, place.case.first);
    else emptyBay(side, along, z, bay);
    // Where there is no balcony with lanterns, a tall candle on the floor.
    if (level === 0 && bay > 1 && bay % 2 === 0 && !plan.places.some((p) => p.side === side && p.bay === bay && p.level === 1)) candlestick(...wallSpot(side, along + 6, 20), 0, 84);
  }
}

const FILLERS = ["reading", "plant", "candles", "crates", "lectern", "reading", "statue", "barrel", "plants"];

function drawFurniture(plan) {
  const { total, bays, piles } = plan;
  const taken = new Set(["1,1", "3,2", "5,2", "4,1", "4,3", "2,4", "1,4", "1,6"]); // the last ones leave air around the big things
  // Draws a gift if there are enough notes and the room already reaches that place.
  const gift = (notes, i, j, draw) => {
    if (!hasTile(bays, Math.floor(i), Math.floor(j))) return;
    taken.add(Math.floor(i) + "," + Math.floor(j));
    if (total >= notes) draw(...spot(i, j));
  };

  // The first corner: a table with the loose books and a cat, from the first note.
  roundRug(62, 62, 23);
  table(58, 58, 1, 26, 22, 13);
  candle(49, 51, 14, 7, 74, 0.72);
  openBook(64, 63, 14);
  cat(84, 64, 0, "sit", 0);
  for (const { at, books } of piles) pile(...at, books);

  gift(10, 2.05, 0.9, (x, y) => cauldron(x, y, 0));
  gift(20, 0.9, 2.05, (x, y) => { longRug(x, y, 44, 32); armchair(x - 6, y - 1, 1); candlestick(x - 12, y + 13, 1); });
  gift(30, 2, 2, (x, y) => { roundRug(x, y, 16, "purple"); crystalBall(x, y, 1); });
  gift(45, 3, 1, (x, y) => globe(x, y, 0));
  gift(50, 0.9, 2.05, (x, y) => cat(x - 1, y - 1, 13, "sleep", 1));
  gift(60, 1, 2.95, (x, y) => alchemyTable(x, y, 0));
  gift(70, 0.3, 3.2, (x, y) => cat(x, y, 0, "loaf", 2));
  gift(100, 2, 5, (x, y) => telescope(x, y, 0));
  gift(200, 4.1, 2.1, (x, y) => { roundRug(x, y, 24, "blue"); orrery(x, y, 1); });
  gift(300, 1, 5, (x, y) => chest(x, y, 0));
  gift(1000, 4.9, 4.9, (x, y) => dragon(x, y, 0));
  if (total >= 1000) for (const key of ["3,4", "4,3", "5,4", "4,5", "5,5", "3,5", "5,3", "5,6", "6,5", "6,4", "4,6"]) taken.add(key);

  for (let i = 1; i < bays; i++)
    for (let j = 1; j < bays; j++) {
      if (!hasTile(bays, i, j) || taken.has(i + "," + j) || i + j < 5) continue;
      const kind = FILLERS[(i * 4 + j * 7 + ((i * j) % 3)) % FILLERS.length], seed = i * 31 + j, [x, y] = spot(i, j);
      if (kind === "reading") { longRug(x + 4, y, 34, 34, seed % 2 ? "red" : "teal"); readingTable(x, y, seed); if (seed % 3 === 0) cat(x + 3, y + 1, 14, "sleep", seed); }
      else if (kind === "plant") { plant(x, y, 0, seed, 1.5); }
      else if (kind === "plants") { plant(x - 8, y + 6, 0, seed, 1.1); plant(x + 6, y - 6, 0, seed + 1, 0.9); }
      else if (kind === "candles") candles(x, y, seed);
      else if (kind === "crates") crates(x, y, seed);
      else if (kind === "lectern") { roundRug(x, y, 15, "green"); lectern(x, y, 1); candlestick(x - 12, y + 6, 0); if (seed % 2) cat(x + 12, y + 8, 0, "sit", seed, true); }
      else if (kind === "statue") { statue(x, y); candle(x + 12, y - 8, 0, 5, 40, 0.4); }
      else if (kind === "barrel") { barrel(x - 6, y - 4, 0); barrel(x + 8, y - 8, 0); cat(x + 8, y + 8, 0, "loaf", seed); }
      if (total >= 200 && random(i, j, 70) > 0.45) floatingCandle(x + 8, y - 8, 46 + Math.floor(random(i, j, 71) * 40));
    }

  // Carpets along the walls
  if (bays > 5) for (const side of [0, 1]) wallCarpet(side, CORNER + 4 * BAY, (bays - 4) * BAY - 8);

  // Cats that got further with more notes
  const high = plan.places.filter((p) => p.case && !plan.places.some((q) => q.side === p.side && q.bay === p.bay && q.level === p.level + 1));
  high.forEach((p, n) => {
    const at = CORNER + p.bay * BAY + 10, z = p.level * LEVEL + CASE_HIGH, luck = random(p.bay, p.level, p.side + 80);
    if (n % 3 === 1 && total >= 50) cat(...wallSpot(p.side, at + 6, 6), z, luck > 0.5 ? "sleep" : "sit", p.bay + p.level + 3, p.side === 0);
    else if (luck > 0.6) scrolls(...wallSpot(p.side, at, 7), z, n);
    else if (luck > 0.35) { bottle(...wallSpot(p.side, at, 8), z, "orange", 1.4); bottle(...wallSpot(p.side, at + 9, 8), z, "slime", 1.2); }
    else plant(...wallSpot(p.side, at + 6, 7), z, n, 0.7);
  });
  if (total >= 150 && bays > 3) owl(...wallSpot(1, CORNER + 1.5 * BAY + 16, 30), LEVEL + 14);
}

function wallCarpet(side, along, length) {
  const [x, y] = wallSpot(side, along + length / 2, 42);
  longRug(x, y, side ? length : 15, side ? 15 : length, "wine");
}

// ---------- The sign ----------

const LETTERS = {
  0: "0110 1001 1001 1001 0110", 1: "010 110 010 010 111", 2: "1110 0001 0110 1000 1111", 3: "1110 0001 0110 0001 1110", 4: "1001 1001 1111 0001 0001",
  5: "1111 1000 1110 0001 1110", 6: "0110 1000 1110 1001 0110", 7: "1111 0001 0010 0100 0100", 8: "0110 1001 0110 1001 0110", 9: "0110 1001 0111 0001 0110",
  A: "0110 1001 1111 1001 1001", B: "1110 1001 1110 1001 1110", C: "0111 1000 1000 1000 0111", E: "1111 1000 1110 1000 1111", G: "0111 1000 1011 1001 0111",
  K: "1001 1010 1100 1010 1001", N: "1001 1101 1011 1001 1001", O: "0110 1001 1001 1001 0110", S: "0111 1000 0110 0001 1110", T: "111 010 010 010 010",
  ",": "00 00 00 01 10", " ": "00 00 00 00 00", "-": "0 0 1 0 0",
};
const textWide = (text, size) => [...text].reduce((w, c) => w + (LETTERS[c].indexOf(" ") + 1) * size, -size);

// Hangs from the front edge. It is flat, so it is easy to read.
function drawSign(plan, middle, y) {
  const big = `${plan.total.toLocaleString("en-US")} ${plan.total === 1 ? "NOTE" : "NOTES"}`, small = `${plan.tagCount} ${plan.tagCount === 1 ? "TAG" : "TAGS"}`;
  const size = plan.bays > 8 ? 5 : plan.bays > 3 ? 3 : 2, second = Math.max(1, size - (size > 3 ? 2 : 1));
  const wide = Math.max(textWide(big, size), textWide(small, second)) + 14 * size, high = 5 * size + 5 * second + 10 * size;
  const x = Math.round(middle - wide / 2);
  const set = (sx, sy, material, level) => {
    if (sx < 0 || sy < 0 || sx >= pic.width || sy >= pic.height) return;
    mat = MAT[material]; glow = Math.max(0.01, level / 7);
    plot(sy * pic.width + sx, 1e6, 0, 0, 0, 0);
  };
  for (const cx of [x + 5 * size, x + wide - 5 * size]) for (let k = -14 * size; k < 0; k++) for (let u = 0; u < 3; u++) if (k % 5 === 0 ? u === 1 : u !== 1 || (k % 5 + 5) % 5 === 1) set(cx + u - 1, y + k, "iron", u === 0 ? 4 : 3);
  const row = Math.round(high / 4);
  for (let v = 0; v < high; v++)
    for (let u = 0; u < wide; u++) {
      const edge = Math.min(u, v, wide - 1 - u, high - 1 - v), corner = Math.min(u, wide - 1 - u) + Math.min(v, high - 1 - v);
      if (corner < size + 1) continue;
      if (edge < 1 || corner < size + 2) set(x + u, y + v, "darkwood", 1);
      else if (edge < 1 + size) set(x + u, y + v, "wood", v < high / 2 ? 5 : 3);
      else if (edge < 2 + size) set(x + u, y + v, "darkwood", 1);
      else {
        const plank = Math.floor(v / row), streak = random(v, Math.floor((u + random(v, 5) * 30) / 17), 90);
        set(x + u, y + v, "wood", v % row === 0 ? 1 : 2 + (streak > 0.72 ? 1 : 0) + (v % row === 1 ? 1 : 0) + (plank === 1 && streak > 0.95 ? 1 : 0));
      }
    }
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) set(x + (u ? wide - 5 * size : 4 * size) + a, y + (v ? high - 5 * size : 4 * size) + b, "gold", a + b ? 4 : 6);
  const write = (text, top, s, material, level) => {
    let at = Math.round(middle - textWide(text, s) / 2);
    for (const c of text) {
      const rows = LETTERS[c].split(" ");
      for (const shadow of [1, 0]) rows.forEach((r, v) => [...r].forEach((on, u) => { if (on === "1") for (let a = 0; a < s; a++) for (let b = 0; b < s; b++) set(at + u * s + a + shadow, top + v * s + b + shadow, shadow ? "darkwood" : material, shadow ? 0 : v < 2 ? level : level - 1); }));
      at += (rows[0].length + 1) * s;
    }
  };
  write(big, y + 4 * size, size, "gold", 6);
  write(small, y + 4 * size + 5 * size + 2 * size, second, "cream", 5);
}

// Smooth random hills, for the clouds.
function noise(x, y, seed) {
  const i = Math.floor(x), j = Math.floor(y), ease = (k) => k * k * (3 - 2 * k), u = ease(x - i), v = ease(y - j);
  const a = random(i, j, seed), b = random(i + 1, j, seed), c = random(i, j + 1, seed), d = random(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function starrySky(day) {
  const bands = (day ? ["#7fa9d6", "#a3c3e0", "#cfd9dc", "#f0d9b8", "#f6c79c"] : ["#090818", "#0f0d26", "#181336", "#251a47", "#372456"]).map((c) => parseInt(c.slice(1), 16));
  const { width, height } = pic, moonX = width * 0.83, moonY = height * 0.13, r = Math.min(26, width * 0.07);
  return (sx, sy, d) => {
    const c = bands[Math.round(clamp((sy / height) * (bands.length - 1) + d * 0.6, 0, bands.length - 1))];
    let color = [c >> 16, (c >> 8) & 255, c & 255];
    const cloud = noise(sx / 90, sy / 13, 93) * 0.65 + noise(sx / 34, sy / 6, 94) * 0.35 + d * 0.07;
    if (cloud > 0.6) color = color.map((v) => v + (day ? 20 : 8) * (cloud > 0.7 ? 2 : 1));
    const far = Math.hypot(sx - moonX, sy - moonY);
    if (far < r) {
      const u = (sx - moonX) / r, v = (sy - moonY) / r;
      if (day) return Math.hypot(u + 0.1, v + 0.1) < 0.8 ? [255, 246, 200] : [255, 226, 140];
      const shade = Math.hypot(u + 0.45, v - 0.2) < 0.95 ? 1 : 0;
      const hole = [[0.35, -0.3, 0.2], [-0.2, 0.35, 0.26], [0.45, 0.4, 0.14], [-0.35, -0.35, 0.14]].some(([a, b, k]) => Math.hypot(u - a, v - b) < k);
      return hole ? [196, 186, 176] : shade ? [236, 226, 200] : [214, 202, 184];
    }
    if (far < r * 2.6) color = color.map((v, n) => v + Math.round((1 - far / (r * 2.6)) * 5 + d) * [6, 6, 8][n]);
    if (!day && random(sx, sy, 91) > 0.9982) return random(sx, sy, 92) > 0.7 ? [255, 246, 214] : [150, 146, 190];
    return color;
  };
}

// screen is [width, height] in real pixels. The sky grows to fill it. Each drawn pixel takes a whole number of them, unless that leaves the room too small.
function picture(plan, { day = false, labels = false, screen } = {}) {
  const size = CORNER + plan.bays * BAY + 4;
  const tall = Math.max(...plan.places.map((p) => p.level + 1)) * LEVEL + 22;
  const margin = 34;
  let left = -size - margin, top = -tall - margin - 14;
  let edge = 0; // the lowest point of the floor on the screen, in the middle
  for (let i = 0; i < plan.bays; i++) if (hasTile(plan.bays, i, i)) edge = CORNER + (i + 1) * BAY;
  const signAt = edge + 26 + plan.bays * 2;
  const signHigh = plan.bays > 8 ? 92 : plan.bays > 3 ? 55 : 35;
  let bottom = Math.max(size / 2 + 60, signAt + signHigh) + margin * 0.8;
  if (screen) {
    const fits = Math.min(screen[0] / (-2 * left), screen[1] / (bottom - top)), scale = Math.floor(fits) / fits < 0.8 ? fits : Math.floor(fits);
    const extra = Math.max(0, screen[1] / scale - (bottom - top));
    left = -Math.ceil(Math.max(-left, screen[0] / scale / 2));
    top -= Math.round(extra * 0.55);
    bottom += Math.round(extra * 0.45);
  }
  pic = createPicture(2 * -left, Math.ceil(bottom - top), left, top, size + 8, tall);
  const windows = [];
  drawFloor(plan.bays);
  drawWalls(plan, windows, day);
  drawFurniture(plan);
  if (labels) for (const p of plan.places) if (p.case) label(p.side, CORNER + p.bay * BAY, p.level * LEVEL, p.case.name);
  drawSign(plan, -left, Math.round(signAt - top));
  const sun = { windows, color: day ? [1, 0.8, 0.45] : [0.35, 0.5, 1], power: day ? 0.7 : 0.75 };
  return { ...pic, pixels: develop({ day, sky: starrySky(day), sun }) };
}
