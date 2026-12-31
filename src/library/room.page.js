// ---------- The room ----------
// Every section of tags has its own bookcases, side by side. See getLibrary in src/notes.ts.

// The walls: two sides, with bays and floors. Things go in the places that cost less first, and a new floor costs as much as that many bays.
function wallPlaces(floorCost, floors) {
  const places = [];
  for (let level = 0; level < floors; level++)
    for (let bay = 0; bay < 40; bay++)
      for (const side of [0, 1]) {
        let kind = "case";
        if (side === 1 && bay === 0 && level === 0) kind = "fireplace";
        else if (side === 0 && bay === 5 && level === 0) kind = "portal";
        else if (side === 1 ? bay % 4 === 1 : bay % 4 === 3) kind = "window";
        places.push({ side, bay, level, kind, cost: bay + level * floorCost + side * 0.4 });
      }
  return places.sort((a, b) => a.cost - b.cost);
}
const WIDE_PLACES = wallPlaces(2.3, 14), TALL_PLACES = wallPlaces(1.1, 20);
const placeKey = (side, bay, level) => `${side},${bay},${level}`;

// The books of each section, tag by tag. The oldest section goes first, and the tags with no section go last.
function groupBooks(tags) {
  const sections = new Map();
  for (const tag of tags) {
    const key = tag.section || "";
    if (!sections.has(key)) sections.set(key, { name: tag.section || "misc", color: sections.size * 5, books: [] });
    const section = sections.get(key), color = section.color++; // so the next one is never the same
    for (let number = 0; number < tag.notes; number++) section.books.push({ tag: color, number: number + tag.id * 1000 });
  }
  const misc = sections.get("");
  sections.delete("");
  return misc ? [...sections.values(), misc] : [...sections.values()];
}

// tags: [{ id, notes, section, name }]. The home page gets no names of tags, and sections as numbers if their names are private.
// tall: a tower instead of a wide room, for a phone.
function planRoom({ total, tags }, tall = false) {
  const wall = tall ? TALL_PLACES : WIDE_PLACES, at = new Map(wall.map((place) => [placeKey(place.side, place.bay, place.level), place]));
  const cases = new Map(), kept = new Set(); // the bookcases by place, and the places that belong to a section

  // The places for a block of bookcases with its first one here, row by row, or nothing if it doesn't fit. A window can be in between.
  const block = ({ side, bay, level }, wide, high) => {
    const spots = [];
    for (let up = level; up < level + high; up++)
      for (let b = bay, n = 0; n < wide; b++) {
        const place = at.get(placeKey(side, b, up)), below = placeKey(side, b, up - 1);
        if (place?.kind === "window") continue;
        if (place?.kind !== "case" || kept.has(place)) return null;
        if (up && up === level && at.get(below).kind === "case" && !cases.has(below)) return null; // nothing under it
        spots.push(place);
        n++;
      }
    // No lonely towers: what goes over others needs its neighbor, away from the corner, to be almost as high.
    const steep = level && spots.some((spot) => {
      const near = at.get(placeKey(side, spot.bay + 1, 0))?.kind === "window" ? spot.bay + 2 : spot.bay + 1, up = spot.level - (tall ? 5 : 2);
      return up > 0 && !cases.has(placeKey(side, near, up)) && !spots.includes(at.get(placeKey(side, near, up)));
    });
    return steep ? null : spots;
  };

  const sections = groupBooks(tags).map((section, number) => {
    // Room for 1, 2, 4, 6, 9, 12, 16... bookcases, so that most new ones have their place waiting and move nothing
    let size = 1;
    for (let step = 2; size * PER_CASE < section.books.length; step++) size = Math.floor((step + 1) ** 2 / 4);
    return { ...section, number, size };
  });
  // The big ones hold up the small ones
  for (const { name, books, number: section, size } of sections.sort((a, b) => b.size - a.size)) {
    let best = null, least = Infinity;
    for (let high = 1; high <= size; high++) {
      const wide = size / high;
      if (wide % 1 || Math.max(wide, high) > 4 * Math.min(wide, high)) continue;
      for (const place of wall) {
        if (place.cost >= least) break;
        const spots = place.kind === "case" && block(place, wide, high), cost = spots && Math.max(...spots.map((spot) => spot.cost));
        if (spots && cost < least) [best, least] = [spots, cost];
      }
    }
    best?.forEach((place, n) => {
      kept.add(place);
      const some = books.slice(n * PER_CASE, (n + 1) * PER_CASE);
      if (some.length) cases.set(placeKey(place.side, place.bay, place.level), { name, section, books: some, shelves: Math.max(2, Math.ceil(some.length / PER_SHELF)) });
    });
  }

  // All the ground floor, the bookcases over it, and the windows next to them
  const filled = wall.filter((place) => cases.has(placeKey(place.side, place.bay, place.level)));
  const floor = [[1000, 7, 8], [200, 6, 7], [100, 5, 6], [30, 4, 4], [0, 3, 2]].find(([notes]) => total >= notes); // it also grows with the notes
  const bays = Math.max(floor[1], ...filled.map((place) => place.bay + 1)), reach = Math.max(floor[2], Math.ceil(bays * 0.75));
  const places = wall.filter(({ side, bay, level, kind }) => {
    if (bay >= bays) return false;
    if (!level || cases.has(placeKey(side, bay, level))) return true;
    return kind === "window" && [bay - 1, bay + 1].some((b) => cases.has(placeKey(side, b, level)));
  }).map((place) => ({ ...place, case: cases.get(placeKey(place.side, place.bay, place.level)) }));
  return { total, tagCount: tags.length, places, bays, reach };
}

// The floor covers the corner of the room and a strip along the walls.
const hasTile = ({ bays, reach }, i, j) => i >= 0 && j >= 0 && i < bays && j < bays && (i + j <= reach || i < 1 || j < 1);
const spot = (i, j) => [CORNER + (i + 0.5) * BAY, CORNER + (j + 0.5) * BAY];

function drawFloor(plan) {
  const { bays } = plan;
  for (let i = 0; i < bays; i++)
    for (let j = 0; j < bays; j++) {
      if (!hasTile(plan, i, j)) continue;
      const x = i ? CORNER + i * BAY : -7, y = j ? CORNER + j * BAY : -7, w = CORNER + (i + 1) * BAY - x, d = CORNER + (j + 1) * BAY - y;
      const endX = !hasTile(plan, i + 1, j), endY = !hasTile(plan, i, j + 1);
      box(x, y, -4, w, d, 4, MAT.floor, planks);
      if (endX) box(x + w, y, -5, 3, d + (endY ? 3 : 0), 6, MAT.stone, bricks);
      if (endY) box(x, y + d, -5, w, 3, 6, MAT.stone, bricks);
      box(x, y, -15, w, d, 11, MAT.stone, (a, b, z, face) => bricks(a, b, z + 700, face));
      // The rock that keeps it in the air, deeper in the middle
      const step = 6;
      for (let u = 0; u < 6; u++)
        for (let v = 0; v < 6; v++) {
          const px = CORNER + i * BAY + u * step, py = CORNER + j * BAY + v * step, side = Math.abs(px - py) / (bays * BAY);
          const front = (hasTile(plan, i + 1, j) ? 3 : 0) + (hasTile(plan, i, j + 1) ? 3 : 0);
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
  if (!found && plan.places.some((p) => p.level === level && p.bay === 0)) ladder(0, 31, 36, (level - 1) * LEVEL, LEVEL + 4, 4); // a thin one in the corner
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
  // The chimney of the fireplace
  const roof = LEVEL * (1 + Math.max(...plan.places.filter((p) => p.side === 1 && p.bay === 0).map((p) => p.level))) + 10;
  box(26, -8, roof, 13, 9, 13, MAT.brick, bricks);
  box(25, -9, roof + 13, 15, 11, 3, MAT.stone, 0.1);
  pic.chimney = { x: 32, y: -4, z: roof + 16 };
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
    else if (place.case) bookcase(side, along, z, place.case);
    else if ((bay + side) % 2) { painting(side, along + 9, z + 44, bay); painting(side, along + 9, z + 64, bay + 1); }
    else emptyBay(side, along, z, bay);
    // Where there is no balcony with lanterns, a tall candle on the floor.
    if (level === 0 && bay > 1 && bay % 2 === 0 && !plan.places.some((p) => p.side === side && p.bay === bay && p.level === 1)) candlestick(...wallSpot(side, along + 6, 20), 0, 84);
  }
}

const FILLERS = ["reading", "plant", "candles", "crates", "lectern", "reading", "statue", "barrel", "plants"];

function drawFurniture(plan) {
  const { total, bays } = plan;
  const taken = new Set(["1,1", "3,2", "5,2", "4,1", "4,3", "1,4", "1,6"]); // the last ones leave air around the big things
  // Draws a gift if there are enough notes and the room already reaches that place.
  const gift = (notes, i, j, draw) => {
    if (!hasTile(plan, Math.floor(i), Math.floor(j))) return;
    taken.add(Math.floor(i) + "," + Math.floor(j));
    if (total >= notes) draw(...spot(i, j));
  };

  // The first corner: a table and a cat, from the first note.
  roundRug(62, 62, 23);
  table(58, 58, 1, 26, 22, 13);
  candle(49, 51, 14, 7, 74, 0.72);
  openBook(64, 63, 14);
  cat(84, 64, 0, "sit", 0);
  if (total >= 5) pile(59, 53, 14, [3, 1, 4].map((tag) => ({ tag, number: tag })));

  gift(10, 2.05, 0.9, (x, y) => cauldron(x, y, 0));
  gift(20, 0.9, 2.05, (x, y) => { longRug(x, y, 44, 32); armchair(x - 6, y - 1, 1); candlestick(x - 12, y + 13, 1); });
  gift(30, 2, 2, (x, y) => { roundRug(x, y, 16, "purple"); crystalBall(x, y, 1); });
  gift(45, 3, 1, (x, y) => globe(x, y, 0));
  gift(50, 0.9, 2.05, (x, y) => cat(x - 1, y - 1, 13, "sleep", 1));
  gift(60, 1, 2.95, (x, y) => alchemyTable(x, y, 0));
  gift(70, 0.3, 3.2, (x, y) => cat(x, y, 0, "loaf", 2));
  gift(100, 2, 4, (x, y) => telescope(x, y, 0));
  gift(200, 4.1, 2.1, (x, y) => { roundRug(x, y, 24, "blue"); orrery(x, y, 1); });
  gift(300, 1, 5, (x, y) => chest(x, y, 0));
  const den = [4.9, 3.9].find((k) => hasTile(plan, Math.round(k), Math.round(k))); // where there is floor
  if (den) gift(1000, den, den, (x, y) => dragon(x, y, 0));
  if (total >= 1000) for (const key of ["4,4", "3,4", "4,3", "5,4", "4,5", "5,5", "3,5", "5,3", "5,6", "6,5", "6,4", "4,6"]) taken.add(key);

  for (let i = 1; i < bays; i++)
    for (let j = 1; j < bays; j++) {
      if (!hasTile(plan, i, j) || taken.has(i + "," + j) || i + j < 5) continue;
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

  // What there is over the bookcases: the low ones have wall to spare, and the highest ones a lot of air.
  plan.places.filter((p) => p.case).forEach((p, n) => {
    const { shelves } = p.case, along = CORNER + p.bay * BAY, z = p.level * LEVEL + caseHigh(shelves), luck = random(p.bay, p.level, p.side + 80);
    const free = !plan.places.some((q) => q.side === p.side && q.bay === p.bay && q.level === p.level + 1);
    if (shelves > 3 && !free) return;
    if (shelves < 4) painting(p.side, along + 9, p.level * LEVEL + 70, p.bay + p.level * 3 + p.side * 2);
    if (n % 3 === 1) cat(...wallSpot(p.side, along + 16, 6), z, luck > 0.5 ? "sleep" : "sit", p.bay + p.level + 3, p.side === 0);
    else if (luck > 0.6 && shelves > 3) scrolls(...wallSpot(p.side, along + 10, 7), z, n);
    else if (luck > 0.4) { bottle(...wallSpot(p.side, along + 10, 8), z, "orange", 1.4); bottle(...wallSpot(p.side, along + 19, 8), z, "slime", 1.2); }
    else plant(...wallSpot(p.side, along + (shelves > 3 ? 16 : 28), 7), z, n, shelves > 3 ? 0.7 : 0.5);
  });
  if (total >= 150 && plan.places.some((p) => p.side === 1 && p.level === 1 && p.bay === 1)) owl(...wallSpot(1, CORNER + 1.5 * BAY + 16, 30), LEVEL + 14);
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

// screen is [width, height] in real pixels. The sky grows to fill it. Each drawn pixel takes a whole number of them, unless that leaves the room too small.
function picture(plan, { day = false, labels = false, weather = "clear", screen } = {}) {
  const size = CORNER + plan.bays * BAY + 4;
  const tall = Math.max(...plan.places.map((p) => p.level + 1)) * LEVEL + 22;
  const margin = 16;
  let left = -size - margin, top = -tall - margin - 14;
  let edge = 0; // the lowest point of the floor on the screen, in the middle
  for (let i = 0; i < plan.bays; i++) if (hasTile(plan, i, i)) edge = CORNER + (i + 1) * BAY;
  const signAt = edge + 26 + plan.bays * 2;
  const signHigh = plan.bays > 8 ? 92 : plan.bays > 3 ? 55 : 35;
  let bottom = Math.max(size / 2 + 60, signAt + signHigh) + margin * 1.4;
  if (screen) {
    const fits = Math.min(screen[0] / (-2 * left), screen[1] / (bottom - top)), scale = Math.floor(fits) / fits < 0.88 ? fits : Math.floor(fits);
    const extra = clamp(screen[1] / scale - (bottom - top), 0, 3 * (bottom - top)); // a very thin frame gets no more sky than this
    left = -Math.ceil(Math.max(-left, screen[0] / scale / 2));
    top -= Math.round(extra * 0.55);
    bottom += Math.ceil(extra * 0.45) + 2; // never short of the frame
  }
  pic = createPicture(2 * -left, Math.ceil(bottom - top), left, top, size + 8, tall);
  const windows = [];
  drawFloor(plan);
  drawWalls(plan, windows, day);
  drawFurniture(plan);
  if (labels) for (const p of plan.places) if (p.case) label(p.side, CORNER + p.bay * BAY, p.level * LEVEL, p.case.name);
  drawSign(plan, -left, Math.round(signAt - top));
  touchOutside(weather);
  const { light, sun: shine } = WEATHER[weather], sun = { windows, color: day ? [1, 0.8, 0.45] : [0.35, 0.5, 1], power: (day ? 0.7 : 0.75) * shine };
  const pixels = develop({ day, light, sky: paintSky(day, weather), sun });
  if (weather === "fog") fogOver(pixels, day);
  const life = makeLife(plan);
  return { ...pic, day, weather, clouds: makeClouds(day, weather), life, pixels };
}
