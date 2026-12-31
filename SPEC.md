# YABS spec

Personal markdown notes that any AI can read and write over MCP. One owner per deployment, hosted on Cloudflare's free plan. No server to rent, no accounts, no embeddings, no versioning.

The AI you connect writes the notes: it sends the summary, the text and the tags. YABS only stores them and finds them again.

## Pieces

| Piece | Job |
| --- | --- |
| Cloudflare Worker | Serves MCP at `/mcp`, the login page at `/authorize` and a public home page at `/` |
| D1 (SQLite) | Notes, tags and failed login counts |
| KV | OAuth clients and tokens. The OAuth library needs it |

## Data

- `notes`: `id`, `summary`, `text`, `created_at`, `updated_at`
- `tags`: `id`, `name`, `section`
- `notes_tags`: `note_id`, `tag_id`

There is no "date this note is about" column. `created_at` is when the note was saved, so when the year matters it goes in the summary: "Backend developer at Acme, 2014".

Tag names are stored in lowercase, without a leading `#`, and with `-` instead of spaces, so `Python`, `#python` and `python` are the same tag. Sections too.

A section groups tags of the same kind, like `code` or `recipes`, and only the library uses it. The AI chooses it, because it knows that `python` and `rust` are both languages and the notes don't say so. A tag with no section is in `misc`.

## Tools

| Tool | Input | Returns |
| --- | --- | --- |
| `list_tags` | nothing | Every tag in use, with its section and its number of notes |
| `search_notes` | `tags?`, `text?`, `offset?` | id, summary, tags and dates. Never the text. 100 per page |
| `read_notes` | `ids` (up to 20) | Full notes |
| `create_notes` | `notes` (up to 20) | The new ids, in the same order |
| `update_note` | `id`, `summary`, `text`, `tags` | The note's id and tags |
| `delete_note` | `id` | What was deleted |
| `update_tags` | `tags` (up to 200): `tag`, `section?`, `name?` | How many it changed, and which ones joined another |
| `view_library` | nothing | A short count. The drawing is a widget |

- `search_notes` with several tags returns notes that have any of them. Every word in `text` must appear in the summary or the text, in any case, with its accents.
- `create_notes` is all or nothing. If one note is wrong, none is saved and the error says which one.
- `update_note` replaces the whole note.
- `update_tags` moves tags to a section, renames them on every note, or both. All or nothing: if a tag doesn't exist, nothing changes and the error says which. A tag that gets the name of another one joins it, and the one that already had the name keeps its section unless the call gives a new one.
- When a save makes new tags, its answer names them and asks for their section.
- A note holds up to 50,000 characters, so an AI can read it back whole before it changes it.

Reading takes three calls: the tag catalog, the summaries for some tags, then the full text of the notes that matter.

## Drawing the library

The library is for showing off, not for finding notes. It is an isometric room in pixel art, the kind an old wizard would have. Each note is a book on the shelf of each of its tags, and each section has its own bookcases, with a color for each tag. A bookcase starts with 2 shelves and grows to 5, with 10 books each, and they fill from the middle up and down. When it is full, the section opens another one next to it. The number of notes also brings things in, once there is floor for them: a cauldron from 10 notes, a telescope from 100, a dragon from 1,000.

On a wide screen the bookcases spread along the walls. On a tall one, like a phone, they go up and the room is a tower. In both, the bookcases of a section stay together. It has room waiting for its next ones, so most notes move nothing. When it outgrows its place, with 2, 3, 5, 7, 10 or 13 bookcases, some others move too: about one save in 25 on the way to 1,000 notes.

Somebody lives there. A cat walks around the furniture, naps and jumps to the windows, and it likes to be petted: tap it. A broom sweeps, a book flies out of its shelf now and then, and a raven, or an owl at night, brings a letter. All of it depends only on the time, so nothing is kept between one frame and the next.

The biggest sections are placed first, near the corner, and the oldest first among equals. There is room for about 300 bookcases.

- In the chat, `view_library` is an [MCP App](https://modelcontextprotocol.io/extensions/apps/overview). Each bookcase has a label with its section, and there is a button to hide them. Where the chat app allows downloads, another one saves the picture.
- The home page shows the same room to anyone. It is most of the page: as tall as it can be with the address below, or at the left of the address on a wide screen. It gets the number of notes of each tag and the name of its section, never the name of the tag. With `SHOW_SECTIONS` set to `false`, it gets a number for the section and there are no labels. Any word that isn't `true` hides them too, and without the variable, or with it empty, they show. Sections are public by default, so the tools ask the AI for broad and neutral names. The Worker keeps the numbers in memory for 5 minutes, so that reloading the page doesn't spend the free plan's daily reads.

It is plain JavaScript with no libraries, in `src/library/`. The browser draws it: with 1,000 notes it takes a second or more, and the free plan gives the Worker 10 ms. `src/library.html` is the page of the widget. The address of each script ends in a hash of its text, so browsers keep it and still get a new version at once. It paints 10 times a second, and 5 after two minutes without touching the page. It stops when it is off screen, and for people who ask for reduced motion.

Day and night follow the light or dark theme. The weather is drawn at random each time the library opens: clear, rain, storm, snow, fog, or a rare one, which is a rainbow by day and northern lights by night. It stays outside, so the books and the labels are always easy to see. The clouds drift, the stars twinkle and once in a while one falls. Lightning is one soft flash every 11 seconds or so, and there is none for people who ask for reduced motion.

## Skills

Served through the MCP Skills extension. Not every client loads them, so the tools must work without them.

- `taking-notes`: a good summary, the year in it, checking the catalog before inventing a tag, and a section for the new ones.
- `building-a-resume`: from a job posting to a resume, using the three-call flow.

## Updates

The deploy button makes a copy with no shared history and no `.github` folder. `update.sh` finds the version a copy has, by looking for the most similar one, and applies what changed since then as one commit. The "Update YABS" action only fetches the newest `update.sh` and runs it, so the file people add to their copy doesn't have to change.

The code is deployed before the database changes, because the first deploy is what creates the database. So new code has to work with the old tables for a moment. Until `tags` has its `section` column, every tag counts as having none.

`SHOW_SECTIONS` is not in `wrangler.jsonc`, because each deploy would write that value again over the one a person chose. The deploy button asks for it as a secret, and secrets stay after a deploy. `keep_vars` does the same for people who add it in the dashboard as plain text.

## Login

One passphrase, stored as the Worker secret `PASSPHRASE`. It must have at least 16 characters. Without it the server refuses every request.

- **OAuth**, for Claude, Claude Code, Codex and most clients. The client opens a page that asks for the passphrase. OAuth 2.1 with PKCE, through `@cloudflare/workers-oauth-provider`. Clients identify themselves with a metadata document (CIMD) or register (DCR).
- **Bearer token**, for scripts and clients with no browser: `Authorization: Bearer <passphrase>`.

Rules:

- The login page shows which app is asking and which host gets the access.
- Redirect URIs must match what the client declared. Loopback redirects may use any port.
- Access tokens last 1 hour. A session ends after 30 days without use.
- Changing the passphrase ends every session.
- After 10 wrong passphrases in 15 minutes, that IP address (or IPv6 /64) has to wait.
- The whole server accepts 5 app registrations (DCR) every 15 minutes. Each one is a KV write, and the free plan has 1,000 a day.

An attacker with many addresses gets around the wait, which is why short passphrases are refused.

## Out of scope

Several users, a web editor, sharing, attachments, vector search and note history. D1 keeps [7 days of restore points](https://developers.cloudflare.com/d1/reference/time-travel/) on the free plan, for the whole database.
