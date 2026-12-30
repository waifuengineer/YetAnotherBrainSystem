import appSdk from "../node_modules/@modelcontextprotocol/ext-apps/dist/src/app-with-deps.js";
import life from "./library/life.page.js";
import moving from "./library/moving.page.js";
import pixels from "./library/pixels.page.js";
import room from "./library/room.page.js";
import show from "./library/show.page.js";
import sky from "./library/sky.page.js";
import things from "./library/things.page.js";
import weather from "./library/weather.page.js";

// The script that draws the library. The home page and the chat widget use the same one.
export const drawing = [pixels, things, room, sky, weather, life, moving, show].join("\n");

// The scripts that browsers fetch: the drawing for the home page, and the MCP Apps library for the chat widget.
const scripts = new Map([
  ["/library.js", drawing],
  ["/app-sdk.js", new TextDecoder().decode(appSdk)],
]);

const versions = new Map([...scripts].map(([path, text]) => {
  let hash = 0;
  for (let n = 0; n < text.length; n++) hash = (Math.imul(hash, 31) + text.charCodeAt(n)) | 0;
  return [path, (hash >>> 0).toString(36)];
}));

// The address of a script changes with its text. Browsers can keep it for a year and still get a new version at once.
export const scriptUrl = (path: string) => `${path}?v=${versions.get(path)}`;

export function serveScript({ pathname, searchParams }: URL) {
  if (!scripts.has(pathname)) return null;
  // While an update spreads, a page can ask for a version that this server doesn't have.
  const current = searchParams.get("v") === versions.get(pathname);
  return new Response(scripts.get(pathname), {
    headers: {
      "content-type": "text/javascript",
      "cache-control": current ? "public, max-age=31536000, immutable" : "no-store",
      "access-control-allow-origin": "*", // the widget runs on the chat app's domain, and there is nothing private here
    },
  });
}
