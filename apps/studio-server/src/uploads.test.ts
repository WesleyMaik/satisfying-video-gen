import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createWorkspace } from "./testing";
import { inspectSvg, saveImage, saveSong, saveSound } from "./uploads";

let workspace: ReturnType<typeof createWorkspace>;
let assets: string;
let temporary: string;
const media = (args: string[]): Buffer => execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", ...args, "-"]);
const upload = (fileName: string, bytes: Uint8Array | string, name = "test") => ({ name, fileName, bytes: Buffer.from(bytes) });
const svg = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 20">${body}</svg>`;

before(() => {
  workspace = createWorkspace();
  assets = workspace.paths.assets;
  temporary = join(workspace.paths.out, "tmp");
});
after(() => workspace.dispose());

test("a drawing with gradients and styles is accepted", () => {
  assert.deepEqual(inspectSvg(svg('<defs><linearGradient id="g"/></defs><style>.a{fill:url(#g)}</style><use xlink:href="#g"/><path class="a" d="M0 0"/>')), { width: 10, height: 20 });
});

for (const [name, body] of Object.entries({
  "a script": "<script>alert(1)</script>",
  "a namespaced script": '<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>',
  "an event handler": '<rect onload="alert(1)"/>',
  "embedded HTML": "<foreignObject><p>x</p></foreignObject>",
  "a remote image": '<image href="https://example.com/x.png"/>',
  "an escaped remote link": '<image xlink:href="&#104;ttps://example.com/x.png"/>',
  "a script link": '<a href="javascript:alert(1)"><rect/></a>',
  "a remote style": "<style>@import 'https://example.com/a.css';</style>",
  "a remote fill": '<rect style="fill:url(https://example.com/a.svg#b)"/>',
  "an escaped style": "<style>.a{fill:\\75rl(https://example.com)}</style>",
  "an animated link": '<a href="#a"><set attributeName="href" to="javascript:alert(1)"/></a>',
  "broken markup": "<g>",
})) {
  test(`an SVG with ${name} is refused`, () => {
    assert.throws(() => inspectSvg(svg(body)));
  });
}

test("a DOCTYPE and a file that is not an SVG are refused", () => {
  assert.throws(() => inspectSvg(`<!DOCTYPE svg [<!ENTITY x "y">]>${svg("")}`));
  assert.throws(() => inspectSvg("<html/>"));
  assert.throws(() => inspectSvg("hello"));
});

test("a real PNG is stored once and a fake or cut one is refused", async () => {
  const png = media(["-i", "color=red:s=64x64", "-frames:v", "1", "-c:v", "png", "-f", "image2pipe"]);
  const saved = await saveImage(assets, temporary, "duel", upload("../../evil.png", png, "hero"));
  assert.deepEqual([saved.sprite.src, saved.width], ["uploads/characters/duel/hero.png", 64]);
  assert.ok(existsSync(join(assets, "uploads/characters/duel/hero.png")));
  await assert.rejects(saveImage(assets, temporary, "duel", upload("b.png", png, "hero")), /already exists/);
  await assert.rejects(saveImage(assets, temporary, "duel", upload("a.png", "not an image", "fake")), /not a PNG/);
  await assert.rejects(saveImage(assets, temporary, "duel", upload("a.png", png.subarray(0, 60), "cut")), /decoded/);
  await assert.rejects(saveImage(assets, temporary, "duel", upload("a.gif", png, "gif")), /SVG or PNG/);
});

test("a path that leaves the folder is refused even past name checks", async () => {
  await assert.rejects(saveImage(assets, temporary, "../..", upload("a.svg", svg(""), "x")), /leaves/);
  await assert.rejects(saveImage(assets, temporary, "duel", upload("a.svg", svg(""), "../../../x")), /leaves/);
});

test("an effect is stored once, under a name of its own", async () => {
  mkdirSync(join(assets, "uploads/sfx"), { recursive: true });
  const wav = media(["-i", "sine=440:d=0.3", "-f", "wav"]);
  assert.deepEqual(await saveSound(assets, temporary, upload("My Goal.WAV", wav, "goal")), { id: "goal", file: "goal.wav" });
  assert.ok(existsSync(join(assets, "uploads/sfx/goal.wav")));

  const mp3 = media(["-i", "sine=440:d=0.3", "-f", "mp3"]);
  await assert.rejects(saveSound(assets, temporary, upload("x.mp3", mp3, "goal")), /already exists/);
  await assert.rejects(saveSound(assets, temporary, upload("x.mp3", mp3, "airhorn")), /built-in/);
});

test("a song is longer than an effect and has a folder of its own", async () => {
  const mp3 = media(["-i", "sine=440:d=25", "-f", "mp3"]);
  assert.deepEqual(await saveSong(assets, temporary, upload("My Song.mp3", mp3, "my-song")), { id: "my-song", file: "my-song.mp3" });
  assert.ok(existsSync(join(assets, "uploads/music/my-song.mp3")));
  await assert.rejects(saveSong(assets, temporary, upload("x.mp3", mp3, "my-song")), /already exists/);
  await assert.rejects(saveSong(assets, temporary, upload("x.wav", media(["-i", "sine=440:d=1", "-f", "wav"]), "blip")), /at least 5s/);
  await assert.rejects(saveSong(assets, temporary, upload("x.mp3", "#EXTM3U", "list")), /decoded/);
});

test("disguised, long and unknown sounds are refused and leave nothing behind", async () => {
  const count = readdirSync(join(assets, "uploads/sfx")).length;
  await assert.rejects(saveSound(assets, temporary, upload("a.wav", "#EXTM3U\nfile:///c:/secret.txt", "list")), /decoded/);
  await assert.rejects(saveSound(assets, temporary, upload("a.exe", "MZ", "exe")), /wav, mp3/);
  await assert.rejects(saveSound(assets, temporary, upload("a.mp3", media(["-i", "sine=440:d=25", "-f", "mp3"]), "song")), /up to 20s/);
  assert.equal(readdirSync(join(assets, "uploads/sfx")).length, count);
  assert.deepEqual(readdirSync(temporary), []);
});
