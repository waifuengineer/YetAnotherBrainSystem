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
    { tag: "python", notes: 2 },
    { tag: "work", notes: 2 },
    { tag: "big-data", notes: 1 },
    { tag: "recipes", notes: 1 },
  ]);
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
  assert.deepEqual(updated, { id: 2, tags: ["bread"], new_tags: ["bread"] });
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
  // Notes 1, 5 and 6 are about python and work, so the last one opened a bookcase for each.
  const { total, tags, cases } = result.structuredContent;
  assert.equal(total, 4);
  assert.deepEqual(tags.map(({ name, notes }) => [name, notes]).sort(), [["big-data", 1], ["bread", 1], ["python", 3], ["work", 3]]);
  assert.deepEqual(cases.map((id) => tags.find((tag) => tag.id === id).name).sort(), ["python", "work"]);

  const { tools } = await client.listTools();
  assert.equal(tools.length, 7);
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

test("opens a bookcase with note 3 and one more every 50", async () => {
  const cases = async () => {
    const { tags, cases } = (await client.callTool({ name: "view_library", arguments: {} })).structuredContent;
    return cases.map((id) => tags.find((tag) => tag.id === id).name).filter((name) => name.startsWith("shelf"));
  };
  const save = async (tag, count) => {
    for (; count > 0; count -= 20) await call("create_notes", { notes: Array(Math.min(20, count)).fill({ ...pizza, tags: [tag] }) });
  };
  await save("shelf-a", 2);
  assert.deepEqual(await cases(), []);
  await save("shelf-b", 3);
  await save("shelf-a", 1);
  assert.deepEqual(await cases(), ["shelf-b", "shelf-a"]);
  await save("shelf-a", 47);
  assert.deepEqual(await cases(), ["shelf-b", "shelf-a"]);
  await save("shelf-a", 51);
  assert.deepEqual(await cases(), ["shelf-b", "shelf-a", "shelf-a", "shelf-a"]);
});

test("shows the library on the home page without the names of the tags", async () => {
  await client.close();
  await server.restart(PASSPHRASE); // the page keeps its numbers for a few minutes
  client = await connect("auto");
  const names = (await call("list_tags")).tags.map(({ tag }) => tag);
  const home = await fetch(server.url);
  assert.equal(home.headers.get("x-robots-tag"), "noindex");
  const html = await home.text();
  assert.ok(html.includes(`${server.url}/mcp`));
  const data = html.match(/data-library="([^"]+)"/)[1].replaceAll("&#34;", '"');
  const { total, tags, cases } = JSON.parse(data);
  assert.deepEqual([total, tags.length, cases.length], [108, names.length, 6]);
  for (const tag of tags) assert.deepEqual(Object.keys(tag), ["id", "notes"]);
  for (const name of names) assert.ok(!data.includes(name), name);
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
