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

export async function listTags(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT t.name AS tag, COUNT(*) AS notes FROM notes_tags nt JOIN tags t ON t.id = nt.tag_id
       GROUP BY t.id ORDER BY notes DESC, t.name`,
    )
    .all<{ tag: string; notes: number }>();
  return results;
}

// What the drawing needs, with no summaries and no text. See src/library/room.page.js.
export async function getLibrary(db: D1Database) {
  const [count, tags, cases] = await db.batch<any>([
    db.prepare("SELECT COUNT(*) AS total FROM notes"),
    db.prepare(
      `SELECT t.id, t.name, COUNT(*) AS notes FROM notes_tags nt JOIN tags t ON t.id = nt.tag_id GROUP BY t.id ORDER BY t.id`,
    ),
    // A tag opens a bookcase with its note number 3, and one more every 50: with number 51, 101...
    db.prepare(
      `SELECT tag_id FROM (
         SELECT tag_id, note_id, ROW_NUMBER() OVER (PARTITION BY tag_id ORDER BY note_id) AS number FROM notes_tags
       ) WHERE number = 3 OR (number > 50 AND number % 50 = 1) ORDER BY note_id, tag_id`,
    ),
  ]);
  return {
    total: count.results[0].total as number,
    tags: tags.results as { id: number; name: string; notes: number }[],
    cases: cases.results.map((row) => row.tag_id as number),
  };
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
