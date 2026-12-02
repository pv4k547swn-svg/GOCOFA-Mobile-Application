import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';

import {
  DEFAULT_MAX_DIMENSION,
  optimizeImage,
} from '../src/image-optimizer.js';

function rawPhoto(width, height, channels = 3) {
  const buffer = Buffer.alloc(width * height * channels);
  for (let index = 0; index < buffer.length; index += 1) {
    buffer[index] = (index * 37) % 256;
  }
  return { buffer, raw: { width, height, channels } };
}

test('caps large photos and re-encodes them as JPEG', async () => {
  const { buffer, raw } = rawPhoto(3200, 2000);
  const source = await sharp(buffer, { raw }).jpeg({ quality: 100 }).toBuffer();

  const optimized = await optimizeImage(source);
  assert.ok(optimized);
  assert.equal(optimized.contentType, 'image/jpeg');
  assert.equal(optimized.extension, 'jpg');
  assert.equal(optimized.width, DEFAULT_MAX_DIMENSION);
  assert.ok(optimized.height <= DEFAULT_MAX_DIMENSION);
  assert.ok(optimized.buffer.length < source.length);

  const metadata = await sharp(optimized.buffer).metadata();
  assert.equal(metadata.format, 'jpeg');
  assert.equal(metadata.width, DEFAULT_MAX_DIMENSION);
});

test('honours a smaller maximum dimension for avatars', async () => {
  const { buffer, raw } = rawPhoto(1600, 900);
  const source = await sharp(buffer, { raw }).jpeg({ quality: 100 }).toBuffer();

  const optimized = await optimizeImage(source, { maxDimension: 512 });
  assert.ok(optimized);
  assert.equal(optimized.width, 512);
  assert.ok(optimized.height <= 512);
});

test('keeps transparency by re-encoding PNG input as PNG', async () => {
  const { buffer, raw } = rawPhoto(640, 480, 4);
  const source = await sharp(buffer, { raw }).png().toBuffer();

  const optimized = await optimizeImage(source);
  assert.ok(optimized);
  assert.equal(optimized.contentType, 'image/png');
  assert.equal(optimized.extension, 'png');
  assert.equal(optimized.width, 640);
  assert.equal(optimized.height, 480);

  const metadata = await sharp(optimized.buffer).metadata();
  assert.equal(metadata.format, 'png');
  assert.equal(metadata.hasAlpha, true);
});

test('applies EXIF orientation and strips metadata', async () => {
  const { buffer, raw } = rawPhoto(800, 400);
  const source = await sharp(buffer, { raw })
    .jpeg({ quality: 100 })
    .withMetadata({ orientation: 6 })
    .toBuffer();

  const optimized = await optimizeImage(source);
  assert.ok(optimized);
  // Orientation 6 rotates 800x400 into 400x800.
  assert.equal(optimized.width, 400);
  assert.equal(optimized.height, 800);

  const metadata = await sharp(optimized.buffer).metadata();
  assert.equal(metadata.orientation, undefined);
});

test('returns null for files that cannot be optimized', async () => {
  assert.equal(await optimizeImage(Buffer.from('not an image')), null);
  assert.equal(await optimizeImage(Buffer.alloc(0)), null);
});
