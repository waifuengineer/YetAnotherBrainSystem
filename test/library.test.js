// Runs the drawing on its own, with no browser and no server.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const parts = ["pixels", "things", "room", "sky", "weather", "life", "moving"].map((name) => read(`library/${name}.page.js`));
const { MAT, planRoom, picture, paintMoving, labelText, countBooks, WEATHER, randomWeather, lightning, isSolid, onWalk, catAt } = new Function(`${parts.join("\n")}
  let books = 0, last;
  const upright = book, flat = flatBook;
  book = (...place) => { const key = place.slice(-2).join(); if (key !== last) books++; last = key; upright(...place); }; // a leaning book has several parts
  flatBook = (...place) => { books++; flat(...place); };
  const countBooks = (library) => { books = 0; last = ""; picture(planRoom(library)); return books; };
  return { MAT, planRoom, picture, paintMoving, labelText, countBooks, WEATHER, randomWeather, lightning, isSolid, onWalk, catAt };`)();

// Notes come one by one with 1 to 3 tags, always the same ones.
function sample(total) {
  const tags = new Map(), cases = [];
  for (let note = 1; note <= total; note++) {
    const some = new Set([note % 7, (note * note) % 23, note % 5 ? 0 : (note * 13) % 61]);
    for (const id of some) {
      const tag = tags.get(id) ?? { id, name: `tag-${id}`, notes: 0 };
      tags.set(id, tag);
      tag.notes++;
      if (tag.notes === 3 || (tag.notes > 50 && tag.notes % 50 === 1)) cases.push(id);
    }
  }
  return { total, tags: [...tags.values()], cases };
}

test("new notes add bookcases and move none", () => {
  const place = (p) => [p.side, p.bay, p.level, p.kind, p.case?.name, p.case?.first].join();
  for (const tall of [false, true]) {
    let before = planRoom(sample(1), tall).places;
    for (let total = 2; total <= 1000; total++) {
      const now = planRoom(sample(total), tall).places;
      before.forEach((p, n) => assert.ok(place(now[n]) === place(p) || (p.kind === "case" && !p.case), `${total} notes, place ${n}`));
      before = now;
    }
  }
});

test("draws one book for each note of each tag", () => {
  for (const total of [1, 5, 80, 1000]) {
    const library = sample(total);
    assert.equal(countBooks(library), library.tags.reduce((sum, tag) => sum + tag.notes, 0));
  }
});

test("draws any library, with labels and without them", () => {
  const tiny = (count) => ({ total: count, tags: Array.from({ length: count }, (_, id) => ({ id, name: `t${id}`, notes: 1 })), cases: [] });
  const oneTag = { total: 1000, tags: [{ id: 1, name: "work", notes: 1000 }], cases: Array(20).fill(1) };
  for (const library of [{ total: 0, tags: [], cases: [] }, tiny(1), tiny(1000), oneTag]) {
    const drawn = picture(planRoom(library), { labels: true, day: true, screen: [800, 600] });
    assert.equal(drawn.pixels.length, drawn.width * drawn.height * 4);
    paintMoving(drawn, drawn.pixels, 1);
  }
  const nameless = sample(80);
  for (const tag of nameless.tags) delete tag.name;
  picture(planRoom(nameless));
});

const nobody = { walkers: [], shelves: [], perch: { x: 0, y: 0, z: 1e6 } };

test("any weather can come up, and it stays out of the room", () => {
  const drawn = new Set(Array.from({ length: 100 }, (_, n) => randomWeather(n / 100)));
  assert.deepEqual([...drawn], Object.keys(WEATHER));
  for (const weather of drawn)
    for (const day of [true, false]) {
      const room = picture(planRoom(sample(80)), { day, weather, labels: true });
      assert.ok(room.outside.every((outside, n) => !outside || room.mat[n] !== MAT.paper), "the labels and the pages of the books are inside");
      const [one, other] = [2, 2.5].map((time) => {
        const out = new Uint8ClampedArray(room.pixels);
        paintMoving({ ...room, moving: [], life: nobody }, out, time); // without the fire and the cats
        return out;
      });
      const changed = (n) => room.pixels[n] !== one[n] || one[n] !== other[n];
      let outside = 0, inside = 0;
      for (let n = 0; n < one.length; n++) if (changed(n)) room.outside[n >> 2] ? outside++ : inside++;
      assert.equal(inside, 0, weather);
      assert.ok(outside > 0, `${weather} ${day}`);
    }
});

test("lightning is rare and soft", () => {
  let last = -Infinity, flashes = 0;
  for (let time = 0; time < 3600; time += 0.1) {
    if (!lightning(time).power) continue;
    if (time - last > 0.2) {
      assert.ok(time - last > 4, `${last} and ${time}`);
      flashes++;
    }
    last = time;
  }
  assert.ok(flashes > 300 && flashes < 340, String(flashes));
  assert.equal(lightning(1.3).power, 0); // the moment that people who ask for reduced motion see

  let time = 0;
  while (lightning(time).power < 0.9) time += 0.01;
  const room = picture(planRoom(sample(80)), { weather: "storm" }), out = new Uint8ClampedArray(room.pixels);
  paintMoving({ ...room, moving: [], life: nobody }, out, time);
  assert.ok(out.every((value, n) => room.outside[n >> 2] || value - room.pixels[n] <= 16));
});

test("there is always a cat that walks, and it goes around things", () => {
  for (const total of [1, 5, 16, 80, 300, 1000])
    for (const tall of [false, true]) {
      const room = picture(planRoom(sample(total), tall)), [cat] = room.life.walkers;
      assert.equal(cat?.kind, "cat", `${total} notes`);
      for (const { path } of room.life.walkers) {
        let before = onWalk(path, 0);
        for (let time = 0.1; time < path.long + 1; time += 0.1) {
          const at = onWalk(path, time);
          assert.ok(Math.hypot(at.x - before.x, at.y - before.y, at.z - before.z) < 14, `${total} notes: jumps at ${time}`);
          if (at.pose === "walk") assert.ok(!isSolid(at.x, at.y, 5), `${total} notes: inside something at ${time}`);
          before = at;
        }
      }
      paintMoving(room, new Uint8ClampedArray(room.pixels), 3);
      const { x, y, z } = room.walking[0];
      assert.ok(catAt(room, x - y - room.left, (x + y) / 2 - z - room.top - 8));
    }
});

test("every label fits in its place", () => {
  assert.equal(labelText("personal_projects").text, "PERSONAL");
  for (const name of ["ai", "photography", "español", "wwwwwwwwwwwwwww", "日本語", "🐈", "c++", "2026"]) assert.ok(labelText(name).wide <= 32, name);
});

test("the scripts of both pages have no syntax errors or repeated names", () => {
  const drawing = [...parts, read("library/show.page.js")].join("\n");
  new Function(drawing);
  const [, widget] = read("library.html").match(/<script type="module">([\s\S]*)<\/script>/);
  const AsyncFunction = (async () => {}).constructor;
  new AsyncFunction(widget.replace("{{drawing}}", () => drawing));
});
