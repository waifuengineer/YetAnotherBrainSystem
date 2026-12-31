// ---------- Who lives here ----------
// Everything is a function of the time, so there is nothing to keep between one frame and the next.

const STEP = 4; // the floor is looked at in squares of this size

// Where a cat can walk: there is floor, and nothing on it.
function freeFloor(plan) {
  const wide = Math.ceil((CORNER + plan.bays * BAY) / STEP), free = new Uint8Array(wide * wide);
  const tile = (x, y) => hasTile(plan, Math.max(0, Math.floor((x - CORNER) / BAY)), Math.max(0, Math.floor((y - CORNER) / BAY)));
  for (let j = 4; j < wide; j++)
    for (let i = 4; i < wide; i++) {
      const x = (i + 0.5) * STEP, y = (j + 0.5) * STEP;
      let ok = tile(x + 7, y + 7) && tile(x + 7, y) && tile(x, y + 7) && !pic.cats.some((cat) => Math.hypot(cat.x - x, cat.y - y) < 9);
      for (let u = -5; u <= 5; u += 2) for (let v = -5; v <= 5; v += 2) for (const z of [3, 7, 13]) if (ok && isSolid(x + u, y + v, z)) ok = false;
      if (ok) free[j * wide + i] = 1;
    }
  return { wide, free };
}

// If a cat there can be seen, with nothing in front.
function inSight({ x, y }) {
  return [4, 12].every((z) => {
    const sx = Math.round(x - y) - pic.left, sy = Math.round((x + y) / 2 - z) - pic.top;
    return (x + y) / 2 - (sy + pic.top) + 3 > pic.depth[sy * pic.width + sx];
  });
}

// Steps from a square to all the others, going around things.
function stepsFrom({ wide, free }, start) {
  const from = new Int32Array(wide * wide).fill(-1), queue = [start];
  from[start] = start;
  for (let n = 0; n < queue.length; n++)
    for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const at = queue[n], to = at + v * wide + u;
      if (!free[to] || from[to] >= 0 || !free[at + u] || !free[at + v * wide]) continue;
      from[to] = at;
      queue.push(to);
    }
  return { from, queue };
}

// A walk that ends where it started: a list of moments with a place and what it is doing.
// ledges are places above the floor that it can jump to.
function makeWalk(floor, seed, speed, ledges) {
  const { wide, free } = floor, all = [...free.keys()].filter((n) => free[n]);
  if (!all.length) return null;
  const spotOf = (n) => ({ x: ((n % wide) + 0.5) * STEP, y: (Math.floor(n / wide) + 0.5) * STEP, z: 0 });
  // Starts in the biggest open space
  let start = 0, open = [];
  for (let n = 0; n < 5; n++) {
    const at = all[Math.floor(random(seed, n, 200) * all.length)], { queue } = stepsFrom(floor, at);
    if (queue.length > open.length) [start, open] = [at, queue];
  }
  if (open.length < 12) return null;

  const walk = [], home = start;
  let time = 0;
  const add = (spot, seconds, pose) => { walk.push({ ...spot, time, pose }); time += seconds; };
  for (let stop = 0; stop < 7; stop++) {
    const ledge = stop % 3 === 1 && ledges[Math.floor(random(seed, stop, 201) * ledges.length)];
    const { from, queue } = stepsFrom(floor, start);
    let to = home;
    if (stop < 6) {
      // Far away and in sight is better, so it is seen walking
      const far = queue.slice(Math.floor(queue.length * 0.35)), good = far.filter((n) => inSight(spotOf(n))), some = good.length ? good : far;
      to = some[Math.floor(random(seed, stop, 202) * some.length)];
      if (ledge) {
        const away = (n) => Math.hypot(spotOf(n).x - ledge.fromX, spotOf(n).y - ledge.fromY);
        const near = queue.reduce((best, n) => (away(n) < away(best) ? n : best));
        if (away(near) < 14) to = near;
      }
    }
    const path = [to];
    while (path[0] !== start) path.unshift(from[path[0]]);
    path.forEach((n, k) => { if (k < path.length - 1) add(spotOf(n), Math.hypot((path[k + 1] % wide) - (n % wide), Math.floor(path[k + 1] / wide) - Math.floor(n / wide)) * STEP / speed, "walk"); });
    const there = spotOf(to);
    if (ledge && stop < 6 && Math.hypot(there.x - ledge.fromX, there.y - ledge.fromY) < 14) {
      add(there, 0.8, "sit");
      add(there, 0.6, "jump");
      add(ledge, 9 + random(seed, stop, 203) * 8, "back");
      add(ledge, 0.5, "jump");
      add(there, 0.8, "sit");
    } else add(there, 3 + random(seed, stop, 204) * 5, ["sit", "loaf", "sit", "sleep"][Math.floor(random(seed, stop, 205) * 4)]);
    start = to;
  }
  return { walk, long: time };
}

// Where it is at a moment of its walk.
function onWalk({ walk, long }, time) {
  const now = wrap(time, long);
  let low = 0, high = walk.length - 1;
  while (low < high) { const middle = (low + high + 1) >> 1; if (walk[middle].time <= now) low = middle; else high = middle - 1; }
  const at = walk[low], next = walk[(low + 1) % walk.length], since = now - at.time;
  if (at.pose !== "walk" && at.pose !== "jump") return { ...at, since };
  const k = since / ((next.time || long) - at.time), up = at.pose === "jump" ? Math.sin(Math.PI * k) * 9 : 0;
  const toLeft = next.x - next.y < at.x - at.y || (next.x - next.y === at.x - at.y && random(low >> 3) < 0.5);
  return { ...at, since, x: at.x + (next.x - at.x) * k, y: at.y + (next.y - at.y) * k, z: at.z + (next.z - at.z) * k + up, toLeft };
}

function makeLife(plan) {
  const floor = freeFloor(plan), { total, places, bays } = plan, walkers = [];
  const ledges = places.filter((p) => p.kind === "window" && p.level === 0).map(({ side, bay }) => {
    const along = CORNER + (bay + 0.5) * BAY, [x, y] = wallSpot(side, along, 4), [fromX, fromY] = wallSpot(side, along, 20);
    return { x, y, z: WINDOW.from - 2, fromX, fromY };
  });
  const cats = total ? 1 + (total >= 200) + (total >= 1000) : 0;
  for (let n = 0; n < cats; n++) walkers.push({ kind: "cat", coat: [1, 3, 5][n], speed: 17, path: makeWalk(floor, 31 + n * 17 + bays, 17, ledges) });
  if (total >= 10) walkers.push({ kind: "broom", speed: 9, path: makeWalk(floor, 77 + bays, 9, []) });

  const shelves = places.filter((p) => p.case), outer = places.filter((p) => p.side === 0 && p.bay === bays - 1).map((p) => p.level);
  return {
    walkers: walkers.filter((w) => w.path),
    // The bird lands on the lowest wall, at the left.
    perch: { x: -3, y: CORNER + (bays - 0.5) * BAY, z: LEVEL * (1 + Math.max(0, ...outer)) + 16 },
    shelves: shelves.map(({ side, bay, level, case: { books } }) => ({ side, along: CORNER + (bay + 0.5) * BAY, z: level * LEVEL, tag: books[0].tag })),
  };
}

// ---------- Drawings ----------

const CAT_WALK = [
  "...............k....k.",
  ".kk...........kbk..kbk",
  "kddk..........kbdkkdbk",
  "kbbk..........kbbbbbbk",
  ".kbbk........kbbebbebk",
  ".kbbk..kkkkkkkbbebbebk",
  "..kbbkkbdbbdbbbbwwnwwk",
  "...kbbbbdbbdbbbbbwwwk.",
  "...kbbbbbbbbbbbbkkkk..",
  "...kbbbbbbbbbbbbk.....",
  "...kbblllllllbbbk.....",
];

// Six steps: the body, and four legs that swing two and two. The far ones are darker.
const CAT_STEPS = Array.from({ length: 6 }, (_, step) => {
  const rows = [...CAT_WALK, "...kbbkkkkkkkbbbk.....", ...Array(4).fill(".".repeat(22))].map((row) => [...row]);
  for (const [hip, half, paint] of [[6, 1, "d"], [14, 0, "d"], [4, 0, "b"], [12, 1, "b"]]) {
    const turn = (step / 6 + half / 2) * Math.PI * 2, long = Math.cos(turn) > 0.3 ? 3 : 4; // the leg that goes forward is in the air
    for (let v = 0; v < long; v++) {
      const x = hip + Math.round((Math.sin(turn) * 2.6 * (v + 1)) / 4);
      [["k", x - 1], [v === 3 ? "k" : paint, x], [v === 3 ? "k" : paint, x + 1], ["k", x + 2]].forEach(([c, at]) => (rows[12 + v][at] = c));
    }
  }
  return rows.map((row) => row.join(""));
});
const CAT_POSES = { sit: CAT_SIT, loaf: CAT_LOAF, sleep: CAT_SLEEP, back: CAT_SIT.map((row) => row.replace(/ek/g, "bb").replace(/[wn]/g, "b")) };

const BROOM = [
  "...........kk.",
  "..........kook",
  "..........kodk",
  ".........kodk.",
  ".........kodk.",
  "........kodk..",
  "........kodk..",
  ".......kodk...",
  ".......kodk...",
  "......kodk....",
  "......kodk....",
  ".....krrrk....",
  ".....kyyyk....",
  "....kyysyyk...",
  "...kyysyysyk..",
  "...kysyysyyk..",
  "..kyysyysyysk.",
  "..kysyysyysyk.",
  "...kkkkkkkkk..",
];
const BROOM_KEY = { k: ["black", -0.3], o: ["oak", 0.5], d: ["oak", -0.1], r: ["red", 0.4], y: ["yellow", 0.35], s: ["orange", 0.1] };

const OPEN_BOOK = [
  ".kkkkkkk.kkkkkkk.",
  "kcpppppkckpppppck",
  "kcplllppkpplllpck",
  "kcpppppplppppppck",
  "kcplllpplpplllpck",
  "kcpppppplppppppck",
  "kccccccplpcccccck",
  ".kkkkkkccckkkkkk.",
  "......kkkkk......",
];

// It flaps its covers: the columns go up or down, more at the sides.
const FLYING_BOOK = [-5, -2, 1, 3, 1, -2].map((high) => {
  const rows = Array.from({ length: 17 }, () => Array(17).fill("."));
  OPEN_BOOK.forEach((row, r) => [...row].forEach((c, u) => (rows[r + 5 + Math.round((Math.abs(u - 8) / 8) * high)][u] = c)));
  return rows.map((row) => row.join(""));
});

const RAVEN_SIT = ["...kkk...", "..kbbbk..", "..kebbgg.", "..kbbbk..", ".kbbbbk..", ".kbbbbbk.", "kbbbbbbk.", "kbbbbbk..", "kbbkkk...", "kk.g.g..."];
const RAVEN_FLY = [
  ["..kk.......kk..", "..kbbk...kbbk..", "...kbbbkbbbk...", "....kbbbbbegg..", ".kkkbbbbbbk....", "...kkkkkkk....."],
  ["...............", "....kkkkkk.....", "kkkkbbbbbbegg..", "kbbbbbbbbbk....", ".kkbbbbbbbbkk..", "....kkkkbbbbk.."],
];
const LETTER = ["wwwww", "wwrww", "wwwww"];

function paintLife(picture, out, time, set) {
  const { warm, width, height, left, top, day, life } = picture;
  // How much light there is around a place.
  const lightAt = (x, y, z) => {
    let sum = 0;
    for (const [u, v] of [[0, 0], [-5, 1], [5, 1], [0, 3], [0, -3]]) sum += warm[clamp(Math.round((x + y) / 2 - z) - top + v, 0, height - 1) * width + clamp(Math.round(x - y) - left + u, 0, width - 1)];
    return clamp(sum / 5, 0.3, 0.6);
  };
  const draw = (x, y, z, rows, key, light, flip = false, lift = 3) => {
    const wide = rows[0].length;
    rows.forEach((row, r) => {
      for (let c = 0; c < wide; c++) {
        const paint = key[row[flip ? wide - 1 - c : c]];
        if (paint) set(x, y, z, c - (wide >> 1), r - rows.length, paint[0], Math.round(paint[2] ? paint[2] * 7 : (light * (1 + paint[1]) + paint[1] * 0.12) * 7), lift);
      }
    });
  };

  picture.walking = [];
  for (const { kind, coat, path, speed } of life.walkers) {
    const at = onWalk(path, time), { x, y, z, pose } = at, light = lightAt(x, y, z);
    if (kind === "cat") {
      const key = { ...CAT_COATS[coat], k: ["black", -0.35] }, moves = pose === "walk" || pose === "jump";
      for (let u = -7; u <= 7; u++) if (!z) for (let v = -1; v <= 1; v++) if (Math.abs(u) + Math.abs(v) * 3 < 9) set(x, y, z, u, v, "black", 1, 1);
      if (moves) draw(x + 2, y + 2, z, CAT_STEPS[pose === "jump" ? 1 : Math.floor((at.time + at.since) * speed * 0.42) % 6], key, light, at.toLeft);
      else draw(x + 2, y + 2, z, CAT_POSES[pose], pose !== "sleep" && at.since % 4 > 3.8 ? { ...key, e: key.d } : key, light, coat === 3);
      picture.walking.push({ x, y, z });
    } else {
      const sway = pose === "walk" ? Math.round(Math.sin(time * 7) * 2) : 0;
      draw(x + 2, y + 2, z, BROOM.map((row, r) => (sway && r > 10 ? "." + row.slice(0, -1) : row)), BROOM_KEY, light, Math.sin(time * 1.1) > 0);
      if (pose === "walk") for (let n = 0; n < 4; n++) { const age = wrap(time * 1.6 + n / 4, 1); set(x, y, z, Math.round((n % 2 ? 1 : -1) * (4 + age * 7)), Math.round(-age * 5), "cream", 5 - Math.round(age * 2), 3); }
    }
  }

  // A book leaves its shelf, flies around for a while and goes back.
  const flight = life.shelves.length && sometimes(time, 23, 13, 210);
  if (flight && flight.k > 0.03 && flight.k < 0.97) {
    const { side, along, z, tag } = life.shelves[Math.floor(random(flight.turn, 211) * life.shelves.length)], away = Math.sin(Math.PI * flight.k) ** 0.6, turn = flight.k * 9;
    const [x, y] = wallSpot(side, along + Math.sin(turn) * 17 * away, 12 + away * (26 + Math.cos(turn) * 9)), up = z + 52 + away * 9 + Math.sin(time * 2.4) * 3;
    const wings = FLYING_BOOK[away < 0.25 ? 2 : Math.floor(time * 9) % 6];
    draw(x, y, up, wings, { c: [NAMES[leather(tag, 1)], 0.25], p: ["paper", 0.55], l: ["paper", 0.05], k: ["black", -0.3] }, 0.75, false, 9);
    for (let n = 0; n < 5; n++) { const age = wrap(time * 0.9 + n / 5, 1); if (age < 0.8) set(x, y, up, Math.round(Math.sin(n * 2.6 + turn) * 10), Math.round(2 + age * 18), n % 2 ? "gold" : "crystal", 7 - Math.round(age * 3), 6); }
  }

  // A raven with a letter lands on the wall. At night it is a brown owl's turn to work.
  const visit = sometimes(time, 41, 22, 212);
  if (visit) {
    const { x, y, z } = life.perch, key = { k: [day ? "black" : "brown", day ? -0.3 : -0.55], b: [day ? "black" : "brown", day ? 0.35 : 0.15], e: ["yellow", 0, 0.8], g: ["gold", 0.2] }, light = day ? 0.6 : 0.5;
    const fly = visit.k < 0.12 ? 1 - visit.k / 0.12 : visit.k > 0.9 ? (visit.k - 0.9) / 0.1 : 0, comes = visit.k < 0.5;
    if (fly) {
      const far = -fly * (x - y - left + 20), dy = -Math.sin(fly * 1.5) * 46, bird = RAVEN_FLY[Math.floor(time * 7) % 2]; // from the left edge, and back
      bird.forEach((row, r) => [...(comes ? row : [...row].reverse())].forEach((c, u) => key[c] && set(x, y, z, far + u - 7, dy + r - 8, key[c][0], Math.round((light * (1 + key[c][1])) * 7), 400)));
      if (comes) LETTER.forEach((row, r) => [...row].forEach((c, u) => set(x, y, z, far + u + 5, dy + r - 4, c === "r" ? "red" : "white", 6, 400)));
    } else {
      const hop = wrap(time, 5) < 0.25 ? 2 : 0, looksBack = wrap(time, 7) > 4.4;
      draw(x + 2, y + 2, z + hop, RAVEN_SIT, key, light, looksBack, 9);
      if (visit.k < 0.8) LETTER.forEach((row, r) => [...row].forEach((c, u) => set(x + 2, y + 2, z, u + 6, r - 3, c === "r" ? "red" : "white", 6, 9)));
    }
  }

  // Hearts, for the cat that somebody touched.
  const { petted } = picture;
  if (petted && time - petted.time < 2.4)
    for (let n = 0; n < 3; n++) {
      const age = time - petted.time - n * 0.35;
      if (age < 0 || age > 1.6) continue;
      [".#.#.", "#####", "#####", ".###.", "..#.."].forEach((row, r) => [...row].forEach((c, u) => c === "#" && set(petted.x, petted.y, petted.z, u - 2 + Math.round(Math.sin(age * 4 + n * 2) * 3) + n * 5 - 5, r - 24 - Math.round(age * 15), "red", r < 2 ? 5 : 4, 400)));
    }
}

// The closest cat to a point of the picture, if there is one that close.
function catAt(picture, sx, sy, near = 13) {
  const away = ({ x, y, z }) => Math.hypot(x - y - picture.left - sx, (x + y) / 2 - z - picture.top - 8 - sy);
  return [...picture.walking, ...picture.cats].filter((cat) => away(cat) < near).sort((a, b) => away(a) - away(b))[0];
}
