// Draws the notes as neurons inside a brain. Tags are the cells, notes are the points they reach.
// It goes inside brain.html as is, so it has no imports or exports.

const HUES = [285, 215, 350, 170, 65, 315, 130, 25, 245];
const WORLD = { width: 1000, height: 850 };
const STEM = { x: 525, y: 700 };
const AWAKE = 20; // seconds of movement after the last touch, to save battery

// Side view of a brain, front to the left. Points of a smooth closed curve.
const OUTLINE = [
  [128, 508], [58, 400], [78, 262], [178, 142], [330, 68], [500, 44], [668, 68], [812, 144], [912, 268],
  [950, 412], [922, 520], [908, 606], [842, 686], [738, 706], [652, 690], [632, 742], [652, 820], [618, 846],
  [572, 826], [548, 744], [500, 668], [388, 672], [270, 642], [196, 574],
];
// The two deep folds everybody recognizes.
const FOLDS = [
  [[186, 556], [300, 500], [420, 470], [540, 430], [640, 372]],
  [[935, 512], [850, 536], [760, 546], [680, 588], [640, 690]],
];
// The small part at the back, which has fine leaves instead of folds.
const inLeaves = (x, y) => ((x - 782) / 142) ** 2 + ((y - 628) / 82) ** 2 < 1;

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const smooth = (t) => t * t * (3 - 2 * t);
const springy = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2; // goes a little past 1 and comes back

// Same number for the same input, so the drawing doesn't change between visits.
function random(seed) {
  const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

function curve(points, closed, steps = 14) {
  const at = (i) => (closed ? points[(i + points.length) % points.length] : points[clamp(i, 0, points.length - 1)]);
  const out = [];
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([0, 1].map((k) =>
        0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
    }
  }
  return out;
}

const SHAPE = curve(OUTLINE, true);

// How far each spot is from the edge: positive inside, negative outside. Read with `depth`.
const CELL = 10;
const COLS = WORLD.width / CELL + 1;
const ROWS = WORLD.height / CELL + 1;
const depthMap = new Float32Array(COLS * ROWS);
for (let row = 0; row < ROWS; row++) {
  for (let col = 0; col < COLS; col++) {
    const x = col * CELL, y = row * CELL;
    let inside = false, near = Infinity;
    for (let i = 0, j = SHAPE.length - 1; i < SHAPE.length; j = i++) {
      const [ax, ay] = SHAPE[i], [bx, by] = SHAPE[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const along = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
      near = Math.min(near, (mix(ax, bx, along) - x) ** 2 + (mix(ay, by, along) - y) ** 2);
    }
    depthMap[row * COLS + col] = (inside ? 1 : -1) * Math.sqrt(near);
  }
}
function depth(x, y) {
  const cx = clamp(x / CELL, 0, COLS - 1.001), cy = clamp(y / CELL, 0, ROWS - 1.001);
  const i = Math.floor(cy) * COLS + Math.floor(cx);
  const tx = cx % 1, ty = cy % 1;
  return mix(mix(depthMap[i], depthMap[i + 1], tx), mix(depthMap[i + COLS], depthMap[i + COLS + 1], tx), ty);
}

function newCanvas(width, height) {
  return Object.assign(document.createElement("canvas"), { width, height });
}

// ---------- The tissue: the folds grow from noise, by blurring and sharpening it a few times ----------

function growFolds(width, height, scale) {
  let field = new Float32Array(width * height);
  for (let i = 0; i < field.length; i++) field[i] = random(i) - 0.5;
  const line = new Float32Array(Math.max(width, height));

  function blur(source, radius) {
    const out = Float32Array.from(source);
    const pass = (count, length, start, step) => {
      for (let n = 0; n < count; n++) {
        const base = start(n);
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += out[base + clamp(i, 0, length - 1) * step];
        for (let i = 0; i < length; i++) {
          line[i] = sum / (2 * radius + 1);
          sum += out[base + Math.min(i + radius + 1, length - 1) * step] - out[base + Math.max(i - radius, 0) * step];
        }
        for (let i = 0; i < length; i++) out[base + i * step] = line[i];
      }
    };
    for (let twice = 0; twice < 2; twice++) {
      pass(height, width, (n) => n * width, 1);
      pass(width, height, (n) => n, width);
    }
    return out;
  }

  const folds = FOLDS.map((points) => curve(points, false));
  for (let round = 0; round < 14; round++) {
    const fine = blur(field, 2), coarse = blur(field, 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        field[i] = clamp((fine[i] - coarse[i]) * 9, -1, 1);
        // The rim is always a ridge, so the folds run along it.
        const edge = depth(x * scale, y * scale);
        if (edge < 14) field[i] = edge > 0 ? 1 : -1;
      }
    }
    for (const fold of folds) {
      for (const [fx, fy] of fold) {
        const cx = Math.round(fx / scale), cy = Math.round(fy / scale);
        for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) field[y * width + x] = -1;
      }
    }
  }
  for (let i = 0; i < field.length; i++) {
    const x = (i % width) * scale, y = Math.floor(i / width) * scale;
    if (inLeaves(x, y) && depth(x, y) > 14) field[i] = Math.sin(Math.hypot(x - 640, (y - 520) * 1.25) / 5.2) * 0.8;
  }
  return blur(field, 1);
}

let folds = null;

function drawTissue(dark) {
  const scale = 4;
  const width = Math.ceil(WORLD.width / scale), height = Math.ceil(WORLD.height / scale);
  folds ??= growFolds(width, height, scale);
  const canvas = newCanvas(width, height);
  const context = canvas.getContext("2d");
  const image = context.createImageData(width, height);
  const [low, high, shine] = dark
    ? [[26, 18, 48], [74, 48, 104], [168, 122, 210]]
    : [[226, 178, 186], [250, 224, 222], [255, 250, 246]];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const inside = clamp(depth(x * scale, y * scale) / 9 + 0.5, 0, 1);
      if (!inside) continue;
      // Light comes from the top left, both on each fold and on the whole brain.
      const slope = (folds[i + 1] - folds[i - 1]) + (folds[i + width] - folds[i - width]);
      const ball = clamp(1.15 - Math.hypot(x * scale - 400, y * scale - 260) / 760, 0.3, 1);
      const lit = clamp((folds[i] * 0.5 + 0.5) * ball, 0, 1);
      const glint = clamp(slope * 0.55, 0, 1) * ball * (dark ? 0.4 : 0.75);
      for (let c = 0; c < 3; c++) image.data[i * 4 + c] = mix(mix(low[c], high[c], lit), shine[c], glint);
      image.data[i * 4 + 3] = 255 * inside * (dark ? 0.85 : 0.8);
    }
  }
  context.putImageData(image, 0, 0);
  // Twice the size, so the rim is a clean line.
  const large = newCanvas(WORLD.width, WORLD.height);
  const over = large.getContext("2d");
  over.imageSmoothingQuality = "high";
  over.drawImage(canvas, 0, 0, width * scale, height * scale);
  over.beginPath();
  for (const [x, y] of SHAPE) over.lineTo(x, y);
  over.closePath();
  over.lineWidth = 2.5;
  over.strokeStyle = dark ? "rgb(186 150 235 / .38)" : "rgb(196 120 138 / .55)";
  over.stroke();
  return large;
}

// ---------- Small pictures, painted once and stamped many times ----------

const color = (hue, light, alpha = 1, strength = 0.15) => `oklch(${light} ${strength} ${hue} / ${alpha})`;

function paintGlow(hue, dark) {
  const canvas = newCanvas(64, 64);
  const context = canvas.getContext("2d");
  const fill = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  const light = dark ? 0.72 : 0.68;
  fill.addColorStop(0, color(hue, light, 0.75));
  fill.addColorStop(0.35, color(hue, light, 0.26));
  fill.addColorStop(1, color(hue, light, 0));
  context.fillStyle = fill;
  context.fillRect(0, 0, 64, 64);
  return canvas;
}

const ARMS = 1.9; // the picture is this many times bigger than the cell, to fit its short arms

function paintCell(hue, dark, variant) {
  const size = 160, middle = size / 2;
  const canvas = newCanvas(size * ARMS, size * ARMS);
  const context = canvas.getContext("2d");
  context.translate(middle * (ARMS - 1), middle * (ARMS - 1));
  context.fillStyle = color(hue, dark ? 0.62 : 0.58, 0.55, 0.15);
  for (let arm = 0; arm < 7; arm++) {
    const angle = arm * 0.9 + variant * 0.7 + random(arm + variant * 10) * 0.4;
    const long = middle * mix(1.35, 1.88, random(arm * 3 + variant));
    const turn = angle + (random(arm + variant * 20) - 0.5) * 0.7;
    const at = (a, r) => [middle + Math.cos(a) * r, middle + Math.sin(a) * r];
    context.beginPath();
    context.moveTo(...at(angle - 0.24, middle * 0.8));
    context.quadraticCurveTo(...at(angle - 0.03, middle * 1.15), ...at(turn, long));
    context.quadraticCurveTo(...at(angle + 0.05, middle * 1.15), ...at(angle + 0.24, middle * 0.8));
    context.fill();
  }
  context.beginPath();
  for (let i = 0; i <= 90; i++) {
    const angle = (i / 90) * Math.PI * 2;
    const reach = (middle - 4) * (0.9 + 0.06 * Math.sin(angle * 3 + variant * 2) + 0.04 * Math.sin(angle * 5 + variant));
    context.lineTo(middle + Math.cos(angle) * reach, middle + Math.sin(angle) * reach);
  }
  const fill = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
  fill.addColorStop(0, color(hue, dark ? 0.8 : 0.72));
  fill.addColorStop(0.55, color(hue, dark ? 0.68 : 0.62, 1, 0.17));
  fill.addColorStop(1, color(hue, dark ? 0.5 : 0.48, 1, 0.16));
  context.fillStyle = fill;
  context.fill();
  context.strokeStyle = color(hue, dark ? 0.86 : 0.8, 0.7, 0.1);
  context.lineWidth = 4;
  context.stroke();
  const core = context.createRadialGradient(middle - 6, middle - 8, 0, middle, middle, 34);
  core.addColorStop(0, color(hue, dark ? 0.99 : 0.97, 1, 0.03));
  core.addColorStop(0.55, color(hue, dark ? 0.94 : 0.9, 0.95, 0.07));
  core.addColorStop(1, color(hue, dark ? 0.8 : 0.72, 0));
  context.fillStyle = core;
  context.fillRect(0, 0, size, size);
  return canvas;
}

// ---------- The brain itself ----------

function createBrain(canvas, { onTag, onNote, onHover, still }) {
  const context = canvas.getContext("2d");
  let width = 1, height = 1, dark = false, fullscreen = false;
  let notes = [], tags = [], links = [], pulses = [];
  let spacing = 40, heat = 0;
  let tissue, stamps = new Map();
  let picked = new Set(), dim = 0, hovered = null, marked = null;
  let camera = { x: 500, y: 425, zoom: 1 }, aim = { ...camera };
  let clock = 0, last = 0, born = 0, awakeUntil = 0, life = 0, drift = 0, frame = 0, visible = true, picture = null;

  const fitZoom = () => Math.min(width / (WORLD.width - 20), height / (WORLD.height - 20));
  const stamp = (key, paint) => stamps.get(key) ?? stamps.set(key, paint()).get(key);

  // ----- Data -----

  function setNotes(list) {
    const byName = new Map();
    notes = list.map((note, i) => ({ note, tags: [], vx: 0, vy: 0, turn: random(i + 1) }));
    for (const item of notes) {
      for (const name of item.note.tags) {
        if (!byName.has(name)) byName.set(name, { name, notes: [], vx: 0, vy: 0, flash: 0, isTag: true });
        const tag = byName.get(name);
        tag.notes.push(item);
        item.tags.push(tag);
      }
    }
    tags = [...byName.values()].sort((a, b) => b.notes.length - a.notes.length || a.name.localeCompare(b.name));
    spacing = clamp(Math.sqrt(330000 / notes.length), 12, 58);
    const biggest = tags[0]?.notes.length ?? 1;
    const crowd = clamp(Math.sqrt(14 / tags.length), 0.35, 1);
    tags.forEach((tag, i) => {
      tag.r = (20 + 34 * Math.sqrt(tag.notes.length / biggest)) * crowd;
      tag.hue = HUES[i % HUES.length];
      tag.variant = i % 5;
      tag.turn = random(i + 500);
      const angle = i * 2.4, reach = 62 * Math.sqrt(i) * crowd;
      tag.x = 500 + Math.cos(angle) * reach * 1.25;
      tag.y = 350 + Math.sin(angle) * reach * 0.85;
    });
    links = [];
    notes.forEach((item, i) => {
      // A note takes the color of its biggest tag.
      item.home = tags.find((tag) => item.tags.includes(tag));
      item.r = clamp(spacing * 0.17, 3.2, 7);
      const angle = i * 2.4;
      item.x = item.tags.reduce((sum, tag) => sum + tag.x, 0) / item.tags.length + Math.cos(angle) * 40;
      item.y = item.tags.reduce((sum, tag) => sum + tag.y, 0) / item.tags.length + Math.sin(angle) * 40;
      item.home.own = (item.home.own ?? 0) + 1;
      for (const tag of item.tags) links.push({ item, tag, bend: (random(links.length + 9) - 0.5) * 0.5 });
    });
    for (const tag of tags) {
      tag.links = links.filter((link) => link.tag === tag);
      tag.space = tag.r + 16 + spacing * 0.32 * Math.sqrt(tag.own ?? 0);
    }

    heat = 1;
    const started = performance.now();
    while (heat > 0.05 && (still || performance.now() - started < 350)) step();
    born = 0;
    camera = { x: 500, y: 425, zoom: fitZoom() };
    aim = { ...camera };
    wake();
  }

  // ----- Physics -----

  function step() {
    heat *= 0.982;
    const reach = 1.5 * Math.sqrt(560000 / tags.length); // tags share the whole brain
    for (let i = 0; i < tags.length; i++) {
      for (let j = i + 1; j < tags.length; j++) {
        const a = tags[i], b = tags[j];
        const dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy);
        const room = a.space + b.space;
        const push = (Math.max(0, 1 - d / reach) * 9 * heat + Math.max(0, room - d) * 0.12) / d;
        a.vx -= dx * push; a.vy -= dy * push; b.vx += dx * push; b.vy += dy * push;
      }
    }
    for (const { item, tag } of links) {
      const dx = tag.x - item.x, dy = tag.y - item.y, d = Math.hypot(dx, dy) || 1;
      const pull = ((d - tag.r - spacing * 1.1) / d) * 0.09 * Math.max(heat, 0.15);
      item.vx += dx * pull; item.vy += dy * pull;
      const back = pull / (tag.notes.length * 0.6 + 2);
      tag.vx -= dx * back; tag.vy -= dy * back;
    }
    for (const node of tags) move(node, node.r * 0.9 + 14);
    for (const node of notes) {
      move(node, 16);
      for (const tag of tags) {
        const dx = node.x - tag.x, dy = node.y - tag.y, d = Math.hypot(dx, dy) || 1, room = tag.r + node.r + 5;
        if (d < room && node !== held) { node.x += (dx / d) * (room - d); node.y += (dy / d) * (room - d); }
      }
    }
    spread();
  }

  function move(node, margin) {
    if (node === held) { node.vx = node.vy = 0; return; }
    node.vx *= 0.8; node.vy *= 0.8;
    node.x += clamp(node.vx, -30, 30); node.y += clamp(node.vy, -30, 30);
    const edge = depth(node.x, node.y);
    if (edge < margin) {
      // Uphill on the depth map is the way back in. Far outside there is no slope, so head for the middle.
      let gx = depth(node.x + 12, node.y) - depth(node.x - 12, node.y);
      let gy = depth(node.x, node.y + 12) - depth(node.x, node.y - 12);
      if (Math.hypot(gx, gy) < 4) [gx, gy] = [500 - node.x, 350 - node.y];
      const d = Math.hypot(gx, gy) || 1, push = (margin - edge) * 0.6;
      node.x += (gx / d) * push; node.y += (gy / d) * push;
      node.vx *= 0.5; node.vy *= 0.5;
    }
  }

  // Notes keep their distance. Each one only looks at the squares around it, so a thousand stay fast.
  function spread() {
    const squares = new Map();
    for (const node of notes) {
      const col = Math.floor(node.x / spacing), row = Math.floor(node.y / spacing);
      for (let c = col - 1; c <= col + 1; c++) {
        for (let r = row - 1; r <= row + 1; r++) {
          for (const other of squares.get(c * 1000 + r) ?? []) {
            const dx = node.x - other.x || 0.1, dy = node.y - other.y || 0.1, d = Math.hypot(dx, dy);
            if (d >= spacing) continue;
            const push = ((spacing - d) / d) * 0.32;
            if (node !== held) { node.x += dx * push; node.y += dy * push; }
            if (other !== held) { other.x -= dx * push; other.y -= dy * push; }
          }
        }
      }
      const key = col * 1000 + row;
      if (squares.has(key)) squares.get(key).push(node);
      else squares.set(key, [node]);
    }
  }

  // ----- Drawing -----

  const toScreen = (x, y) => [width / 2 + (x - camera.x) * camera.zoom, height / 2 + (y - camera.y) * camera.zoom];
  const toWorld = (x, y) => [(x - width / 2) / camera.zoom + camera.x, (y - height / 2) / camera.zoom + camera.y];
  const isOn = (node) => !picked.size || (node.isTag ? picked.has(node.name) : node.tags.some((tag) => picked.has(tag.name)));
  const strength = (node) => (isOn(node) ? 1 : mix(1, 0.1, dim));

  // Cells grow first, from the stem up. Then the notes shoot out of them.
  function grown(node) {
    if (still) return 1;
    if (node.isTag) return clamp((born - Math.hypot(node.x - STEM.x, node.y - STEM.y) / 900) / 0.7, 0, 1);
    return clamp((born - 0.45 - Math.hypot(node.home.x - STEM.x, node.home.y - STEM.y) / 900 - node.turn * 0.3) / 0.8, 0, 1);
  }

  const crowded = () => notes.length > 300;

  function place(node) {
    const x = node.x + Math.sin(clock * 0.7 + node.turn * 40) * drift * 3, y = node.y + Math.cos(clock * 0.6 + node.turn * 70) * drift * 3;
    node.size = springy(node.isTag ? grown(node) : smooth(grown(node)));
    [node.sx, node.sy] = node.isTag ? toScreen(x, y) : [0, 1].map((k) => mix([node.home.sx, node.home.sy][k], toScreen(x, y)[k], node.size));
  }

  function bendPoint({ item, tag, bend }) {
    return [(item.sx + tag.sx) / 2 + (item.sy - tag.sy) * bend, (item.sy + tag.sy) / 2 - (item.sx - tag.sx) * bend];
  }

  // With many notes, a brain at rest is a picture with the pulses on top. That is what saves the battery.
  function draw(resting) {
    const ratio = canvas.width / width;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.clearRect(0, 0, width, height);
    if (!resting) picture = null;
    if (picture) context.drawImage(picture, 0, 0, width, height);
    else drawScene();
    if (resting && !picture) {
      picture = newCanvas(canvas.width, canvas.height);
      picture.getContext("2d").drawImage(canvas, 0, 0);
    }
    if (dark) context.globalCompositeOperation = "lighter";
    for (const tag of tags) if (tag.flash > 0.02) drawStamp(glow(tag.hue), tag.sx, tag.sy, tag.r * 3.6 * camera.zoom, tag.flash * strength(tag) * 0.7);
    drawPulses();
    context.globalCompositeOperation = "source-over";
  }

  function drawScene() {
    const appear = still ? 1 : smooth(clamp(born / 0.9, 0, 1));
    const [left, top] = toScreen(0, 0);
    tissue ??= drawTissue(dark);
    context.globalAlpha = appear * mix(1, 0.6, dim);
    context.imageSmoothingQuality = "high";
    context.drawImage(tissue, left, top, WORLD.width * camera.zoom, WORLD.height * camera.zoom);

    for (const tag of tags) place(tag);
    for (const item of notes) place(item);
    const zoom = camera.zoom;

    // Links: a thin line all the way, and a root that is thick at the cell. One stroke and one fill per tag.
    const busy = clamp(20 / Math.sqrt(links.length), 0.35, 1);
    for (const tag of tags) {
      const alpha = appear * mix(1, picked.has(tag.name) ? 1.15 : 0.07, dim);
      const root = tag.r * zoom * tag.size * clamp(1.5 / Math.sqrt(tag.links.length), 0.09, 0.5);
      context.strokeStyle = context.fillStyle = color(tag.hue, dark ? 0.72 : 0.56, 1, 0.14);
      context.lineWidth = clamp(2 * zoom, 0.6, 2.2);
      const roots = new Path2D();
      context.beginPath();
      for (const link of tag.links) {
        const [bx, by] = bendPoint(link);
        context.moveTo(tag.sx, tag.sy);
        context.quadraticCurveTo(bx, by, link.item.sx, link.item.sy);
        // The first 60% of the same curve, as a wedge.
        const cx = mix(tag.sx, bx, 0.6), cy = mix(tag.sy, by, 0.6);
        const ex = mix(cx, mix(bx, link.item.sx, 0.6), 0.6), ey = mix(cy, mix(by, link.item.sy, 0.6), 0.6);
        const d = Math.hypot(cx - tag.sx, cy - tag.sy) || 1;
        const nx = (-(cy - tag.sy) / d) * root, ny = ((cx - tag.sx) / d) * root;
        roots.moveTo(tag.sx + nx, tag.sy + ny);
        roots.quadraticCurveTo(cx + nx * 0.25, cy + ny * 0.25, ex, ey);
        roots.quadraticCurveTo(cx - nx * 0.25, cy - ny * 0.25, tag.sx - nx, tag.sy - ny);
      }
      context.globalAlpha = clamp(alpha * mix(0.7, 0.9, dim) * busy, 0, 1);
      context.stroke();
      context.globalAlpha = clamp(alpha * 0.8, 0, 1);
      context.fill(roots);
    }

    if (dark) context.globalCompositeOperation = "lighter";
    for (const tag of tags) {
      const beat = 1 + Math.sin(clock * 1.6 + tag.turn * 9) * 0.05 * drift;
      drawStamp(glow(tag.hue), tag.sx, tag.sy, tag.r * 3.1 * zoom * tag.size * beat, strength(tag) * (dark ? 0.6 : 0.4));
    }
    const dot = (item) => Math.max(item.r * zoom, 1.7);
    if (!crowded()) for (const item of notes) drawStamp(glow(item.home.hue), item.sx, item.sy, dot(item) * 3.4, strength(item) * item.size * (dark ? 0.7 : 0.4) * busy);
    context.globalCompositeOperation = "source-over";

    for (const item of notes) {
      const big = item === hovered ? 1.8 : 1;
      context.globalAlpha = strength(item) * clamp(item.size, 0, 1);
      context.fillStyle = color(item.home.hue, dark ? 0.88 : 0.52, 1, dark ? 0.09 : 0.17);
      context.beginPath();
      context.arc(item.sx, item.sy, dot(item) * big, 0, 7);
      context.fill();
    }
    for (const tag of tags) {
      const size = tag.r * zoom * tag.size;
      const cell = stamp(`cell ${tag.hue} ${tag.variant}`, () => paintCell(tag.hue, dark, tag.variant));
      drawStamp(cell, tag.sx, tag.sy, size * ARMS, strength(tag));
      if (tag !== marked && !(picked.has(tag.name) && dim > 0.5) && tag !== hovered) continue;
      context.globalAlpha = 1;
      context.strokeStyle = dark ? "#fff" : "#2b1a33";
      context.lineWidth = 2;
      context.beginPath();
      context.arc(tag.sx, tag.sy, size * 1.12, 0, 7);
      context.stroke();
    }
    drawLabels();
  }

  const glow = (hue) => stamp(`glow ${hue}`, () => paintGlow(hue, dark));

  function drawStamp(image, x, y, radius, alpha) {
    if (radius <= 0 || x + radius < 0 || y + radius < 0 || x - radius > width || y - radius > height) return;
    context.globalAlpha = clamp(alpha, 0, 1);
    context.drawImage(image, x - radius, y - radius, radius * 2, radius * 2);
  }

  // Bigger tags get their label first. The ones that don't fit show up when you zoom in.
  function drawLabels() {
    const boxes = [];
    context.textAlign = "center";
    context.lineJoin = "round";
    const order = [...tags].sort((a, b) => (b === hovered || b === marked || (picked.size && isOn(b))) - (a === hovered || a === marked || (picked.size && isOn(a))));
    for (const tag of order) {
      const size = clamp(tag.r * camera.zoom * 0.5, 11, 15);
      context.font = `600 ${size}px ${font}`;
      const half = context.measureText(tag.name).width / 2;
      const x = clamp(tag.sx, half + 6, width - half - 6), y = tag.sy + tag.r * camera.zoom + size + 1;
      const box = [x - half - 3, y - size, x + half + 3, y + 4];
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      boxes.push(box);
      context.globalAlpha = clamp(tag.size, 0, 1) * (isOn(tag) || tag === hovered ? 1 : mix(1, 0.16, dim));
      context.strokeStyle = dark ? "rgb(18 12 34 / .8)" : "rgb(255 248 246 / .85)";
      context.lineWidth = 3.5;
      context.strokeText(tag.name, x, y);
      context.fillStyle = dark ? "#f6f1ff" : "#2b1a33";
      context.fillText(tag.name, x, y);
    }
  }
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";

  // ----- Pulses of light. When one reaches a cell, the cell lights up and sends another -----

  function send(link, out, delay = 0) {
    pulses.push({ link, out, at: -delay, speed: 0.75 + Math.random() * 0.5 });
  }

  function drawPulses() {
    for (const pulse of pulses) {
      if (pulse.at < 0) continue;
      const { link, out } = pulse;
      const [bx, by] = bendPoint(link);
      for (let tail = 0; tail < 6; tail++) {
        const at = pulse.at - tail * 0.035;
        if (at < 0 || at > 1) continue;
        const t = smooth(out ? at : 1 - at), s = 1 - t;
        const x = s * s * link.tag.sx + 2 * s * t * bx + t * t * link.item.sx;
        const y = s * s * link.tag.sy + 2 * s * t * by + t * t * link.item.sy;
        const size = clamp(13 * camera.zoom, 4, 11) * (1 - tail * 0.12);
        drawStamp(glow(link.tag.hue), x, y, size, (1 - tail / 6) * life * Math.min(strength(link.tag), strength(link.item)) * 1.2);
        if (!tail && Math.hypot(x - link.tag.sx, y - link.tag.sy) > link.tag.r * camera.zoom) {
          context.fillStyle = dark ? "#fff" : color(link.tag.hue, 0.45, 1, 0.2);
          context.globalAlpha = life * Math.min(strength(link.tag), strength(link.item));
          context.beginPath();
          context.arc(x, y, size * 0.24, 0, 7);
          context.fill();
        }
      }
    }
  }

  function think(seconds) {
    const active = links.filter((link) => !picked.size || picked.has(link.tag.name));
    const goal = clamp(active.length / 6, 1, 16);
    if (born > 1.8 && active.length && pulses.length < goal && Math.random() < seconds * goal * 1.2) {
      send(active[Math.floor(Math.random() * active.length)], false);
    }
    for (const pulse of pulses) {
      pulse.at += seconds * pulse.speed;
      if (pulse.at < 1 || pulse.out) continue;
      const { tag, item } = pulse.link;
      tag.flash = 1;
      const next = tag.links[Math.floor(Math.random() * tag.links.length)];
      if (next.item !== item && Math.random() < 0.7) send(next, true);
    }
    pulses = pulses.filter((pulse) => pulse.at < 1.2);
    for (const tag of tags) tag.flash *= Math.exp(-seconds * 3.5);
  }

  // ----- The loop. It stops when nothing moves, when nobody touches it for a while, and off screen -----

  // The mouse and the keyboard change how a node looks without moving anything.
  let look = "";
  function sameLook() {
    const before = look;
    look = [hovered?.name, hovered?.note?.id, marked?.name].join();
    return look === before;
  }

  function wake() {
    awakeUntil = clock + AWAKE;
    if (!frame && visible) { last = 0; frame = requestAnimationFrame(loop); }
  }

  function loop(now) {
    frame = 0;
    const seconds = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    // Idle movement is slow, so half the frames are enough.
    const calm = heat < 0.02 && !fingers.size && born > 3 && Math.abs(aim.zoom - camera.zoom) < 0.001;
    if (calm && last && now - last < 30) { frame = requestAnimationFrame(loop); return; }
    last = now;
    clock += seconds;
    born += seconds;

    if (heat > 0.02) step();
    const awake = clock < awakeUntil;
    life = clamp(life + (awake ? seconds : -seconds) * 0.8, 0, 1);
    drift = still || crowded() ? 0 : life;
    if (!still) think(seconds);
    const ease = still ? 1 : 1 - Math.exp(-seconds * 6);
    for (const key of ["x", "y", "zoom"]) camera[key] = mix(camera[key], aim[key], ease);
    dim = mix(dim, picked.size ? 1 : 0, ease);
    const moving = heat > 0.02 || Math.abs(aim.zoom - camera.zoom) > 0.0005 || Math.abs(aim.x - camera.x) + Math.abs(aim.y - camera.y) > 0.3 ||
      Math.abs(dim - (picked.size ? 1 : 0)) > 0.01 || (!still && born < 3);
    draw(crowded() && !moving && sameLook());
    if (visible && (moving || (!still && life > 0))) frame = requestAnimationFrame(loop);
  }

  // ----- Fingers and mouse -----

  const fingers = new Map();
  let held = null, dragged = false, start = null;

  function find(x, y) {
    const tag = tags.find((t) => Math.hypot(t.sx - x, t.sy - y) <= Math.max(t.r * camera.zoom * 1.15, 14));
    if (tag) return tag;
    let best = null, near = 16;
    for (const item of notes) {
      if (!isOn(item)) continue;
      const d = Math.hypot(item.sx - x, item.sy - y);
      if (d < near) { best = item; near = d; }
    }
    return best;
  }

  const spot = (event) => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };

  function zoomAt(x, y, factor) {
    const zoom = clamp(aim.zoom * factor, fitZoom(), fitZoom() * 6);
    const [wx, wy] = toWorld(x, y);
    aim = camera = { zoom, x: wx - (x - width / 2) / zoom, y: wy - (y - height / 2) / zoom };
    keepInside();
  }

  function keepInside() {
    const free = clamp((aim.zoom / fitZoom() - 1) * 2, 0, 1); // no zoom, nowhere to go
    aim = { ...aim, x: clamp(aim.x, 500 - 500 * free, 500 + 500 * free), y: clamp(aim.y, 425 - 425 * free, 425 + 425 * free) };
    camera = { ...aim };
  }

  canvas.onpointerdown = (event) => {
    const [x, y] = spot(event);
    fingers.set(event.pointerId, [x, y]);
    canvas.setPointerCapture?.(event.pointerId);
    if (fingers.size === 1) { start = { x, y, node: find(x, y) }; dragged = false; }
    else { held = null; dragged = true; }
    wake();
  };

  canvas.onpointermove = (event) => {
    const [x, y] = spot(event);
    const before = fingers.get(event.pointerId);
    if (!before) {
      if (event.pointerType === "mouse") hover(find(x, y));
      wake();
      return;
    }
    if (fingers.size === 2) {
      const [other] = [...fingers].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
      const gap = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by) || 1;
      zoomAt((x + other[0]) / 2, (y + other[1]) / 2, gap([x, y], other) / gap(before, other));
    } else if (dragged || Math.hypot(x - start.x, y - start.y) > 6) {
      if (!dragged) { dragged = true; held = start.node; }
      if (held) {
        [held.x, held.y] = toWorld(x, y);
        heat = Math.max(heat, 0.35);
      } else {
        aim.x -= (x - before[0]) / camera.zoom;
        aim.y -= (y - before[1]) / camera.zoom;
        keepInside();
      }
    }
    fingers.set(event.pointerId, [x, y]);
    wake();
  };

  canvas.onpointerup = (event) => {
    if (fingers.size === 1 && !dragged && start) {
      const { node } = start;
      if (node?.isTag) onTag(node.name);
      else if (node) onNote(node.note);
      else onTag(null);
    }
    canvas.onpointercancel(event);
  };
  canvas.onpointercancel = (event) => {
    fingers.delete(event.pointerId);
    if (!fingers.size) held = null;
  };
  canvas.onpointerleave = () => { if (!fingers.size) hover(null); };

  // On a phone, a finger on a cell drags the cell. Anywhere else it still scrolls the chat.
  canvas.addEventListener("touchstart", (event) => {
    const box = canvas.getBoundingClientRect(), touch = event.touches[0];
    if (event.touches.length > 1 || find(touch.clientX - box.left, touch.clientY - box.top)?.isTag) event.preventDefault();
  }, { passive: false });

  canvas.addEventListener("wheel", (event) => {
    // A plain scroll belongs to the chat. Pinching a trackpad arrives as a scroll with ctrl.
    if (!event.ctrlKey && !fullscreen) return;
    event.preventDefault();
    zoomAt(...spot(event), Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)));
    wake();
  }, { passive: false });

  function hover(node) {
    if (node === hovered) return;
    hovered = node;
    canvas.style.cursor = node ? "pointer" : "grab";
    onHover(node?.isTag ? null : node?.note ?? null);
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(canvas);

  return {
    setNotes,
    get tags() { return tags; },

    resize(newWidth, newHeight, isFullscreen) {
      width = newWidth; height = newHeight; fullscreen = isFullscreen;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      // Up and down belongs to the chat, unless the brain has the whole screen.
      canvas.style.touchAction = fullscreen ? "none" : "pan-y";
      this.pick([...picked]);
      camera = { ...aim };
      if (notes.length) draw();
      wake();
    },

    setTheme(isDark) {
      if (tissue && dark === isDark) return;
      dark = isDark;
      tissue = picture = null;
      stamps = new Map();
      wake();
    },

    // Lights up some tags and moves closer to them. With none, goes back to the whole brain.
    pick(names) {
      const changed = [...picked].join() !== names.join();
      picked = new Set(names);
      const shown = [...tags, ...notes].filter((node) => picked.size && isOn(node));
      aim = { x: 500, y: 425, zoom: fitZoom() };
      if (shown.length) {
        const xs = shown.map((node) => node.x), ys = shown.map((node) => node.y);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        aim.zoom = clamp(Math.min(width / (x1 - x0 + 190), height / (y1 - y0 + 190)), fitZoom(), fitZoom() * 2.4);
        aim.x = (x0 + x1) / 2;
        aim.y = (y0 + y1) / 2;
      }
      if (changed && !still) {
        pulses = [];
        for (const tag of tags) if (picked.has(tag.name)) {
          tag.flash = 1;
          tag.links.slice(0, 40).forEach((link, i) => send(link, true, i * 0.03));
        }
      }
      wake();
    },

    mark(name) {
      marked = tags.find((tag) => tag.name === name) ?? null;
      wake();
    },
  };
}
