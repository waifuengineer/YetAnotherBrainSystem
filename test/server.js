// Starts a real local Worker with an empty database, and stops it at the end.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PASSPHRASE = "correct-horse-battery-staple";
const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" };

export async function startServer(port, passphrase = PASSPHRASE, { tables = true } = {}) {
  const url = `http://localhost:${port}`;
  const state = mkdtempSync(join(tmpdir(), "yabs-"));
  const migrated = tables && spawnSync("npx", ["wrangler", "d1", "migrations", "apply", "DB", "--local", "--persist-to", state], { env });
  if (tables && migrated.status !== 0) throw new Error(String(migrated.stderr));

  let worker;
  async function start(secret) {
    worker = spawn(
      "npx",
      ["wrangler", "dev", "--port", port, "--inspector-port", port + 1000, "--persist-to", state, "--var", `PASSPHRASE:${secret}`],
      { env, detached: true, stdio: process.env.DEBUG ? "inherit" : "ignore" },
    );
    for (let i = 0; i < 60; i++) {
      try {
        await fetch(url);
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    throw new Error("The local Worker did not start");
  }
  async function stop() {
    const closed = new Promise((resolve) => worker.once("exit", resolve));
    process.kill(-worker.pid);
    await closed;
  }

  await start(passphrase);
  return {
    url,
    // Same data, another passphrase.
    async restart(secret) {
      await stop();
      await start(secret);
    },
    async close() {
      await stop();
      rmSync(state, { recursive: true, force: true });
    },
  };
}
