import { serve } from "@hono/node-server";
import { ASSETS_DIR, OUT_DIR, OWN_SKINS_DIR, OWN_SPECS_DIR, ROOT, SKINS_DIR, SPECS_DIR, VIDEOS_DIR } from "@sve/cli/workspace";
import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app";
import { EngineProcess } from "./engine-process";
import { RenderQueue } from "./render-queue";
import { StudioStore } from "./store";

const HOST = "127.0.0.1";
const API_PORT = 5274;
const UI_PORT = 5273;

const paths = { specs: OWN_SPECS_DIR, skins: OWN_SKINS_DIR, templateSpecs: SPECS_DIR, templateSkins: SKINS_DIR, assets: ASSETS_DIR, out: OUT_DIR, videos: VIDEOS_DIR };
// Two processes, so a soundtrack in progress never delays a save.
const checks = new EngineProcess();
const sound = new EngineProcess();
const store = new StudioStore(paths, (items) => checks.check(items));
const queue = new RenderQueue({
  file: join(OUT_DIR, ".studio", "render-queue.json"),
  createRunner: () => new EngineProcess(),
  outputsOf: (id, run) => store.outputs(id, [run]),
});

/** Newest engine source; this server restarts when one changes, so once is enough. */
const engineStamp = String(
  Math.max(
    ...readdirSync(join(ROOT, "packages"), { recursive: true, encoding: "utf8", withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".ts") && !entry.parentPath.includes("node_modules"))
      .map((entry) => statSync(join(entry.parentPath, entry.name)).mtimeMs),
  ),
);

rmSync(join(OUT_DIR, ".studio", "tmp"), { recursive: true, force: true });

const app = createApp({
  paths,
  store,
  queue,
  writeAudio: (spec, skin, output, signal) => sound.audio(spec, skin, output, signal),
  listen: (file) => checks.listen(file),
  engineStamp: () => engineStamp,
  allowedHosts: [API_PORT, UI_PORT].flatMap((port) => [`${HOST}:${port}`, `localhost:${port}`]),
});

const server = serve({ fetch: app.fetch, port: API_PORT, hostname: HOST }, () => console.log(`Studio server on http://${HOST}:${API_PORT}`));

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    checks.dispose();
    sound.dispose();
    queue.dispose();
    server.close();
    process.exit(0);
  });
}
