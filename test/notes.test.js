import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { SkillsClient } from "@modelcontextprotocol/client/ext/skills";
import { PASSPHRASE, startServer } from "./server.js";

let server, client;

before(async () => {
  server = await startServer(8791);
  client = await connect("auto");
});
after(async () => {
  await client?.close();
  await server?.close();
});

async function connect(mode) {
  const client = new Client({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode } });
  const requestInit = { headers: { authorization: `Bearer ${PASSPHRASE}` } };
  await client.connect(new StreamableHTTPClientTransport(new URL(`${server.url}/mcp`), { requestInit }));
  return client;
}

async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content[0].text;
  if (result.isError) throw new Error(text);
  return JSON.parse(text);
}

const acme = {
  summary: "Backend developer at Acme, 2014",
  text: "# Acme\n\nBuilt the payment API.\n\n- 100% in Python\n- `it's \"quoted\"`; DROP TABLE notes;--",
  tags: ["Python", "#Work"],
};
const pizza = { summary: "Pizza dough", text: "Flour, water, salt. Añade levadura 🍕", tags: ["recipes"] };
const globex = { summary: "Data engineer at Globex, 2019", text: "Pipelines in Python.", tags: ["work", "python", "Big  Data"] };

test("starts empty", async () => {
  assert.deepEqual(await call("list_tags"), { tags: [] });
  assert.deepEqual(await call("search_notes"), { total: 0, notes: [] });
});

test("creates several notes and returns their ids in order", async () => {
  const created = await call("create_notes", { notes: [acme, pizza, globex] });
  assert.deepEqual(created.ids, [1, 2, 3]);
  assert.deepEqual(created.new_tags.sort(), ["big-data", "python", "recipes", "work"]);
  assert.match(created.next, /update_tags/);
  const { notes } = await call("read_notes", { ids: [1, 2, 3] });
  assert.deepEqual(notes.map((note) => note.text), [acme.text, pizza.text, globex.text]);
  assert.deepEqual(notes.map((note) => note.tags), [["python", "work"], ["recipes"], ["big-data", "python", "work"]]);
});

test("saves nothing when one note is invalid", async () => {
  const wrong = [
    [acme, { ...pizza, summary: "" }],
    [acme, { ...pizza, tags: [] }],
    [acme, { ...pizza, tags: [" # "] }],
    [acme, { summary: "No text", tags: ["a"] }],
    Array(21).fill(acme),
    Array(20).fill({ ...acme, text: "€".repeat(50_000) }),
    [{ ...acme, text: "x".repeat(50_001) }],
  ];
  for (const notes of wrong) await assert.rejects(call("create_notes", { notes }));
  await assert.rejects(call("create_notes", { notes: wrong[0] }), /notes[^a-z]*1[^a-z]*summary/);
  assert.equal((await call("search_notes")).total, 3);
});

test("counts notes per tag", async () => {
  assert.deepEqual((await call("list_tags")).tags, [
    { tag: "python", section: null, notes: 2 },
    { tag: "work", section: null, notes: 2 },
    { tag: "big-data", section: null, notes: 1 },
    { tag: "recipes", section: null, notes: 1 },
  ]);
});

test("puts tags in sections and takes them out", async () => {
  const sections = async () => Object.fromEntries((await call("list_tags")).tags.map(({ tag, section }) => [tag, section]));
  const updated = await call("update_tags", { tags: [{ tag: "#Python", section: "Code" }, { tag: "Big Data", section: "#code" }] });
  assert.deepEqual(updated, { updated: 2, joined: [] });
  assert.deepEqual(await sections(), { "big-data": "code", python: "code", recipes: null, work: null });
  await call("update_tags", { tags: [{ tag: "big-data", section: "MISC" }] });
  assert.deepEqual(await sections(), { "big-data": null, python: "code", recipes: null, work: null });
  await assert.rejects(call("update_tags", { tags: [{ tag: "work", section: "x" }, { tag: "nothing", section: "x" }] }), /don't exist: nothing\. Nothing was changed/);
  for (const wrong of [[], [{ tag: "python", section: " # " }], [{ tag: "python" }]]) await assert.rejects(call("update_tags", { tags: wrong }));
  assert.deepEqual(await sections(), { "big-data": null, python: "code", recipes: null, work: null });
});

test("searches by any tag and by every word, without the text", async () => {
  const ids = async (args) => (await call("search_notes", args)).notes.map((note) => note.id);
  assert.deepEqual(await ids({ tags: ["recipes", "Big Data"] }), [3, 2]);
  assert.deepEqual(await ids({ tags: ["nothing"] }), []);
  assert.deepEqual(await ids({ text: "PYTHON pipelines" }), [3]);
  assert.deepEqual(await ids({ text: "100% payment" }), [1]);
  assert.deepEqual(await ids({ text: "añade" }), [2]);
  assert.deepEqual(await ids({ tags: [], text: "acme" }), [1]);
  assert.deepEqual(await ids({ tags: ["python"], text: "acme" }), [1]);
  assert.deepEqual(await ids({ offset: 2 }), [1]);
  const { notes } = await call("search_notes", { text: "acme" });
  assert.deepEqual(Object.keys(notes[0]).sort(), ["created_at", "id", "summary", "tags", "updated_at"]);
});

test("finds accented words in any case", async () => {
  const { ids } = await call("create_notes", { notes: [{ summary: "Índice de África", text: "ÁRBOL", tags: ["# #a"] }] });
  for (const text of ["índice", "África", "áfrica", "árbol", "Árbol", "ÍNDICE ÁRBOL"]) {
    assert.deepEqual((await call("search_notes", { text })).notes.map((note) => note.id), ids, text);
  }
  assert.equal((await call("search_notes", { tags: ["#a"] })).total, 1);
  await call("delete_note", { id: ids[0] });
});

test("says which ids do not exist", async () => {
  const { notes, not_found } = await call("read_notes", { ids: [2, 99] });
  assert.deepEqual([notes.length, not_found], [1, [99]]);
});

test("replaces a note whole", async () => {
  const before = (await call("read_notes", { ids: [2] })).notes[0];
  const updated = await call("update_note", { id: 2, summary: "Sourdough", text: "New", tags: ["bread", "bread"] });
  assert.deepEqual([updated.id, updated.tags, updated.new_tags], [2, ["bread"], ["bread"]]);
  const after = (await call("read_notes", { ids: [2] })).notes[0];
  assert.deepEqual([after.summary, after.text, after.tags], ["Sourdough", "New", ["bread"]]);
  assert.equal(after.created_at, before.created_at);
  assert.ok(after.updated_at > before.updated_at);
  assert.ok(!(await call("list_tags")).tags.some(({ tag }) => tag === "recipes"));
  await assert.rejects(call("update_note", { id: 99, ...pizza }), /no note 99/);
});

test("deletes one note and never reuses its id", async () => {
  assert.deepEqual(await call("delete_note", { id: 3 }), { deleted: { id: 3, summary: globex.summary } });
  await assert.rejects(call("delete_note", { id: 3 }), /no note 3/);
  assert.deepEqual((await call("list_tags")).tags.map(({ tag }) => tag), ["bread", "python", "work"]);
  assert.deepEqual((await call("create_notes", { notes: [globex, acme] })).ids, [5, 6]);
  assert.deepEqual((await call("read_notes", { ids: [5] })).notes[0].tags, ["big-data", "python", "work"]);
});

test("gives the model a count and the widget its page and its data", async () => {
  const result = await client.callTool({ name: "view_library", arguments: {} });
  assert.match(result.content[0].text, /^4 notes, 4 tags\./);
  const { total, tags } = result.structuredContent;
  assert.equal(total, 4);
  assert.deepEqual(tags.map(({ name, section, notes }) => [name, section, notes]).sort(), [["big-data", null, 1], ["bread", null, 1], ["python", "code", 3], ["work", null, 3]]);

  const { tools } = await client.listTools();
  assert.equal(tools.length, 8);
  const uri = tools.find((tool) => tool.name === "view_library")._meta.ui.resourceUri;
  const page = (await client.readResource({ uri })).contents[0];
  assert.equal(page.mimeType, "text/html;profile=mcp-app");
  assert.deepEqual(page._meta.ui.csp.resourceDomains, [server.url]);
  assert.doesNotMatch(page.text, /\{\{/);
  const library = page.text.match(/import\("([^"]+)"\)/)[1];
  const script = await fetch(library);
  assert.match(library, /app-sdk\.js\?v=\w{4,}$/);
  assert.match(script.headers.get("cache-control"), /immutable/);
  assert.match(await script.text(), / as App[,}]/);
});

test("renames tags, joins them and trades their names", async () => {
  const save = (tags) => call("create_notes", { notes: [{ ...pizza, tags }] });
  const ids = [];
  for (const tags of [["js", "web"], ["javascript", "js"], ["javascript"], ["old", "web"]]) ids.push(...(await save(tags)).ids);
  const tagsOf = async () => (await call("read_notes", { ids })).notes.map((note) => note.tags);
  const section = async (name) => (await call("list_tags")).tags.find(({ tag }) => tag === name)?.section;
  await call("update_tags", { tags: [{ tag: "js", section: "a" }, { tag: "javascript", section: "b" }, { tag: "old", section: "c" }] });

  // The one that had the name keeps its section, and a note with both keeps one.
  assert.deepEqual(await call("update_tags", { tags: [{ tag: "js", name: "JavaScript" }] }), { updated: 1, joined: [{ tag: "js", into: "javascript" }] });
  assert.deepEqual(await tagsOf(), [["javascript", "web"], ["javascript"], ["javascript"], ["old", "web"]]);
  assert.deepEqual([await section("javascript"), await section("js")], ["b", undefined]);

  // A new name keeps the section, also when a tag with no notes had that name.
  await call("update_tags", { tags: [{ tag: "old", name: "new" }] });
  assert.equal(await section("new"), "c");
  await call("update_tags", { tags: [{ tag: "new", name: "web", section: "d" }, { tag: "web", name: "new" }] });
  assert.deepEqual(await tagsOf(), [["javascript", "new"], ["javascript"], ["javascript"], ["new", "web"]]);
  assert.deepEqual([await section("web"), await section("new")], ["d", null]);
  assert.deepEqual((await call("update_tags", { tags: [{ tag: "web", name: "both" }, { tag: "new", name: "both" }] })).joined.length, 1);
  assert.deepEqual(await tagsOf(), [["both", "javascript"], ["javascript"], ["javascript"], ["both"]]);

  // The same tag twice adds up, and calls at the same time don't undo each other.
  await call("update_tags", { tags: [{ tag: "both", section: "e" }, { tag: "both", name: "one" }] });
  assert.equal(await section("one"), "e");
  const many = ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8"];
  ids.push(...(await save(many)).ids);
  await Promise.all(many.map((tag) => call("update_tags", { tags: [{ tag, section: `s-${tag}` }] })));
  for (const tag of many) assert.equal(await section(tag), `s-${tag}`);
  for (const id of ids) await call("delete_note", { id });
});

test("shows sections on the home page, or hides them, and never the names of the tags", async () => {
  await call("update_tags", { tags: [{ tag: "bread", section: `<b>"kitchen"` }] });
  const names = (await call("list_tags")).tags.map(({ tag }) => tag);
  let home, html, data;
  // The page keeps its library for a few minutes, and a new start forgets it.
  async function open(...vars) {
    await client.close();
    await server.restart(PASSPHRASE, ...vars);
    client = await connect("auto");
    home = await fetch(server.url);
    html = await home.text();
    data = html.match(/data-library="([^"]+)"/)[1].replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code));
    for (const name of names) assert.ok(!html.includes(name), name);
    const { total, labels, tags } = JSON.parse(data);
    assert.deepEqual([total, tags.length], [4, names.length]);
    for (const tag of tags) assert.deepEqual(Object.keys(tag), ["id", "notes", "section"]);
    return { labels, sections: tags.map((tag) => tag.section).sort() };
  }

  for (const off of ["false", "False", "no"]) {
    assert.deepEqual(await open("--var", `SHOW_SECTIONS:${off}`), { labels: false, sections: [0, 0, 1, 2] }, off);
    for (const section of ["code", "kitchen"]) assert.ok(!data.includes(section), section);
  }
  for (const on of [["--var", "SHOW_SECTIONS: True"], ["--var", "SHOW_SECTIONS:"], []]) {
    assert.deepEqual(await open(...on), { labels: true, sections: [`<b>"kitchen"`, "code", null, null] });
    assert.ok(!html.includes("<b>"));
  }
  assert.equal(home.headers.get("x-robots-tag"), "noindex");
  assert.ok(html.includes(`${server.url}/mcp`));
  const script = await fetch(server.url + html.match(/<script src="([^"]+)"/)[1]);
  assert.match(script.headers.get("content-type"), /javascript/);
  assert.match(script.url, /library\.js\?v=\w{4,}$/);
  assert.match(script.headers.get("cache-control"), /immutable/);
  assert.match(await script.text(), /data-library/);
  // Browsers must keep neither the page nor a script that isn't the one it asked for, or they miss an update.
  assert.equal(home.headers.get("cache-control"), "no-store");
  for (const old of ["/library.js", "/library.js?v=old", "/app-sdk.js?v=old"]) {
    assert.equal((await fetch(server.url + old)).headers.get("cache-control"), "no-store", old);
  }
});

test("works on a table with no sections until the update adds them, and keeps every note", async () => {
  const before = await call("read_notes", { ids: [1, 2, 5, 6] });
  await client.close();
  await server.sql("ALTER TABLE tags DROP COLUMN section; DELETE FROM d1_migrations WHERE name = '0002_sections.sql'");
  await server.restart(PASSPHRASE);
  client = await connect("auto");
  const { tags } = await call("list_tags");
  assert.deepEqual([tags.length, tags.every((tag) => tag.section === null)], [4, true]);
  assert.match(await (await fetch(server.url)).text(), /data-library/);
  assert.equal((await client.callTool({ name: "view_library", arguments: {} })).structuredContent.total, 4);
  const { ids } = await call("create_notes", { notes: [{ ...pizza, tags: ["bread", "oven"] }] });
  await assert.rejects(call("update_tags", { tags: [{ tag: "bread", section: "kitchen" }] }));

  server.migrate();
  assert.deepEqual(await call("read_notes", { ids: [1, 2, 5, 6] }), before);
  assert.deepEqual((await call("read_notes", { ids })).notes[0].tags, ["bread", "oven"]);
  assert.deepEqual(await call("update_tags", { tags: [{ tag: "bread", section: "kitchen" }] }), { updated: 1, joined: [] });
  assert.equal((await call("list_tags")).tags.find(({ tag }) => tag === "bread").section, "kitchen");
});

test("still shows the address when the database fails", async () => {
  const broken = await startServer(8793, PASSPHRASE, { tables: false });
  const home = await fetch(broken.url);
  const html = await home.text();
  await broken.close();
  assert.equal(home.status, 200);
  assert.ok(html.includes(`${broken.url}/mcp`));
  assert.doesNotMatch(html, /<script|data-library/);
});

test("serves the skills", async () => {
  assert.equal(client.getNegotiatedProtocolVersion(), "2026-07-28");
  const skills = new SkillsClient(client);
  const listing = await skills.list();
  assert.deepEqual(listing.skills.map((skill) => skill.frontmatter.name), ["building-a-resume", "taking-notes"]);
  for (const skill of listing.skills) assert.ok((await skills.read(skill)).verified);
});

test("works with clients that speak the older protocol", async () => {
  const old = await connect("legacy");
  const result = await old.callTool({ name: "list_tags", arguments: {} });
  assert.match(result.content[0].text, /python/);
  await old.close();
});
