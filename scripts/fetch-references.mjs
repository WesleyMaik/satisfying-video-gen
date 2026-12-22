#!/usr/bin/env node
/**
 * Downloads the reference reels listed in docs/references.md into
 * references/<category>/<handle>-<reelId>/ and builds analysis sheets.
 * Requires yt-dlp, ffmpeg and ffprobe on PATH. No browser cookies or logins.
 *
 * Usage: node scripts/fetch-references.mjs [--force-sheets]
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outRoot = path.join(root, 'references');
const forceSheets = process.argv.includes('--force-sheets');
const font =
  process.platform === 'win32' ? "fontfile='C\\:/Windows/Fonts/arial.ttf':" : '';

const CATEGORY_RULES = [
  [/^swarm/i, 'swarm-conversion'],
  [/^merge/i, 'merge-territory-orb'],
  [/^springs/i, 'springs-flag-dice-exponential-maze'],
  [/^math/i, 'math-race'],
  [/^music/i, 'music-collision'],
  [/^voxel/i, 'voxel-assembly'],
  [/^character/i, 'character-progression'],
  [/^narrated/i, 'narrated-explainer'],
  [/^ball split/i, 'split-reveal'],
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const exec = (bin, args) => run(bin, args, { maxBuffer: 64 * 1024 * 1024 });
const ffmpeg = (args) => exec('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args]);

function parseLinks(markdown) {
  const entries = [];
  let category = 'uncategorized';
  for (const line of markdown.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const title = line.slice(3).trim();
      category = CATEGORY_RULES.find(([re]) => re.test(title))?.[1] ?? 'uncategorized';
      continue;
    }
    const match = line.match(
      /@([\w.]+).*?(https:\/\/www\.instagram\.com\/reels?\/([\w-]+)\/?)/,
    );
    if (match) {
      const [, handle, url, id] = match;
      entries.push({ id, category, handle, url });
    }
  }
  return entries;
}

async function download(url, dir) {
  const args = [
    '--ignore-config', '--no-playlist', '--no-progress',
    '-f', 'bv*+ba/b', '--merge-output-format', 'mp4', '--remux-video', 'mp4',
    '--write-info-json', '-o', path.join(dir, 'video.%(ext)s'), url,
  ];
  try {
    await exec('yt-dlp', args);
  } catch {
    await sleep(15_000);
    await exec('yt-dlp', args);
  }
  await rename(path.join(dir, 'video.info.json'), path.join(dir, 'info.json'));
}

async function probe(video) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', video,
  ]);
  const data = JSON.parse(stdout);
  const stream = data.streams.find((s) => s.codec_type === 'video');
  const [num, den] = stream.avg_frame_rate.split('/').map(Number);
  return {
    durationSec: Number(Number(data.format.duration).toFixed(3)),
    videoDurationSec: Number(stream.duration ?? data.format.duration),
    width: stream.width,
    height: stream.height,
    fps: Number((num / den).toFixed(3)),
    hasAudio: data.streams.some((s) => s.codec_type === 'audio'),
  };
}

async function sheet(video, times, cols, rows, output) {
  const tmp = await mkdtemp(path.join(tmpdir(), 'sheet-'));
  try {
    for (const [i, t] of times.entries()) {
      const label = `drawtext=${font}text='${t.toFixed(2)}s':x=6:y=6:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.7`;
      await ffmpeg([
        '-ss', t.toFixed(3), '-i', video, '-frames:v', '1',
        '-vf', `scale=270:-2,${label}`, '-q:v', '2',
        path.join(tmp, `${String(i).padStart(3, '0')}.jpg`),
      ]);
    }
    await ffmpeg([
      '-framerate', '1', '-i', path.join(tmp, '%03d.jpg'),
      '-vf', `tile=${cols}x${rows}:padding=4:color=gray`,
      '-frames:v', '1', '-q:v', '3', output,
    ]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function buildAssets(dir, meta) {
  const video = path.join(dir, 'video.mp4');
  const end = Math.max(0, meta.videoDurationSec - 2 / meta.fps);
  const range = (n, fn) => Array.from({ length: n }, (_, i) => Math.min(end, Math.max(0, fn(i))));
  const todo = (name) => forceSheets || !existsSync(path.join(dir, name));
  const file = (name) => path.join(dir, name);

  if (todo('sheet-overview.jpg')) {
    const times = range(24, (i) => ((i + 0.5) * meta.videoDurationSec) / 24);
    await sheet(video, times, 6, 4, file('sheet-overview.jpg'));
  }
  if (todo('sheet-hook.jpg')) {
    await sheet(video, range(12, (i) => i * 0.25), 6, 2, file('sheet-hook.jpg'));
  }
  if (todo('sheet-ending.jpg')) {
    const times = range(12, (i) => meta.videoDurationSec - 4 + (i * 4) / 11);
    await sheet(video, times, 6, 2, file('sheet-ending.jpg'));
  }
  const stills = { 'frame-hook.jpg': 0.5, 'frame-mid.jpg': meta.videoDurationSec * 0.5, 'frame-climax.jpg': meta.videoDurationSec * 0.85 };
  for (const [name, t] of Object.entries(stills)) {
    if (todo(name)) {
      await ffmpeg(['-ss', Math.min(end, t).toFixed(3), '-i', video, '-frames:v', '1', '-q:v', '2', file(name)]);
    }
  }
  if (meta.hasAudio && todo('audio-spectrogram.png')) {
    await ffmpeg(['-i', video, '-lavfi', 'showspectrumpic=s=1200x400', file('audio-spectrogram.png')]);
  }
}

async function loudness(video) {
  const { stderr } = await ffmpeg(['-nostats', '-i', video, '-vn', '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-']);
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const number = (re) => {
    const value = Number(summary.match(re)?.[1]);
    return Number.isFinite(value) ? value : null;
  };
  return {
    integratedLufs: number(/I:\s+(-?[\d.]+) LUFS/),
    truePeakDbtp: number(/Peak:\s+(-?[\d.]+) dBFS/),
  };
}

async function sceneCuts(video) {
  const { stderr } = await ffmpeg(['-nostats', '-i', video, '-an', '-vf', "select='gt(scene,0.3)',showinfo", '-f', 'null', '-']);
  return [...stderr.matchAll(/pts_time:([\d.]+)/g)].map((m) => Number(Number(m[1]).toFixed(3)));
}

async function main() {
  const entries = parseLinks(await readFile(path.join(root, 'docs', 'references.md'), 'utf8'));
  const catalog = [];
  let downloadedSomething = false;
  for (const entry of entries) {
    const relDir = `references/${entry.category}/${entry.handle}-${entry.id}`;
    const dir = path.join(root, relDir);
    const video = path.join(dir, 'video.mp4');
    const record = { ...entry, dir: relDir };
    await mkdir(dir, { recursive: true });
    try {
      if (!existsSync(video) || !existsSync(path.join(dir, 'info.json'))) {
        if (downloadedSomething) await sleep(6_000);
        downloadedSomething = true;
        console.log(`download ${entry.id}`);
        await download(entry.url, dir);
      }
      console.log(`analyze ${entry.id}`);
      const { videoDurationSec, ...meta } = await probe(video);
      await buildAssets(dir, { ...meta, videoDurationSec });
      const info = JSON.parse(await readFile(path.join(dir, 'info.json'), 'utf8'));
      Object.assign(
        record,
        meta,
        meta.hasAudio ? await loudness(video) : { integratedLufs: null, truePeakDbtp: null },
        {
          title: info.title ?? null,
          caption: info.description ?? null,
          viewCount: info.view_count ?? null,
          likeCount: info.like_count ?? null,
          sceneCuts: await sceneCuts(video),
          status: 'ok',
        },
      );
    } catch (error) {
      const detail = String(error.stderr || error.message).trim();
      console.error(`failed ${entry.id}: ${detail}`);
      Object.assign(record, { status: 'failed', error: detail });
    }
    catalog.push(record);
  }
  await mkdir(outRoot, { recursive: true });
  await writeFile(path.join(outRoot, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`);
  const failed = catalog.filter((r) => r.status === 'failed').length;
  console.log(`done: ${catalog.length - failed} ok, ${failed} failed`);
}

await main();
