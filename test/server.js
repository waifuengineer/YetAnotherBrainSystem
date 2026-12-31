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
  function d1(...args) {
    const done = spawnSync("npx", ["wrangler", "d1", ...args, "--local", "--persist-to", state], { env });
    if (done.status !== 0) throw new Error(String(done.stderr));
  }
  const migrate = () => d1("migrations", "apply", "DB");
  if (tables) migrate();

  let worker;
  async function start(secret, vars = []) {
    worker = spawn(
      "npx",
      ["wrangler", "dev", "--port", port, "--inspector-port", port + 1000, "--persist-to", state, "--var", `PASSPHRASE:${secret}`, ...vars],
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
    migrate,
    sql: (command) => d1("execute", "DB", "--command", command),
    // Same data, another passphrase or more variables.
    async restart(secret, ...vars) {
      await stop();
      await start(secret, vars);
    },
    async close() {
      await stop();
      rmSync(state, { recursive: true, force: true });
    },
  };
}
