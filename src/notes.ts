export const PAGE_SIZE = 100;

export type NoteInput = { summary: string; text: string; tags: string[] };

// "#Machine Learning" and "machine-learning" are the same tag.
export function cleanTag(tag: string) {
  return tag.normalize("NFC").replace(/^[#\s]+/, "").trim().toLowerCase().replace(/\s+/g, "-");
}

function cleanTags(tags: string[]) {
  return [...new Set(tags.map(cleanTag))];
}

// SQL for the tags of note `n`, as a JSON array.
const TAGS_OF_NOTE = `(
  SELECT json_group_array(name) FROM (
    SELECT t.name FROM notes_tags nt JOIN tags t ON t.id = nt.tag_id WHERE nt.note_id = n.id ORDER BY t.name
  )
) AS tags`;

type Row = { id: number; tags: string };

function parseTags<T extends Row>(row: T) {
  return { ...row, tags: JSON.parse(row.tags) as string[] };
}

// An update starts the new code a moment before its table gets the new column. Until then no tag has a section.
async function withSections<T>(read: (section: string) => Promise<T>) {
  try {
    return await read("t.section");
  } catch (error) {
    if (!String(error).includes("no such column")) throw error;
    return read("NULL AS section");
  }
}

type Tag = { id: number; name: string; section: string | null; notes: number };

export async function listTags(db: D1Database) {
  const { results } = await withSections((section) =>
    db
      .prepare(
        `SELECT t.name AS tag, ${section}, COUNT(*) AS notes FROM notes_tags nt JOIN tags t ON t.id = nt.tag_id
         GROUP BY t.id ORDER BY notes DESC, t.name`,
      )
      .all<{ tag: string; section: string | null; notes: number }>(),
  );
  return results;
}

export type TagChange = { tag: string; section?: string; name?: string };

// Moves tags to another section, renames them, or both. A tag that gets the name of another one joins it.
export async function updateTags(db: D1Database, input: TagChange[]) {
  const { results } = await db
    .prepare("SELECT id, name, section FROM tags WHERE id IN (SELECT tag_id FROM notes_tags) ORDER BY id")
    .all<{ id: number; name: string; section: string | null }>();
  const changes = new Map<string, TagChange>();
  for (const change of input) changes.set(cleanTag(change.tag), { ...changes.get(cleanTag(change.tag)), ...change });
  const names = new Set(results.map((tag) => tag.name));
  const missing = [...changes.keys()].filter((name) => !names.has(name));
  if (missing.length) return { missing };

  const newName = (name: string) => cleanTag(changes.get(name)?.name ?? name);
  const after = new Map<string, { id: number; section: string | null }>();
  const joined: { id: number; tag: string; into: string; stays: number }[] = [];
  // The tags that keep their name go first, so they are the ones that stay.
  for (const { id, name, section } of results.sort((a, b) => +(newName(a.name) !== a.name) - +(newName(b.name) !== b.name))) {
    const into = newName(name), change = changes.get(name)?.section, stays = after.get(into);
    if (stays) joined.push({ id, tag: name, into, stays: stays.id });
    else after.set(into, { id, section });
    // "misc" is the bookcase of the tags with no section.
    if (change) after.get(into)!.section = cleanTag(change) === "misc" ? null : cleanTag(change);
  }
  // Only the tags of this call, because an AI can send several calls at once.
  const changed = new Set([...changes.keys()].map(newName));
  const tags = JSON.stringify([...after].filter(([name]) => changed.has(name)).map(([name, { id, section }]) => ({ id, name, section })));
  const joins = JSON.stringify(joined);

  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO notes_tags (note_id, tag_id)
         SELECT nt.note_id, joined.value ->> 'stays' FROM json_each(?) joined JOIN notes_tags nt ON nt.tag_id = joined.value ->> 'id'`,
      )
      .bind(joins),
    // Tags with no notes go too, because one of them could have the new name.
    db
      .prepare("DELETE FROM tags WHERE id IN (SELECT value ->> 'id' FROM json_each(?)) OR id NOT IN (SELECT tag_id FROM notes_tags)")
      .bind(joins),
    // Two tags can trade names, so first the old ones get out of the way. No tag starts with #.
    db.prepare("UPDATE tags SET name = '#' || tags.id FROM json_each(?) new WHERE tags.id = new.value ->> 'id' AND name <> new.value ->> 'name'").bind(tags),
    db
      .prepare(
        `UPDATE tags SET name = new.value ->> 'name', section = new.value ->> 'section' FROM json_each(?) new
         WHERE tags.id = new.value ->> 'id' AND (name <> new.value ->> 'name' OR section IS NOT new.value ->> 'section')`,
      )
      .bind(tags),
  ]);
  return { updated: changes.size, joined: joined.map(({ tag, into }) => ({ tag, into })) };
}

// What the drawing needs, with no summaries and no text. See src/library/room.page.js.
export async function getLibrary(db: D1Database) {
  const [count, tags] = await withSections((section) =>
    db.batch<any>([
      db.prepare("SELECT COUNT(*) AS total FROM notes"),
      db.prepare(
        `SELECT t.id, t.name, ${section}, COUNT(*) AS notes FROM notes_tags nt JOIN tags t ON t.id = nt.tag_id GROUP BY t.id ORDER BY t.id`,
      ),
    ]),
  );
  return { total: count.results[0].total as number, tags: tags.results as Tag[] };
}

// SQLite's lower() leaves letters like Á alone, so "árbol" has to look for "Árbol" and "ÁRBOL" too.
function spellings(word: string) {
  const small = word.toLowerCase();
  const all = [word, small, word.toUpperCase(), small[0].toUpperCase() + small.slice(1)];
  return [...new Set(all.map((w) => w.replace(/[A-Z]/g, (letter) => letter.toLowerCase())))];
}

export async function searchNotes(db: D1Database, tags: string[], text: string, offset: number) {
  const words = text.normalize("NFC").split(/\s+/).filter(Boolean).map(spellings);

  const where = `(?1 = '[]' OR n.id IN (
      SELECT nt.note_id FROM notes_tags nt JOIN tags t ON t.id = nt.tag_id
      WHERE t.name IN (SELECT value FROM json_each(?1))
    ))
    AND NOT EXISTS (
      SELECT 1 FROM json_each(?2) word WHERE NOT EXISTS (
        SELECT 1 FROM json_each(word.value) spelling WHERE instr(lower(n.summary || ' ' || n.text), spelling.value) > 0
      )
    )`;
  const params = [JSON.stringify(cleanTags(tags)), JSON.stringify(words)];

  const [count, page] = await db.batch<any>([
    db.prepare(`SELECT COUNT(*) AS total FROM notes n WHERE ${where}`).bind(...params),
    db
      .prepare(
        `SELECT n.id, n.summary, ${TAGS_OF_NOTE}, n.created_at, n.updated_at FROM notes n
         WHERE ${where} ORDER BY n.id DESC LIMIT ${PAGE_SIZE} OFFSET ?3`,
      )
      .bind(...params, offset),
  ]);
  return { total: count.results[0].total as number, notes: page.results.map(parseTags) };
}

export async function readNotes(db: D1Database, ids: number[]) {
  const { results } = await db
    .prepare(
      `SELECT n.id, n.summary, ${TAGS_OF_NOTE}, n.created_at, n.updated_at, n.text FROM notes n
       WHERE n.id IN (SELECT value FROM json_each(?)) ORDER BY n.id`,
    )
    .bind(JSON.stringify(ids))
    .all<Row>();
  const found = new Set(results.map((note) => note.id));
  return { notes: results.map(parseTags), not_found: ids.filter((id) => !found.has(id)) };
}

// D1 runs a batch as one transaction, so either every note is saved or none is.
export async function createNotes(db: D1Database, input: NoteInput[]) {
  const now = new Date().toISOString();
  const notes = input.map((note) => ({
    summary: note.summary.normalize("NFC").trim(),
    text: note.text.normalize("NFC"),
    tags: cleanTags(note.tags),
  }));
  const json = JSON.stringify(notes);

  const [saved, newTags] = await db.batch<any>([
    db
      .prepare(
        `INSERT INTO notes (summary, text, created_at, updated_at)
         SELECT value ->> 'summary', value ->> 'text', ?2, ?2 FROM json_each(?1) ORDER BY key
         RETURNING id`,
      )
      .bind(json, now),
    db
      .prepare(
        `INSERT OR IGNORE INTO tags (name)
         SELECT DISTINCT tag.value FROM json_each(?1) note, json_each(note.value, '$.tags') tag
         RETURNING name`,
      )
      .bind(json),
    // The new notes have the highest ids, in order, so the last one is MAX(id) and the rest count back from it.
    db
      .prepare(
        `INSERT INTO notes_tags (note_id, tag_id)
         SELECT (SELECT MAX(id) FROM notes) - ?2 + 1 + note.key, tags.id
         FROM json_each(?1) note, json_each(note.value, '$.tags') tag JOIN tags ON tags.name = tag.value`,
      )
      .bind(json, notes.length),
  ]);
  return {
    ids: saved.results.map((row) => row.id as number).sort((a, b) => a - b),
    new_tags: newTags.results.map((row) => row.name as string),
  };
}

export async function updateNote(db: D1Database, id: number, note: NoteInput) {
  const tags = cleanTags(note.tags);
  const json = JSON.stringify(tags);
  const exists = "EXISTS (SELECT 1 FROM notes WHERE id = ?2)";

  const [saved, , newTags] = await db.batch<any>([
    db
      .prepare("UPDATE notes SET summary = ?, text = ?, updated_at = ? WHERE id = ? RETURNING id")
      .bind(note.summary.normalize("NFC").trim(), note.text.normalize("NFC"), new Date().toISOString(), id),
    db.prepare("DELETE FROM notes_tags WHERE note_id = ?").bind(id),
    db
      .prepare(`INSERT OR IGNORE INTO tags (name) SELECT value FROM json_each(?1) WHERE ${exists} RETURNING name`)
      .bind(json, id),
    db
      .prepare(
        `INSERT INTO notes_tags (note_id, tag_id)
         SELECT ?2, tags.id FROM json_each(?1) tag JOIN tags ON tags.name = tag.value WHERE ${exists}`,
      )
      .bind(json, id),
  ]);
  if (saved.results.length === 0) return null;
  return { id, tags, new_tags: newTags.results.map((row) => row.name as string) };
}

export async function deleteNote(db: D1Database, id: number) {
  return db.prepare("DELETE FROM notes WHERE id = ? RETURNING id, summary").bind(id).first<{ id: number; summary: string }>();
}
