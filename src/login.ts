import { env } from "cloudflare:workers";
import { AuthorizationError, CimdFetchError, type ConsentDescription } from "@cloudflare/workers-oauth-provider";

const MIN_LENGTH = 16;
const MAX_ATTEMPTS = 10;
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

// Counts the attempt before it is checked, so parallel guesses can't slip through.
export async function tooManyAttempts(request: Request, purpose = "login") {
  const row = await env.DB.prepare(
    `INSERT INTO attempts (who, count, since) VALUES (?1, 1, ?2)
     ON CONFLICT (who) DO UPDATE SET
       count = CASE WHEN since <= ?2 - ${WINDOW} THEN 1 ELSE count + 1 END,
       since = CASE WHEN since <= ?2 - ${WINDOW} THEN ?2 ELSE since END
     RETURNING count`,
  )
    .bind(`${purpose} ${address(request)}`, now())
    .first<number>("count");
  return row! > MAX_ATTEMPTS;
}

async function isBlocked(request: Request) {
  const count = await env.DB.prepare("SELECT count FROM attempts WHERE who = ? AND since > ?")
    .bind(`login ${address(request)}`, now() - WINDOW)
    .first<number>("count");
  return (count ?? 0) >= MAX_ATTEMPTS;
}

async function forgetAttempts(request: Request) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM attempts WHERE who = ?").bind(`login ${address(request)}`),
    env.DB.prepare("DELETE FROM attempts WHERE since <= ?").bind(now() - WINDOW),
  ]);
}

// For clients that send the passphrase as a bearer token on every request.
export async function isValidBearer(request: Request, token: string) {
  if (await isBlocked(request)) return false;
  if (await isPassphrase(token)) return true;
  await tooManyAttempts(request);
  return false;
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function page(title: string, body: string, status = 200, formTarget = "") {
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
  code { overflow-wrap: anywhere; }
  label { display: block; font-weight: 600; margin: 1.5rem 0 .35rem; }
  input, button { box-sizing: border-box; width: 100%; font: inherit; padding: .7rem .8rem; border-radius: .5rem; }
  input { border: 1px solid var(--line); background: light-dark(#fff, #262522); color: inherit; }
  button { margin-top: .75rem; border: 0; background: light-dark(#1c1b19, #f3f2ec); color: light-dark(#fff, #1c1b19); font-weight: 600; cursor: pointer; }
  :focus-visible { outline: 3px solid #7c6cf0; outline-offset: 2px; }
  .error { color: light-dark(#a3261d, #ff9a90); font-weight: 600; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      // Browsers apply form-action to the redirect after the form too, so the client's address goes in it.
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${formTarget}; frame-ancestors 'none'; base-uri 'none'`,
    },
  });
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
  const name = escape(client.clientName);
  const who = client.clientDomain
    ? `It is published by <strong>${escape(client.clientDomain)}</strong>.`
    : "It registered itself, so its name is not verified.";
  const where = client.redirectIsLoopback
    ? "Access goes to <strong>an app on this computer</strong>."
    : `Access goes to <strong>${escape(client.redirectHost)}</strong>.`;
  return page(
    "Connect",
    `<h1>Let ${name} use your notes?</h1>
     <p>It will be able to read, change and delete all of them.</p>
     <p class="soft">${who} ${where} Go on only if you just asked it to connect.</p>
     <form method="post">
       <label for="passphrase">Passphrase</label>
       <input id="passphrase" name="passphrase" type="password" autocomplete="current-password" required autofocus>
       ${error && `<p class="error" role="alert">${escape(error)}</p>`}
       <button>Connect</button>
     </form>`,
    status,
    new URL(client.redirectUri).origin,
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

    if (await tooManyAttempts(request)) {
      return loginPage(client, "Too many attempts. Wait 15 minutes and try again.", 429);
    }
    const guess = (await request.formData()).get("passphrase");
    if (typeof guess !== "string" || !(await isPassphrase(guess))) {
      return loginPage(client, "That is not the passphrase.", 401);
    }
    await forgetAttempts(request);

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
