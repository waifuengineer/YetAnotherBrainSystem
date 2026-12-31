# YABS (Yet Another Brain System)

A second brain your AI can actually read. Markdown notes over [MCP](https://modelcontextprotocol.io), hosted by you, free, on Cloudflare.

Reading this in a copy? The original lives at [waifuengineer/YetAnotherBrainSystem](https://github.com/waifuengineer/YetAnotherBrainSystem). Stars go there.

## Why

Your notes live in one app and your AI lives in another. To use them together you end up pasting the same things into every chat, or handing over the whole folder and hoping the right page gets read.

YABS turns that around. Your AI writes the notes, tags them and finds them again, and every AI you use shares the same ones: on your phone, on your computer, in the terminal.

- **It reads only what it needs.** The AI looks at the tags, then at the summaries, then opens the few notes that matter. A thousand recipes don't get in the way of a question about work.
- **It's yours.** Your notes are in your own Cloudflare account, behind your own passphrase. There is no company in the middle and nothing to subscribe to.
- **It's small.** Notes, tags and eight tools. No vectors, no API keys, no server to look after.

You can ask it things like:

> Save this recipe in my notes.

> What did I do with Python before 2020?

> Here's a job posting. Build me a resume from my notes.

> Show me my library.

The last one draws your notes right in the chat as an old wizard's library, in the apps that support [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview). Each note is a book, on the shelf of each of its tags. Your AI puts tags of the same kind together, like `python` and `rust`, and each of those sections gets a bookcase that grows with it. To change one, say "put rust with the languages", or "rename js to javascript". The weather outside changes each time. There are cats, and you can pet the one that walks around. It also comes with two skills, one for taking good notes and one for building a resume, for the clients that load [skills over MCP](https://modelcontextprotocol.io/seps/2640-skills-extension).

<table>
  <tr>
    <td align="center" width="50%"><img src="images/10-notes.png" alt="A small stone room on a floating rock, by day, with four small bookcases, a fireplace and a few cats"><br>10 notes</td>
    <td align="center" width="50%"><img src="images/100-notes.png" alt="Two floors of labeled bookcases on a snowy night, with a crystal ball and a globe"><br>100 notes</td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="images/1000-notes.png" alt="A huge library, many floors high, under the northern lights, with a dragon asleep on its gold"><br>1,000 notes</td>
  </tr>
</table>

## Install

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account. Then pick one way.

### With one button

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/waifuengineer/YetAnotherBrainSystem)

For this one you also need a GitHub or GitLab account. The button copies this repo there, creates the database and asks for two things.

**Your passphrase.** Use at least 16 characters, like four random words joined with dashes. Anyone who has it can read, change and delete all your notes.

**`SHOW_SECTIONS`.** Your home page is public and shows your library. The box comes filled with `true`, though you only see dots: the names of your sections show on its bookcases. Write `false` to hide them.

Check **Create private Git repository** if you want your copy to be private.

### By hand

You need [Node.js](https://nodejs.org) 22.19 or newer.

```sh
git clone https://github.com/waifuengineer/YetAnotherBrainSystem.git
cd YetAnotherBrainSystem
npm install
npx wrangler login
npm run deploy
npx wrangler secret put PASSPHRASE
```

`npm run deploy` creates the database and prints your address. The last command asks for your passphrase, and until you set it nobody can get in.

### Check that it works

Open your address in a browser, something like `https://yabs.your-name.workers.dev`. It should say that YABS is running and show the address to connect, which ends in `/mcp`.

That page is public, and it also shows your library: how many notes you have, how many are in each tag, and the names of your sections, like "work" or "recipes". It never shows your notes or the names of your tags. You can [hide the sections too](#good-to-know).

## Connect your AI

### Claude (web, desktop and phone)

1. Go to **Customize > Connectors** and choose **Add custom connector**. You do this once, on the web or the desktop app, and it also shows up on your phone.
2. Paste your address, with `/mcp` at the end.
3. Connect, and type your passphrase on the page that opens.

### Claude Code

```sh
claude mcp add --transport http --scope user yabs https://yabs.your-name.workers.dev/mcp
```

Then run `/mcp` inside Claude Code, choose **yabs** and log in.

### Codex

```sh
codex mcp add yabs --url https://yabs.your-name.workers.dev/mcp
```

It opens the login page by itself. If it doesn't, run `codex mcp login yabs`.

### Anything else

Any client that speaks MCP over HTTP works. If it can open a browser to log in, the address is enough. If it can't, send the passphrase in a header:

```
Authorization: Bearer your-passphrase
```

For that header, use only letters, numbers and dashes in your passphrase.

## Update

Your copy doesn't change by itself. Updating only changes the code: your notes stay in the database.

### If you used the button

Cloudflare leaves GitHub Actions out of the copy it makes, so you add the update button once:

1. Open this README **in your own copy**, click [Add the update button](../../new/main?filename=.github/workflows/update.yml&value=name%3A%20Update%20YABS%0Aon%3A%20workflow_dispatch%0Apermissions%3A%0A%20%20contents%3A%20write%0Ajobs%3A%0A%20%20update%3A%0A%20%20%20%20if%3A%20github.repository%20%21%3D%20%27waifuengineer%2FYetAnotherBrainSystem%27%0A%20%20%20%20runs-on%3A%20ubuntu-latest%0A%20%20%20%20steps%3A%0A%20%20%20%20%20%20-%20uses%3A%20actions%2Fcheckout%40v5%0A%20%20%20%20%20%20%20%20with%3A%0A%20%20%20%20%20%20%20%20%20%20fetch-depth%3A%200%0A%20%20%20%20%20%20-%20run%3A%20%7C%0A%20%20%20%20%20%20%20%20%20%20git%20fetch%20https%3A%2F%2Fgithub.com%2Fwaifuengineer%2FYetAnotherBrainSystem.git%20main%0A%20%20%20%20%20%20%20%20%20%20git%20show%20FETCH_HEAD%3Aupdate.sh%20%3E%20..%2Fupdate.sh%0A%20%20%20%20%20%20%20%20%20%20bash%20..%2Fupdate.sh%0A%20%20%20%20%20%20%20%20%20%20git%20push%0A), and then **Commit changes**.
2. From then on, go to **Actions > Update YABS > Run workflow**. Cloudflare deploys the new version when it finishes.

If you changed the same part of a file that the update changes, it stops, tells you which file, and leaves your copy as it was.

No GitHub Actions, or your copy is on GitLab? Run this inside a clone of your copy, and it does the same:

```sh
git fetch https://github.com/waifuengineer/YetAnotherBrainSystem.git main
git show FETCH_HEAD:update.sh | bash
git push
```

### If you installed it by hand

```sh
git pull --autostash
npm install
npm run deploy
```

### After updating from a version with no sections

All your tags start in one bookcase, MISC. Ask your AI once: "arrange my tags in sections". If it doesn't find how, disconnect YABS and connect it again, so that it sees the new tool.

The names of the sections show on your home page, which is public. To hide them, set [`SHOW_SECTIONS`](#good-to-know) to `false` before you ask.

## Good to know

The commands here run inside a copy of the repo, after `npm install` and `npx wrangler login`. If you used the button, clone the copy it made in your account.

- **Forgot your passphrase, or shared it by mistake?** Set a new one with `npx wrangler secret put PASSPHRASE`, or in the Cloudflare dashboard under your Worker's **Settings > Variables and Secrets**. Every connected app is logged out.
- **Want to hide the names of your sections from the home page?** In the Cloudflare dashboard, under your Worker's **Settings > Variables and Secrets**, set `SHOW_SECTIONS` to `false`, and add it if it isn't there. Or run `npx wrangler secret put SHOW_SECTIONS` and type `false`. It stays that way after updates. Your AI still shows them to you in the chat.
- **Did the AI wreck a note?** There is no undo in YABS, but Cloudflare can take the whole database back to any minute of the last 7 days: `npx wrangler d1 time-travel restore DB --timestamp=2026-01-31T10:00:00Z`. Everything saved after that moment is lost.
- **Want a copy of everything?** `npx wrangler d1 export DB --remote --output=notes.sql`
- **How much is free?** On Cloudflare's free plan, 100,000 requests a day and 500 MB of notes. One person won't get near that.

## Development

```sh
cp .dev.vars.example .dev.vars   # and write a passphrase in it
npm run dev                      # http://localhost:8787
npm test
```

[SPEC.md](SPEC.md) explains how it works and what was left out on purpose.

## License

[Beerware](LICENSE). Do whatever you want with it. If it's useful to you, [buy me a beer](https://ko-fi.com/waifu_engineer).
