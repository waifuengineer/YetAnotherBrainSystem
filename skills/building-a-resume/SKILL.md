---
name: building-a-resume
description: Build a resume for one job posting from the user's own notes in YABS. Use it when the user shares a job posting, or asks for a resume, a CV or a cover letter based on their experience.
---

# Building a resume

Three calls bring in what matters and leave the rest of the notes alone.

## 1. Read the posting

List what it asks for: role, required skills, nice-to-have skills, industry, language. If the user gave no posting, ask for it or for the kind of role.

## 2. Find the notes

1. `list_tags`: pick the tags for work, projects, education and each skill in the posting. Tags may be in another language than the posting.
2. `search_notes` with all those tags together, up to 20 per call. It returns the notes that have any of them. Get the next page if `total` says there are more.
3. `read_notes` with the ids whose summaries fit the posting, plus the most recent jobs even when they fit less, so the timeline has no holes.

## 3. Write it

- Use only what the notes say. Never invent a job, a date, a number or a skill. When the posting asks for something that isn't in the notes, leave it out and tell the user.
- Order jobs from newest to oldest. Take the dates from the summary or the text, never from `created_at`.
- Give the most room to what matches the posting, and use the posting's own words when they are true.
- Start each bullet with what was done and what came of it, with the number if the notes have one.
- Keep it to one page for less than ten years of experience, two at most.
- Write in the language of the posting, unless the user asks for another.

## 4. Hand it over

Give the resume in the format the user asked for. Then list, briefly, what the posting asks for that the notes don't cover, and any date or fact to confirm. If the user answers with something new, offer to save it as a note.
