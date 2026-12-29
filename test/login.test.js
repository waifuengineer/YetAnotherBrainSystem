import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import { PASSPHRASE, startServer } from "./server.js";

const REDIRECT = "https://client.example/callback";
let server, clientId;

before(async () => (server = await startServer(8792)));
after(() => server?.close());

const post = (path, body, headers = {}) => fetch(server.url + path, { method: "POST", body, headers, redirect: "manual" });
const form = (fields) => new URLSearchParams(fields);

function register(redirect_uris, client_name = `Test <b>app</b>${" padding".repeat(50)}`) {
  const body = JSON.stringify({ client_name, redirect_uris, token_endpoint_auth_method: "none" });
  return post("/register", body, { "content-type": "application/json" });
}

function ping(token) {
  const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_tags", arguments: {} } });
  const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (token) headers.authorization = `Bearer ${token}`;
  return post("/mcp", body, headers);
}

function authorizePath(verifier, changes = {}) {
  const params = {
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    state: "abc",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    resource: `${server.url}/mcp`,
    ...changes,
  };
  for (const key in params) if (params[key] === undefined) delete params[key];
  return `/authorize?${form(params)}`;
}

async function connect() {
  const verifier = randomBytes(32).toString("base64url");
  const response = await post(authorizePath(verifier), form({ passphrase: PASSPHRASE }));
  assert.equal(response.status, 302);
  const back = new URL(response.headers.get("location"));
  assert.equal(back.origin + back.pathname, REDIRECT);
  assert.equal(back.searchParams.get("state"), "abc");
  return { code: back.searchParams.get("code"), verifier };
}

const exchange = ({ code, verifier }) =>
  post("/token", form({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECT }));
const refresh = (refresh_token) => post("/token", form({ grant_type: "refresh_token", refresh_token, client_id: clientId }));

test("tells clients where to log in", async () => {
  const response = await ping();
  assert.equal(response.status, 401);
  const metadata = response.headers.get("www-authenticate").match(/resource_metadata="([^"]+)"/)[1];
  assert.equal((await (await fetch(metadata)).json()).resource, `${server.url}/mcp`);
  const provider = await (await fetch(`${server.url}/.well-known/oauth-authorization-server`)).json();
  assert.equal(provider.client_id_metadata_document_supported, true);
  assert.deepEqual(provider.code_challenge_methods_supported, ["S256"]);
  assert.ok(provider.token_endpoint_auth_methods_supported.includes("none"));
});

test("shows who is asking, without running what they send", async () => {
  clientId = (await (await register([REDIRECT])).json()).client_id;
  const response = await fetch(server.url + authorizePath("x"));
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /client\.example/);
  assert.ok(!html.includes("<b>app"));
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.ok(html.match(/<h1>(.*)<\/h1>/)[1].length < 120);
});

test("goes from passphrase to notes", async () => {
  const login = await connect();
  const tokens = await (await exchange(login)).json();
  assert.equal(tokens.expires_in, 3600);
  assert.equal((await ping(tokens.access_token)).status, 200);

  const renewed = await (await refresh(tokens.refresh_token)).json();
  assert.notEqual(renewed.refresh_token, tokens.refresh_token);
  assert.equal((await ping(renewed.access_token)).status, 200);

  // A code works once. Using it again ends the session it opened.
  assert.equal((await exchange(login)).status, 400);
  assert.equal((await ping(renewed.access_token)).status, 401);
});

test("refuses what does not match", async () => {
  assert.equal((await fetch(server.url + authorizePath("x", { redirect_uri: "https://evil.example/callback" }), { redirect: "manual" })).status, 400);
  assert.equal((await fetch(server.url + authorizePath("x", { client_id: "nobody" }), { redirect: "manual" })).status, 400);
  const noPkce = await fetch(server.url + authorizePath("x", { code_challenge: undefined }), { redirect: "manual" });
  assert.match(noPkce.headers.get("location"), /^https:\/\/client\.example\/callback\?error=/);
  assert.equal((await exchange({ ...(await connect()), verifier: "wrong".repeat(10) })).status, 400);
  assert.equal((await register(["http://evil.example/callback"])).status, 400);
  assert.equal((await register(["javascript:alert(1)"])).status, 400);
  assert.equal((await ping("owner:made:up")).status, 401);
  assert.equal((await ping("")).status, 401);
});

test("limits what strangers can store", async () => {
  assert.equal((await register([REDIRECT], "x".repeat(5000))).status, 429);
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await register([REDIRECT])).status);
  assert.equal(statuses.at(-1), 429);
});

test("accepts the passphrase as a bearer token", async () => {
  assert.equal((await ping(PASSPHRASE)).status, 200);
  assert.equal((await ping(`${PASSPHRASE}x`)).status, 401);
});

test("ends every session when the passphrase changes", async () => {
  const tokens = await (await exchange(await connect())).json();
  await server.restart("another-long-passphrase");
  const response = await ping(tokens.access_token);
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate"), /resource_metadata=/);
  const renewed = await refresh(tokens.refresh_token);
  assert.equal(renewed.status, 400);
  assert.equal((await renewed.json()).error, "invalid_grant");
});

test("refuses to work with a short passphrase", async () => {
  await server.restart("short");
  assert.equal((await fetch(server.url)).status, 503);
  assert.equal((await fetch(server.url + authorizePath("x"))).status, 503);
  assert.equal((await ping("short")).status, 401);
  await server.restart(PASSPHRASE);
});

test("makes an address wait after ten wrong passphrases, however it sends them", async () => {
  const guess = () => post(authorizePath("x"), form({ passphrase: "wrong" }));
  assert.equal((await guess()).status, 401);
  await Promise.all(Array.from({ length: 5 }, () => ping("wrong-token")));
  const statuses = (await Promise.all(Array.from({ length: 10 }, guess))).map((response) => response.status);
  assert.ok(statuses.includes(429));
  assert.equal((await post(authorizePath("x"), form({ passphrase: PASSPHRASE }))).status, 429);
  assert.equal((await ping(PASSPHRASE)).status, 401);
});
