import sharp from 'sharp';

/**
 * Longest edge kept for uploaded photos. Phone cameras commonly produce 12-48 MP
 * images; nothing in the app renders wider than a tablet screen.
 */
export const DEFAULT_MAX_DIMENSION = 2000;

/**
 * Profile photos are only shown as small avatars, so they can be much smaller.
 */
export const PROFILE_MAX_DIMENSION = 1024;

const OUTPUT_FORMATS = {
  jpeg: { contentType: 'image/jpeg', extension: 'jpg' },
  png: { contentType: 'image/png', extension: 'png' },
  webp: { contentType: 'image/webp', extension: 'webp' },
};

function outputFor(metadata) {
  if (metadata.format === 'png') return OUTPUT_FORMATS.png;
  if (metadata.format === 'webp') return OUTPUT_FORMATS.webp;
  return OUTPUT_FORMATS.jpeg;
}

/**
 * Compresses an uploaded image so the stored original is already close to its
 * display size: auto-orients from EXIF, caps the longest edge, strips metadata
 * and re-encodes with the platform's best encoder for the format.
 *
 * Returns `null` when the image should be uploaded unchanged (unsupported or
 * animated formats, unreadable files, or when re-encoding would not save space).
 */
export async function optimizeImage(buffer, { maxDimension = DEFAULT_MAX_DIMENSION } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null;

  try {
    const pipeline = sharp(buffer, {
      failOn: 'none',
      limitInputPixels: 50_000_000,
    }).rotate();

    const metadata = await pipeline.metadata();
    if (!metadata.width || !metadata.height) return null;

    // Never flatten animations (GIF/APNG/animated WebP) to a single frame.
    if ((metadata.pages ?? 1) > 1 || metadata.format === 'gif') return null;

    const resized = pipeline.resize({
      width: maxDimension,
      height: maxDimension,
      fit: 'inside',
      withoutEnlargement: true,
    });

    const output = outputFor(metadata);
    let encoded;
    if (output === OUTPUT_FORMATS.png) {
      encoded = await resized
        .png({ compressionLevel: 9, effort: 10, palette: true, quality: 92 })
        .toBuffer({ resolveWithObject: true });
    } else if (output === OUTPUT_FORMATS.webp) {
      encoded = await resized
        .webp({ quality: 82, effort: 5 })
        .toBuffer({ resolveWithObject: true });
    } else {
      // mozjpeg gives guetzli-class byte savings at a practical encoding speed.
      encoded = await resized
        .jpeg({ quality: 82, mozjpeg: true, progressive: true })
        .toBuffer({ resolveWithObject: true });
    }

    const downscaled =
      encoded.info.width < metadata.width || encoded.info.height < metadata.height;
    if (encoded.data.length >= buffer.length && !downscaled) return null;

    return {
      buffer: encoded.data,
      contentType: output.contentType,
      extension: output.extension,
      width: encoded.info.width,
      height: encoded.info.height,
    };
  } catch {
    // Image optimization must never block an otherwise valid upload.
    return null;
  }
}
