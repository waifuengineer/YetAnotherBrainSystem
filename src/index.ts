import { env } from "cloudflare:workers";
import { OAuthError, OAuthProvider, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import appSdk from "../node_modules/@modelcontextprotocol/ext-apps/dist/src/app-with-deps.js";
import { drawing } from "./drawing";
import { authorize, canRegister, hasPassphrase, homePage, isValidBearer, passphraseId, setupPage } from "./login";
import { mcp } from "./mcp";
import { getLibrary } from "./notes";

declare global {
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      OAUTH_KV: KVNamespace;
      PASSPHRASE: string;
      OAUTH_PROVIDER: OAuthHelpers;
    }
  }
}

type Props = { passphraseId: string };

const DAY = 24 * 60 * 60;

function createProvider(origin: string) {
  const resource = `${origin}/mcp`;
  return new OAuthProvider<Cloudflare.Env>({
    apiRoute: "/mcp",
    apiHandler: { fetch: (request, _env, ctx) => handleMcp(request, ctx.props as Props, origin) },
    defaultHandler: { fetch: (request) => handleRest(request as Request) },
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/token",
    clientRegistrationEndpoint: "/register",
    clientIdMetadataDocumentEnabled: true,
    // Keeping a copy would let anyone use up the free plan's daily writes just by opening /authorize.
    clientIdMetadataDocumentFallback: false,
    resourceMetadata: { resource, authorization_servers: [origin], resource_name: "YABS" },
    accessTokenTTL: 60 * 60,
    refreshTokenTTL: 30 * DAY,
    refreshTokenIdleTTL: 30 * DAY,

    clientRegistrationCallback: async ({ clientMetadata }) => {
      if (!(await canRegister(clientMetadata))) {
        return { code: "temporarily_unavailable", description: "Too many registrations. Try again in 15 minutes.", status: 429 };
      }
    },

    tokenExchangeCallback: async ({ props }) => {
      if (props.passphraseId !== (await passphraseId())) {
        throw new OAuthError("invalid_grant", { description: "The passphrase changed. Connect again." });
      }
    },

    resolveExternalToken: async ({ token, request }) => {
      if (!(await isValidBearer(request, token))) return null;
      return { props: { passphraseId: await passphraseId() }, audience: resource };
    },
  });
}

async function handleMcp(request: Request, props: Props, origin: string) {
  if (!hasPassphrase() || props.passphraseId !== (await passphraseId())) {
    return Response.json(
      { error: "invalid_token", error_description: "The passphrase changed. Connect again." },
      {
        status: 401,
        headers: {
          "www-authenticate": `Bearer error="invalid_token", resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`,
        },
      },
    );
  }
  return mcp.fetch(request);
}

async function handleRest(request: Request) {
  const { pathname, origin } = new URL(request.url);
  if (pathname === "/authorize") return authorize(request);
  if (pathname === "/app-sdk.js") {
    // The MCP Apps library for the library widget. It holds nothing private, and the widget runs on the chat app's domain.
    const headers = { "content-type": "text/javascript", "access-control-allow-origin": "*", "cache-control": "public, max-age=86400" };
    return new Response(appSdk, { headers });
  }
  if (pathname === "/library.js") {
    return new Response(drawing, { headers: { "content-type": "text/javascript", "cache-control": "public, max-age=3600" } });
  }
  if (pathname !== "/") return new Response("Not found", { status: 404 });
  if (!hasPassphrase()) return setupPage();
  // If the database fails, the page still says the address.
  return homePage(origin, await publicLibrary().catch(() => kept.library));
}

// Anyone can open the home page, so it gets numbers and never the names of the tags.
// It keeps them for 5 minutes, so that reloading it doesn't spend the free plan's daily reads.
let kept = { library: "", until: 0 };

async function publicLibrary() {
  if (Date.now() > kept.until) {
    kept.until = Date.now() + 10_000; // visits that arrive meanwhile, or right after an error, get what there is
    const { total, tags, cases } = await getLibrary(env.DB);
    const library = { total, tags: tags.map(({ id, notes }) => ({ id, notes })), cases };
    kept = { library: JSON.stringify(library), until: Date.now() + 5 * 60 * 1000 };
  }
  return kept.library;
}

// Tokens are tied to the server's own address, which is only known once a request arrives.
const providers = new Map<string, OAuthProvider<Cloudflare.Env>>();

export default {
  fetch(request, env, ctx) {
    const { origin, protocol, hostname } = new URL(request.url);
    if (protocol === "http:" && !["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
      return Response.redirect(request.url.replace("http:", "https:"), 308);
    }
    let provider = providers.get(origin);
    if (!provider) providers.set(origin, (provider = createProvider(origin)));
    return provider.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Cloudflare.Env>;
