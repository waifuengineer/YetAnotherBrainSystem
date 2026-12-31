---
name: taking-notes
description: How to save and update notes in YABS so they can be found later. Use it when the user asks to save, write down, remember or change something in their notes, or hands over a lot of material to turn into notes.
---

# Taking notes

A later search shows only summaries and tags. If the summary is vague or the tags are new inventions, the note is lost.

## Before you save

1. Call `list_tags`. Use the tags that already exist, in their exact spelling.
2. Call `search_notes` with the tags that fit. If a note about the same thing exists, update it instead of saving a second one.
3. Invent a tag only when nothing in the catalog fits and other notes could use it too. `python` and `work` are tags. `meeting-with-ana-on-tuesday` is not.

## One note, one subject

Split long material into one note per job, project, recipe, person or idea. Send them together in one `create_notes` call, up to 20 at a time.

## The summary

Write one to three sentences that make sense without the note:

- Start with what it is and its name.
- Put in the year or the years when it happened. `created_at` only says when the note was saved.
- Add the two or three facts someone would search for.

Good: "Backend developer at Acme Logistics, 2014 to 2016. Built the shipment tracking API in Python and Django."

Bad: "Notes about my old job."

## The text

Write markdown, in the user's language, and keep every fact they gave: names, numbers, dates, links. Don't add facts they didn't give. If something important is missing, like the year, ask once.

## Changing a note

`update_note` replaces everything and there is no undo.

1. Call `read_notes` to get the note as it is. If the text comes back cut short, stop and tell the user.
2. Make the change and keep the rest word for word.
3. Send the complete text, a summary that is still true, and all the tags.

## After you save

If the save made new tags, put them in a section with `update_tags`. A section is a bookcase in the user's library, and it holds tags of the same kind: `python` and `rust` go in `code`, `bread` and `desserts` in `recipes`.

- Reuse the sections that `list_tags` shows. Make a new one only when none fits and other tags could go there too.
- Keep them few and broad, 5 to 10 in all, with one short word each.
- Anyone can see the names of the sections on YABS's home page, unless the user turned that off. Use neutral words like `work` or `recipes`, never a person, a client, a company or anything private. When in doubt, leave the tag in `misc`.
- You choose the section. Rename a tag or join two only when the user asks, because joining can't be undone.

Then tell the user what you saved in one line, and name any tag that is new.
