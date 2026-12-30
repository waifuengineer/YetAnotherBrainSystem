import { env } from "cloudflare:workers";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { createMcpHandler, McpServer, type McpRequestContext } from "@modelcontextprotocol/server";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import { z } from "zod";
import buildingAResume from "../skills/building-a-resume/SKILL.md";
import takingNotes from "../skills/taking-notes/SKILL.md";
import { drawing, scriptUrl } from "./scripts";
import libraryHtml from "./library.html";
import * as notes from "./notes";

const LIBRARY_URI = "ui://yabs/library.html";

// D1 takes up to 2 MB per value, and a whole create_notes call travels as one.
const MAX_BYTES = 1_900_000;

const INSTRUCTIONS = `YABS holds the user's personal notes in markdown.

To answer from the notes: 1) list_tags to see the catalog, 2) search_notes with the tags that fit, which returns summaries only, 3) read_notes with the ids worth reading in full.

Before saving, call list_tags and reuse the tags that exist. The summary is what later searches show, so it must say what the note is about on its own, with the year when there is one.`;

const tagList = z
  .array(z.string().max(60).refine((tag) => notes.cleanTag(tag) !== "", "A tag can't be empty"))
  .max(20);

const note = z.object({
  summary: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe(
      "One to three sentences that say what the note is about without opening it. Include names and the year it refers to, like 'Backend developer at Acme, 2014: payment API in Python'.",
    ),
  text: z.string().trim().min(1).max(50_000).describe("The full note, in markdown. Split anything longer."),
  tags: tagList.min(1).describe(
    "Tags to find it by. Reuse tags from list_tags before inventing one. Saved in lowercase with dashes instead of spaces.",
  ),
});

const noteId = z.number().int().positive();

function json(data: object) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

function checkSize(data: object) {
  const bytes = new TextEncoder().encode(JSON.stringify(data)).length;
  if (bytes > MAX_BYTES) {
    throw new Error("Too much text for one call, nothing was saved. Send fewer notes.");
  }
}

const LIBRARY_HTML = libraryHtml.replace("{{drawing}}", () => drawing).replace("{{app-sdk}}", scriptUrl("/app-sdk.js"));

const skills = SkillsExtension.load(
  memorySkillFiles({
    "building-a-resume/SKILL.md": buildingAResume,
    "taking-notes/SKILL.md": takingNotes,
  }),
  { strict: true },
);

async function createServer({ requestInfo }: McpRequestContext) {
  const { origin } = new URL(requestInfo!.url);
  const server = new McpServer(
    { name: "yabs", title: "YABS", version: "1.0.0" },
    { instructions: INSTRUCTIONS, extensions: [await skills] },
  );

  server.registerTool(
    "list_tags",
    {
      title: "List tags",
      description:
        "Get every tag in the user's notes, with how many notes each one has. Call it first, both to look something up and before saving a note.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => json({ tags: await notes.listTags(env.DB) }),
  );

  server.registerTool(
    "search_notes",
    {
      title: "Search notes",
      description: `Find notes by tag, by words, or both. Returns id, summary, tags and dates, newest first, never the full text: use read_notes for that. With no tags and no text it lists every note. Returns ${notes.PAGE_SIZE} at a time; if total is higher, call again with offset. created_at is when the note was saved, not when its events happened.`,
      inputSchema: z.object({
        tags: tagList
          .optional()
          .describe("Notes that have ANY of these tags. Take them from list_tags."),
        text: z
          .string()
          .max(200)
          .optional()
          .describe("Words that must ALL appear in the summary or the text. Accents must match."),
        offset: z.number().int().min(0).optional().describe("How many results to skip."),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ tags = [], text = "", offset = 0 }) => json(await notes.searchNotes(env.DB, tags, text, offset)),
  );

  server.registerTool(
    "read_notes",
    {
      title: "Read notes",
      description: "Get the full text of one or more notes by id. Take the ids from search_notes. Ask for a few at a time if they may be long.",
      inputSchema: z.object({ ids: z.array(noteId).min(1).max(20) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ ids }) => json(await notes.readNotes(env.DB, ids)),
  );

  server.registerTool(
    "create_notes",
    {
      title: "Create notes",
      description:
        "Save one or more new notes. All or nothing: if one is invalid, none is saved. Returns the new ids in the same order, and which tags did not exist before. Call list_tags first. To change a note that exists, use update_note.",
      inputSchema: z.object({ notes: z.array(note).min(1).max(20) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (input) => {
      checkSize(input.notes);
      return json(await notes.createNotes(env.DB, input.notes));
    },
  );

  server.registerTool(
    "update_note",
    {
      title: "Update note",
      description:
        "Replace a note. The summary, the text and the tags you send overwrite the old ones and there is no undo, so call read_notes first and send the complete text back, with your changes in it. If read_notes came back cut short, do not update.",
      inputSchema: note.extend({ id: noteId }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, ...input }) => {
      checkSize(input);
      const updated = await notes.updateNote(env.DB, id, input);
      if (!updated) throw new Error(`There is no note ${id}. Nothing was changed.`);
      return json(updated);
    },
  );

  server.registerTool(
    "delete_note",
    {
      title: "Delete note",
      description: "Delete one note for good. There is no undo. Only when the user asks for it.",
      inputSchema: z.object({ id: noteId }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const deleted = await notes.deleteNote(env.DB, id);
      if (!deleted) throw new Error(`There is no note ${id}. Nothing was deleted.`);
      return json({ deleted });
    },
  );

  registerAppTool(
    server,
    "view_library",
    {
      title: "View library",
      description:
        "Show the user their notes as a drawing of an old wizard's library: bookcases are tags and books are notes. For when they ask to see their library or their notes at a glance. Only for the user to look at, so use the other tools to answer questions.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: LIBRARY_URI } },
    },
    async () => {
      const library = await notes.getLibrary(env.DB);
      const count = `${library.total} notes, ${library.tags.length} tags.`;
      return {
        content: [{ type: "text", text: `${count} If this app can't show the drawing, it is also at ${origin}, without the names of the tags.` }],
        structuredContent: library,
      };
    },
  );

  registerAppResource(server, "Library", LIBRARY_URI, { description: "Drawing of the notes as a library" }, async () => ({
    contents: [
      {
        uri: LIBRARY_URI,
        mimeType: RESOURCE_MIME_TYPE,
        text: LIBRARY_HTML.replaceAll("{{origin}}", origin),
        _meta: {
          ui: {
            // The widget may load scripts from this server and nowhere else. See src/scripts.ts.
            csp: { resourceDomains: [origin] },
            availableDisplayModes: ["inline", "fullscreen"],
            prefersBorder: true,
          },
        },
      },
    ],
  }));

  return server;
}

export const mcp = createMcpHandler(createServer);
