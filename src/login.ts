import { env } from "cloudflare:workers";
import { AuthorizationError, CimdFetchError, type ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { scriptUrl } from "./scripts";

const MIN_LENGTH = 16;
const MAX_ATTEMPTS = 10;
const MAX_REGISTRATIONS = 5;
const WINDOW = 15 * 60; // seconds

export function hasPassphrase() {
  return (env.PASSPHRASE ?? "").length >= MIN_LENGTH;
}

async function sha256(text: string) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

// Hashing first makes both sides the same length, so the comparison takes the same time for any guess.
export async function isPassphrase(guess: string) {
  if (!hasPassphrase()) return false;
  return crypto.subtle.timingSafeEqual(await sha256(guess.normalize("NFC")), await sha256(env.PASSPHRASE.normalize("NFC")));
}

// Saved with each session. When the passphrase changes it stops matching, and the session ends.
export async function passphraseId() {
  const hash = new Uint8Array(await sha256(`yabs session ${env.PASSPHRASE}`));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function address(request: Request) {
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  if (!ip.includes(":")) return ip;
  // One home or server usually gets a whole IPv6 /64, so count it as one address.
  const [left, right] = ip.split("::");
  const head = left.split(":");
  if (right !== undefined) while (head.length < 4) head.push("0");
  return head.slice(0, 4).join(":");
}

const now = () => Math.floor(Date.now() / 1000);

// Counts the attempt before it is checked, so parallel guesses in the login form can't slip through.
async function countAttempt(who: string) {
  const count = await env.DB.prepare(
    `INSERT INTO attempts (who, count, since) VALUES (?1, 1, ?2)
     ON CONFLICT (who) DO UPDATE SET
       count = CASE WHEN since <= ?2 - ${WINDOW} THEN 1 ELSE count + 1 END,
       since = CASE WHEN since <= ?2 - ${WINDOW} THEN ?2 ELSE since END
     RETURNING count`,
  )
    .bind(who, now())
    .first<number>("count");
  return count!;
}

async function isBlocked(who: string) {
  const count = await env.DB.prepare("SELECT count FROM attempts WHERE who = ? AND since > ?")
    .bind(who, now() - WINDOW)
    .first<number>("count");
  return (count ?? 0) >= MAX_ATTEMPTS;
}

async function forgetAttempts(who: string) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM attempts WHERE who = ?").bind(who),
    env.DB.prepare("DELETE FROM attempts WHERE since <= ?").bind(now() - WINDOW),
  ]);
}

// For clients that send the passphrase as a bearer token on every request.
export async function isValidBearer(request: Request, token: string) {
  const who = address(request);
  const valid = await isPassphrase(token);
  if (await isBlocked(who)) return false;
  if (!valid) await countAttempt(who);
  return valid;
}

// Every registration is stored, and the free plan allows 1,000 writes a day. The limit is for the whole
// server, so strangers can use up registrations but never the writes that keep the owner logged in.
export async function canRegister(client: object) {
  if (JSON.stringify(client).length > 5000) return false;
  return (await countAttempt("registrations")) <= MAX_REGISTRATIONS;
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function page(title: string, body: string, status = 200, library = "") {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · YABS</title>
<style>
  :root { color-scheme: light dark; --line: light-dark(#d5d3cb, #45443f); --soft: light-dark(#6b6a64, #a5a39a); }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.5 system-ui, sans-serif;
    background: light-dark(#f7f6f2, #1c1b19); color: light-dark(#1c1b19, #f3f2ec); }
  main { width: min(24rem, calc(100vw - 3rem)); padding: 2rem 0; }
  h1 { font-size: 1.4rem; line-height: 1.25; margin: 0 0 .75rem; }
  p { margin: 0 0 1rem; }
  small, .soft { color: var(--soft); }
  a { color: inherit; }
  code { overflow-wrap: anywhere; }
  label { display: block; font-weight: 600; margin: 1.5rem 0 .35rem; }
  input, button { box-sizing: border-box; width: 100%; font: inherit; padding: .7rem .8rem; border-radius: .5rem; }
  input { border: 1px solid var(--line); background: light-dark(#fff, #262522); color: inherit; }
  button { margin-top: .75rem; border: 0; background: light-dark(#1c1b19, #f3f2ec); color: light-dark(#fff, #1c1b19); font-weight: 600; cursor: pointer; }
  :focus-visible { outline: 3px solid #7c6cf0; outline-offset: 2px; }
  /* The home page is the library, as tall as it can be, with a few words below. On a wide screen they go at the side. */
  #library { overflow: hidden; background: light-dark(#7fa9d6, #090818); -webkit-tap-highlight-color: transparent; }
  .home { height: 100svh; min-height: 28rem; grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); place-items: stretch; font-size: .8125rem; }
  .home main { width: auto; padding: .75rem 1rem 1rem; text-align: center; }
  .home h1 { font-size: 1rem; margin: 0 0 .25rem; }
  .home p { margin: 0 0 .35rem; }
  .home code { display: inline-block; font-size: .875rem; padding: .3rem .6rem; border: 1px solid var(--line); border-radius: .4rem; user-select: all; }
  @media (orientation: landscape) {
    .home { min-height: 0; grid-template: minmax(0, 1fr) / minmax(0, 1fr) clamp(12rem, 22vw, 19rem); }
    .home main { align-self: center; max-height: 100%; box-sizing: border-box; overflow-y: auto; padding: 1rem 1.5rem; text-align: left; }
    .home p { margin-bottom: .75rem; }
  }
  .error { color: light-dark(#a3261d, #ff9a90); font-weight: 600; }
</style>
</head>
<body${library && ' class="home"'}>${library && `<div id="library" data-library="${escape(library)}"></div><script src="${scriptUrl("/library.js")}" defer></script>`}<main>${body}</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "x-robots-tag": "noindex",
      // No form-action: browsers would also apply it to the redirect back to the client, and block it.
      "content-security-policy": `default-src 'none'; script-src ${library ? "'self'" : "'none'"}; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
    },
  });
}

export function homePage(origin: string, library: string) {
  return page(
    "Running",
    `<h1>YABS is running</h1>
     <p>Connect your AI to this address:</p>
     <p><code>${origin}/mcp</code></p>
     <p class="soft">It will ask for your passphrase.</p>
     <p class="soft"><small>Made by waifu_engineer. If we ever meet, you owe me <a href="https://ko-fi.com/waifu_engineer">a beer</a>.
     <a href="https://github.com/waifuengineer/YetAnotherBrainSystem">Source code and updates on GitHub</a></small></p>`,
    200,
    library,
  );
}

export function setupPage() {
  return page(
    "Almost ready",
    `<h1>YABS needs a passphrase</h1>
     <p>Set the secret <code>PASSPHRASE</code> on this Worker, with at least ${MIN_LENGTH} characters. Until then nobody can connect.</p>`,
    503,
  );
}

function loginPage(client: ConsentDescription, error = "", status = 200) {
  // The app picks its own name, so it can't be long enough to push the rest of the page away.
  const name = escape(client.clientName.replace(/[\p{C}\p{Z}]+/gu, " ").trim().slice(0, 60));
  const who = client.clientDomain
    ? `It is published by <strong>${escape(client.clientDomain)}</strong>.`
    : "It registered itself, so its name is not verified.";
  const where = client.redirectIsLoopback
    ? "Access goes to <strong>an app on this computer</strong>."
    : `Access goes to <strong>${escape(client.redirectHost)}</strong>.`;
  return page(
    "Connect",
    `<h1>Let “${name}” use your notes?</h1>
     <p>It will be able to read, change and delete all of them.</p>
     <p class="soft">${who} ${where} Go on only if you just asked it to connect.</p>
     <form method="post">
       <label for="passphrase">Passphrase</label>
       <input id="passphrase" name="passphrase" type="password" autocomplete="current-password" required autofocus>
       ${error && `<p class="error" role="alert">${escape(error)}</p>`}
       <button>Connect</button>
     </form>`,
    status,
  );
}

export async function authorize(request: Request) {
  if (!hasPassphrase()) return setupPage();
  if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  try {
    // Both the page and the form get the OAuth request from the address, and both validate it.
    const oauthRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);
    const client = await env.OAUTH_PROVIDER.describeConsent(oauthRequest);
    if (request.method === "GET") return loginPage(client);

    const who = address(request);
    if ((await isBlocked(who)) || (await countAttempt(who)) > MAX_ATTEMPTS) {
      return loginPage(client, "Too many attempts. Wait 15 minutes and try again.", 429);
    }
    const guess = (await request.formData().catch(() => null))?.get("passphrase");
    if (typeof guess !== "string" || !(await isPassphrase(guess))) {
      return loginPage(client, "That is not the passphrase.", 401);
    }
    await forgetAttempts(who);

    const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
      request: oauthRequest,
      userId: "owner",
      metadata: {},
      scope: oauthRequest.scope,
      props: { passphraseId: await passphraseId() },
    });
    return new Response(null, { status: 302, headers: { location: redirectTo, "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) {
      return new Response(null, { status: 302, headers: { location: error.redirectTo } });
    }
    if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
      const reason = error instanceof AuthorizationError ? error.description : "The app's identity document could not be read.";
      return page("Can't connect", `<h1>This app can't connect</h1><p>${escape(reason)}</p>`, 400);
    }
    throw error;
  }
}
