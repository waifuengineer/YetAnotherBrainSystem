// Draws the notes as a graph. Tags are circles, bigger with more notes. Notes are the dots around them.
// Tags that share many notes form a neighborhood: one color, with empty space around it.
// It goes inside brain.html as is, so it has no imports or exports.

const HUES = [255, 45, 155, 325, 85, 205, 15, 290, 120];
const SPACING = 15; // between notes
const GAP = 34; // between neighborhoods
const AWAKE = 20; // seconds of movement after the last touch, to save battery

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, low, high) => Math.max(low, Math.min(high, x));
const sum = (numbers) => [...numbers].reduce((a, b) => a + b, 0);

// Same number for the same input, so the drawing doesn't change between visits.
function random(seed) {
  const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
}

// Splits a graph in groups that are more connected inside than outside (the Louvain method).
// rows[i] is a Map of neighbor => weight. Returns the group of each i.
function findGroups(rows) {
  let result = rows.map((_, i) => i);
  while (true) {
    const degree = rows.map((row) => sum(row.values()));
    const total = sum(degree);
    const group = rows.map((_, i) => i);
    const size = [...degree];
    let moved = false;
    for (let round = 0, again = true; again && round < 20; round++) {
      again = false;
      rows.forEach((row, i) => {
        const pull = new Map([[group[i], 0]]);
        for (const [j, weight] of row) if (j !== i) pull.set(group[j], (pull.get(group[j]) ?? 0) + weight);
        size[group[i]] -= degree[i];
        const gain = (g) => pull.get(g) - (size[g] * degree[i]) / total;
        let best = group[i];
        for (const g of pull.keys()) if (gain(g) > gain(best) + 1e-9) best = g;
        size[best] += degree[i];
        if (best !== group[i]) { group[i] = best; again = moved = true; }
      });
    }
    if (!moved) return result;
    // Each group becomes one node, and we try again.
    const names = [...new Set(group)];
    const index = group.map((g) => names.indexOf(g));
    const next = names.map(() => new Map());
    rows.forEach((row, i) => {
      for (const [j, weight] of row) next[index[i]].set(index[j], (next[index[i]].get(index[j]) ?? 0) + weight);
    });
    result = result.map((i) => index[i]);
    rows = next;
  }
}

function createGraph(canvas, { onTag, onNote, onHover, still }) {
  const context = canvas.getContext("2d");
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  let width = 1, height = 1, dark = false, fullscreen = false;
  let notes = [], tags = [], groups = [];
  let picked = new Set(), dim = 0, hovered = null, marked = null;
  let camera = { x: 0, y: 0, zoom: 1 }, aim = { ...camera }, moved = false;
  let heat = 0, clock = 0, born = 0, last = 0, awakeUntil = 0, drift = 0, frame = 0, visible = true;

  // ----- Data -----

  function setNotes(list) {
    const byName = new Map();
    notes = list.map((note, i) => ({ note, r: 2.8, turn: random(i + 1), vx: 0, vy: 0 }));
    for (const item of notes) {
      item.tags = item.note.tags.map((name) => {
        if (!byName.has(name)) byName.set(name, { name, isTag: true, notes: [], vx: 0, vy: 0 });
        return byName.get(name);
      });
      for (const tag of item.tags) tag.notes.push(item);
    }
    tags = [...byName.values()].sort((a, b) => b.notes.length - a.notes.length || a.name.localeCompare(b.name));
    tags.forEach((tag, i) => {
      tag.r = Math.max(5.5 * Math.sqrt(tag.notes.length), 7); // the area grows with the notes
      tag.turn = random(i + 500);
    });

    const position = new Map(tags.map((tag, i) => [tag, i]));
    const shared = tags.map(() => new Map());
    for (const { tags: own } of notes) {
      for (const a of own) for (const b of own) {
        if (a !== b) shared[position.get(a)].set(position.get(b), (shared[position.get(a)].get(position.get(b)) ?? 0) + 1);
      }
    }
    const found = findGroups(shared);
    groups = [...new Set(found)].map((id, i) => ({
      tags: tags.filter((_, t) => found[t] === id),
      notes: [],
      hue: HUES[i % HUES.length],
      x: Math.cos(i * 2.4) * 160 * Math.sqrt(i),
      y: Math.sin(i * 2.4) * 160 * Math.sqrt(i),
    }));
    for (const group of groups) {
      group.tags.forEach((tag, i) => {
        tag.group = group;
        tag.x = group.x + Math.cos(i * 2.4) * 40 * Math.sqrt(i);
        tag.y = group.y + Math.sin(i * 2.4) * 40 * Math.sqrt(i);
      });
    }
    notes.forEach((item, i) => {
      // A note lives where most of its tags are.
      const count = (tag) => item.tags.filter((other) => other.group === tag.group).length;
      item.group = item.tags.reduce((best, tag) => (count(tag) > count(best) ? tag : best)).group;
      item.group.notes.push(item);
      item.near = item.tags.filter((tag) => tag.group === item.group);
      item.x = sum(item.near.map((tag) => tag.x)) / item.near.length + Math.cos(i * 2.4) * 30;
      item.y = sum(item.near.map((tag) => tag.y)) / item.near.length + Math.sin(i * 2.4) * 30;
    });
    for (const tag of tags) {
      // Room for the circle and its part of the notes.
      const part = sum(tag.notes.map((item) => (item.group === tag.group ? 1 / item.near.length : 0)));
      tag.space = Math.sqrt(tag.r ** 2 + part * SPACING ** 2 * 0.42) + 7;
    }

    heat = 1;
    const started = performance.now();
    while (heat > 0.05 && (still || performance.now() - started < 350)) step();
    born = 0;
    moved = false;
    aim = overview();
    camera = { ...aim };
    wake();
  }

  // ----- Physics -----

  let held = null;

  function shift(node, x, y) {
    if (node !== held) { node.x += x; node.y += y; }
  }

  // Moves two nodes apart until they have room.
  function part(a, b, room, speed) {
    const dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy);
    if (d >= room) return;
    const push = ((room - d) / d) * speed;
    shift(a, -dx * push, -dy * push);
    shift(b, dx * push, dy * push);
  }

  function step() {
    heat *= 0.982;
    for (const item of notes) {
      for (const tag of item.near) {
        const dx = tag.x - item.x, dy = tag.y - item.y, d = Math.hypot(dx, dy) || 1;
        const pull = ((d - tag.r - SPACING) / d) * 0.09 * Math.max(heat, 0.15);
        item.vx += dx * pull; item.vy += dy * pull;
        const back = pull / (tag.notes.length * 0.6 + 2);
        tag.vx -= dx * back; tag.vy -= dy * back;
      }
    }
    for (const node of [...tags, ...notes]) {
      node.vx *= 0.8; node.vy *= 0.8;
      shift(node, clamp(node.vx, -30, 30), clamp(node.vy, -30, 30));
    }
    for (const group of groups) {
      const weight = sum(group.tags.map((tag) => tag.space ** 2));
      group.x = sum(group.tags.map((tag) => tag.x * tag.space ** 2)) / weight;
      group.y = sum(group.tags.map((tag) => tag.y * tag.space ** 2)) / weight;
      group.r = Math.max(...group.tags.map((tag) => Math.hypot(tag.x - group.x, tag.y - group.y) + tag.space));
      group.dx = -group.x * 0.03 * heat;
      group.dy = -group.y * 0.03 * heat * (width / height) ** 2.5; // as wide as the screen
      group.tags.forEach((tag, i) => {
        shift(tag, (group.x - tag.x) * 0.04 * heat, (group.y - tag.y) * 0.04 * heat);
        for (const other of group.tags.slice(i + 1)) part(tag, other, tag.space + other.space, 0.25);
        for (const item of group.notes) {
          const dx = item.x - tag.x, dy = item.y - tag.y, room = tag.r + 9;
          if (Math.abs(dx) < room && Math.abs(dy) < room) {
            const d = Math.hypot(dx, dy) || 1;
            if (d < room) shift(item, (dx / d) * (room - d), (dy / d) * (room - d));
          }
        }
      });
    }
    // Neighborhoods keep their distance, and move as one.
    groups.forEach((a, i) => {
      for (const b of groups.slice(i + 1)) {
        const dx = b.x - a.x || 0.1, dy = b.y - a.y || 0.1, d = Math.hypot(dx, dy);
        const push = (Math.max(0, a.r + b.r + GAP - d) / d) * 0.12;
        const share = b.r ** 2 / (a.r ** 2 + b.r ** 2); // the small one moves more
        a.dx -= dx * push * share; a.dy -= dy * push * share;
        b.dx += dx * push * (1 - share); b.dy += dy * push * (1 - share);
      }
    });
    for (const group of groups) for (const node of [...group.tags, ...group.notes]) shift(node, group.dx, group.dy);

    // Notes keep their distance too. Each one only looks at the squares around it, so a thousand stay fast.
    const squares = new Map();
    for (const node of notes) {
      const col = Math.floor(node.x / SPACING), row = Math.floor(node.y / SPACING);
      for (let c = col - 1; c <= col + 1; c++) {
        for (let r = row - 1; r <= row + 1; r++) {
          for (const other of squares.get(c * 10000 + r) ?? []) part(node, other, SPACING, 0.3);
        }
      }
      const key = col * 10000 + row;
      if (squares.has(key)) squares.get(key).push(node);
      else squares.set(key, [node]);
    }
  }

  // ----- Camera -----

  const toWorld = (x, y) => [(x - width / 2) / camera.zoom + camera.x, (y - height / 2) / camera.zoom + camera.y];

  // The closest view that has all these nodes in it.
  function around(nodes, margin, closest) {
    const edge = (key, side) => side * Math.max(...nodes.map((node) => side * node[key] + node.r));
    const [x0, x1, y0, y1] = [edge("x", -1), edge("x", 1), edge("y", -1), edge("y", 1)];
    const zoom = Math.min((width - margin * 2) / (x1 - x0), (height - margin * 2) / (y1 - y0), closest);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom };
  }
  const overview = () => (tags.length ? around([...tags, ...notes], Math.min(26, width * 0.05), 1.8) : aim);

  // ----- Drawing -----

  const color = (hue, light, alpha = 1, strength = 0.15) => `oklch(${light} ${strength} ${hue} / ${alpha})`;
  const isOn = (node) => !picked.size || (node.isTag ? picked.has(node.name) : node.tags.some((tag) => picked.has(tag.name)));
  const strength = (node) => (isOn(node) ? 1 : mix(1, 0.22, dim));

  function place(node) {
    const { group } = node;
    const x = node.x + Math.sin(clock * 0.7 + node.turn * 40) * drift * 2, y = node.y + Math.cos(clock * 0.6 + node.turn * 70) * drift * 2;
    node.sx = width / 2 + (mix(group.x, x, group.shown) - camera.x) * camera.zoom;
    node.sy = height / 2 + (mix(group.y, y, group.shown) - camera.y) * camera.zoom;
  }

  function dot(x, y, r, shape = context) {
    shape.moveTo(x + r, y);
    shape.arc(x, y, r, 0, Math.PI * 2);
  }

  function draw() {
    const { zoom } = camera;
    const ratio = canvas.width / width;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.globalAlpha = 1;
    context.clearRect(0, 0, width, height);

    groups.forEach((group, i) => {
      // Neighborhoods open one after another.
      const t = still ? 1 : clamp((born - Math.min(i * 0.07, 0.8)) / 0.8, 0, 1);
      group.shown = 1 - (1 - t) ** 3;
      group.tags.forEach(place);
      group.notes.forEach(place);
      // The land under it.
      const land = new Path2D();
      for (const tag of group.tags) dot(tag.sx, tag.sy, (tag.r + 17) * zoom, land);
      for (const item of group.notes) dot(item.sx, item.sy, 17 * zoom, land);
      context.globalAlpha = group.shown * mix(1, 0.4, dim);
      context.fillStyle = color(group.hue, dark ? 0.7 : 0.6, dark ? 0.13 : 0.1);
      context.fill(land);
    });

    context.lineWidth = clamp(zoom, 0.5, 1.2);
    for (const tag of tags) {
      const inside = new Path2D(), across = new Path2D();
      for (const item of tag.notes) {
        const near = item.group === tag.group, line = near ? inside : across;
        const bend = near ? 0 : 0.15;
        line.moveTo(tag.sx, tag.sy);
        line.quadraticCurveTo((tag.sx + item.sx) / 2 + (item.sy - tag.sy) * bend, (tag.sy + item.sy) / 2 - (item.sx - tag.sx) * bend, item.sx, item.sy);
      }
      const on = picked.has(tag.name) ? dim : 0, off = picked.size && !on ? mix(1, 0.15, dim) : 1;
      context.strokeStyle = color(tag.group.hue, dark ? 0.72 : 0.6);
      context.globalAlpha = tag.group.shown * mix(0.45, 0.8, on) * off;
      context.stroke(inside);
      context.globalAlpha = tag.group.shown * mix(0.13, 0.6, on) * off;
      context.stroke(across);
    }

    for (const item of notes) {
      context.globalAlpha = strength(item) * item.group.shown;
      context.fillStyle = color(item.group.hue, dark ? 0.8 : 0.55);
      context.beginPath();
      dot(item.sx, item.sy, Math.max(item.r * zoom, 1.3) * (item === hovered ? 2 : 1));
      context.fill();
    }
    for (const tag of tags) {
      const r = tag.r * zoom * tag.group.shown;
      // A solid color first, so the lines don't show through a dim circle.
      context.globalAlpha = 1;
      context.fillStyle = dark ? "#1f1e1d" : "#faf9f5";
      context.beginPath();
      dot(tag.sx, tag.sy, r + 1.5);
      context.fill();
      context.globalAlpha = strength(tag);
      context.fillStyle = color(tag.group.hue, dark ? 0.74 : 0.56);
      context.beginPath();
      dot(tag.sx, tag.sy, r);
      context.fill();
      if (tag !== marked && tag !== hovered && !picked.has(tag.name)) continue;
      context.globalAlpha = 1;
      context.strokeStyle = dark ? "#fff" : "#141413";
      context.lineWidth = 2;
      context.beginPath();
      dot(tag.sx, tag.sy, r + 3);
      context.stroke();
    }
    drawLabels();
  }

  // Inside the circle when it fits, next to it when it doesn't.
  // Bigger tags go first. The ones with no room show up with zoom, or with the mouse on them.
  function drawLabels() {
    const { zoom } = camera;
    const taken = [];
    const free = ([x0, y0, x1, y1]) => taken.every((box) => x0 >= box[2] || x1 <= box[0] || y0 >= box[3] || y1 <= box[1]);
    const first = (tag) => tag === hovered || tag === marked || (picked.size > 0 && isOn(tag));
    const circle = (tag) => [tag.sx - tag.r * zoom * 0.8, tag.sy - tag.r * zoom * 0.8, tag.sx + tag.r * zoom * 0.8, tag.sy + tag.r * zoom * 0.8];
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.lineJoin = "round";
    const outside = [];
    const write = (tag, size, x, y, isInside) => {
      context.font = `600 ${size}px ${font}`;
      context.globalAlpha = strength(tag) * tag.group.shown;
      if (!isInside) {
        context.strokeStyle = dark ? "#1f1e1d" : "#faf9f5";
        context.lineWidth = 3;
        context.strokeText(tag.name, x, y);
      }
      context.fillStyle = isInside === dark ? "#141413" : "#fff";
      context.fillText(tag.name, x, y);
    };
    for (const tag of tags) {
      const r = tag.r * zoom;
      if (tag.sx < -r || tag.sy < -r || tag.sx > width + r || tag.sy > height + r) continue;
      context.font = `600 10px ${font}`;
      tag.wide = context.measureText(tag.name).width / 10; // for a letter size of 1
      const size = Math.min((r * 1.6) / tag.wide, r * 0.75, 26);
      if (size >= 10) write(tag, size, tag.sx, tag.sy, true);
      else outside.push(tag);
      taken.push(circle(tag));
    }
    outside.sort((a, b) => first(b) - first(a));
    for (const tag of outside) {
      const r = tag.r * zoom, size = clamp(9 + r * 0.25, 10, 14), half = (tag.wide * size) / 2 + 2;
      const away = r + size * 0.8, aside = r + half + 3;
      for (const [left, top] of [[0, away], [0, -away], [aside, 0], [-aside, 0]]) {
        const x = clamp(tag.sx + left, half + 4, width - half - 4), y = tag.sy + top;
        const box = [x - half, y - size * 0.55, x + half, y + size * 0.55];
        if (!first(tag) && !free(box)) continue;
        taken.push(box);
        write(tag, size, x, y, false);
        break;
      }
    }
  }

  // ----- The loop. It stops when nothing moves, when nobody touches it for a while, and off screen -----

  function wake() {
    awakeUntil = clock + AWAKE;
    if (!frame && visible) { last = 0; frame = requestAnimationFrame(loop); }
  }

  function loop(now) {
    frame = 0;
    const seconds = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
    last = now;
    clock += seconds;
    born += seconds;
    if (heat > 0.02) step();
    if (heat > 0.02 && !moved && !held && !picked.size) aim = overview();
    // The gentle floating. With many notes it would cost too much.
    drift = still || notes.length > 300 ? 0 : clamp(drift + (clock < awakeUntil ? seconds : -seconds), 0, 1);
    const ease = still ? 1 : 1 - Math.exp(-seconds * 6);
    for (const key of ["x", "y", "zoom"]) camera[key] = mix(camera[key], aim[key], ease);
    dim = mix(dim, picked.size ? 1 : 0, ease);
    draw();
    const moving = heat > 0.02 || drift > 0 || (!still && born < 2) || Math.abs(dim - (picked.size ? 1 : 0)) > 0.01 ||
      Math.abs(aim.zoom / camera.zoom - 1) > 0.001 || Math.hypot(aim.x - camera.x, aim.y - camera.y) * camera.zoom > 0.2;
    if (visible && moving) frame = requestAnimationFrame(loop);
  }

  // ----- Fingers and mouse -----

  const fingers = new Map();
  let dragged = false, start = null;

  function find(x, y) {
    const distance = (node) => Math.hypot(node.sx - x, node.sy - y);
    const tag = tags.find((t) => distance(t) <= t.r * camera.zoom) ?? tags.find((t) => distance(t) <= 13);
    if (tag) return tag;
    let best = null;
    for (const item of notes) if (isOn(item) && distance(item) < (best ? distance(best) : 14)) best = item;
    return best;
  }

  const spot = (event) => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };

  function moveCamera(x, y, zoom) {
    const whole = overview();
    zoom = clamp(zoom, whole.zoom, whole.zoom * 6);
    const free = clamp((zoom / whole.zoom - 1) * 2, 0, 1); // no zoom, nowhere to go
    const reachX = (width / whole.zoom / 2) * free, reachY = (height / whole.zoom / 2) * free;
    camera = { zoom, x: clamp(x, whole.x - reachX, whole.x + reachX), y: clamp(y, whole.y - reachY, whole.y + reachY) };
    aim = { ...camera };
    moved = true;
  }

  function zoomAt(x, y, factor) {
    const whole = overview();
    const zoom = clamp(camera.zoom * factor, whole.zoom, whole.zoom * 6);
    const [wx, wy] = toWorld(x, y);
    moveCamera(wx - (x - width / 2) / zoom, wy - (y - height / 2) / zoom, zoom);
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
      return;
    }
    if (fingers.size === 2) {
      const [other] = [...fingers].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
      const gap = ([ax, ay]) => Math.hypot(ax - other[0], ay - other[1]) || 1;
      zoomAt((x + other[0]) / 2, (y + other[1]) / 2, gap([x, y]) / gap(before));
    } else if (dragged || Math.hypot(x - start.x, y - start.y) > 6) {
      if (!dragged) { dragged = true; held = start.node; }
      if (held) {
        [held.x, held.y] = toWorld(x, y);
        heat = Math.max(heat, 0.35);
      } else moveCamera(camera.x - (x - before[0]) / camera.zoom, camera.y - (y - before[1]) / camera.zoom, camera.zoom);
    }
    fingers.set(event.pointerId, [x, y]);
    wake();
  };

  canvas.onpointerup = (event) => {
    if (fingers.size === 1 && !dragged) {
      const { node } = start;
      if (node && !node.isTag) onNote(node.note);
      else onTag(node?.name ?? null);
    }
    canvas.onpointercancel(event);
  };
  canvas.onpointercancel = (event) => {
    fingers.delete(event.pointerId);
    if (!fingers.size) held = null;
  };
  canvas.onpointerleave = () => { if (!fingers.size) hover(null); };

  // On a phone, a finger on a tag drags the tag. Anywhere else it still scrolls the chat.
  canvas.addEventListener("touchstart", (event) => {
    if (event.touches.length > 1 || find(...spot(event.touches[0]))?.isTag) event.preventDefault();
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
    onHover(node);
    wake();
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
      // Up and down belongs to the chat, unless the graph has the whole screen.
      canvas.style.touchAction = fullscreen ? "none" : "pan-y";
      this.pick([...picked]);
      camera = { ...aim };
      if (notes.length) draw();
    },

    setTheme(isDark) {
      dark = isDark;
      wake();
    },

    // Lights up some tags and moves closer to them. With none, goes back to the whole graph.
    pick(names) {
      picked = new Set(names);
      const shown = [...tags, ...notes].filter((node) => picked.size && isOn(node));
      const whole = overview();
      aim = shown.length ? around(shown, 60, whole.zoom * 2) : whole;
      aim.zoom = Math.max(aim.zoom, whole.zoom);
      moved = false;
      wake();
    },

    mark(name) {
      marked = tags.find((tag) => tag.name === name) ?? null;
      wake();
    },
  };
}
