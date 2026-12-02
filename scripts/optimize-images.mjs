#!/usr/bin/env node
/**
 * Shrinks bundled images so they decode and transfer faster.
 *
 * Prefers the requested CLI tools when installed:
 * - guetzli for JPEGs (lossy, very high compression; slow)
 * - pngcrush for PNGs (lossless chunk/row optimization)
 *
 * Falls back to sharp (mozjpeg + palette PNG) when those tools are unavailable,
 * so the script works in CI/dev machines without system image tools.
 *
 *   npm run optimize:images
 *   npm run optimize:images -- assets/images
 */
import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const IMAGE_EXTENSION = /\.(png|jpe?g|webp)$/i;
const DEFAULT_TARGETS = ['assets'];
const targets = process.argv.slice(2).length > 0 ? process.argv.slice(2) : DEFAULT_TARGETS;

function hasCommand(command) {
  try {
    execFileSync('sh', ['-lc', `command -v ${command}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const hasGuetzli = hasCommand('guetzli');
const hasPngcrush = hasCommand('pngcrush');

async function collectFiles(target) {
  let info;
  try {
    info = await stat(target);
  } catch {
    console.warn(`Skipping missing path: ${target}`);
    return [];
  }
  if (info.isFile()) return IMAGE_EXTENSION.test(target) ? [target] : [];
  const entries = await readdir(target, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const entryPath = path.join(target, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(entryPath)));
    else if (entry.isFile() && IMAGE_EXTENSION.test(entry.name)) files.push(entryPath);
  }
  return files;
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function optimizeWithSharp(file, original, format) {
  let pipeline = sharp(original, { failOn: 'none' });
  if (format === 'png') {
    pipeline = pipeline.png({ compressionLevel: 9, effort: 10, palette: true, quality: 92 });
  } else if (format === 'webp') {
    pipeline = pipeline.webp({ quality: 82, effort: 6 });
  } else {
    pipeline = pipeline.jpeg({ quality: 82, mozjpeg: true, progressive: true });
  }
  const { data } = await pipeline.toBuffer({ resolveWithObject: true });
  return data;
}

async function optimizeWithCli(file, original, format) {
  const tempDir = await mkdtemp(path.join(tmpdir(), 'gocofa-img-'));
  try {
    const input = path.join(tempDir, `input${path.extname(file).toLowerCase()}`);
    const output = path.join(tempDir, `output${path.extname(file).toLowerCase()}`);
    await writeFile(input, original);

    if (format === 'jpeg' && hasGuetzli) {
      execFileSync('guetzli', ['--quality', '85', input, output], { stdio: 'ignore' });
      return await readFile(output);
    }
    if (format === 'png' && hasPngcrush) {
      // -brute tries many methods; -reduce does lossless color-type reduction.
      execFileSync('pngcrush', ['-reduce', '-brute', input, output], { stdio: 'ignore' });
      return await readFile(output);
    }
    return null;
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

let originalTotal = 0;
let optimizedTotal = 0;
let changedFiles = 0;

console.log(
  `Optimizing images (guetzli: ${hasGuetzli ? 'yes' : 'no'}, pngcrush: ${hasPngcrush ? 'yes' : 'no'}, sharp fallback: yes)`,
);

for (const file of (await Promise.all(targets.map(collectFiles))).flat()) {
  const original = await readFile(file);
  originalTotal += original.length;

  try {
    const metadata = await sharp(original, { failOn: 'none' }).metadata();
    if (!metadata.format || (metadata.pages ?? 1) > 1) {
      optimizedTotal += original.length;
      console.log(`skipped (animated or unknown): ${file}`);
      continue;
    }

    let data = await optimizeWithCli(file, original, metadata.format);
    let method = metadata.format === 'jpeg' && hasGuetzli ? 'guetzli' : metadata.format === 'png' && hasPngcrush ? 'pngcrush' : null;
    if (!data) {
      data = await optimizeWithSharp(file, original, metadata.format);
      method = 'sharp';
    }

    if (data.length < original.length) {
      await writeFile(file, data);
      optimizedTotal += data.length;
      changedFiles += 1;
      const saved = ((1 - data.length / original.length) * 100).toFixed(1);
      console.log(`${file}: ${formatBytes(original.length)} -> ${formatBytes(data.length)} (-${saved}%, ${method})`);
    } else {
      optimizedTotal += original.length;
      console.log(`${file}: already optimal (${method})`);
    }
  } catch (error) {
    optimizedTotal += original.length;
    console.warn(`${file}: skipped (${error instanceof Error ? error.message : String(error)})`);
  }
}

const saved = originalTotal - optimizedTotal;
console.log(
  `\n${changedFiles} file(s) optimized. ${formatBytes(originalTotal)} -> ${formatBytes(optimizedTotal)} (saved ${formatBytes(saved)}).`,
);
