const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;
const MAX_SERVER_BYTES = 4 * 1024 * 1024;
const MAX_DATA_URL_CHARS = Math.ceil((MAX_SERVER_BYTES * 4) / 3) + 128;
const MAX_WIDTH_PX = 1600;
const MAX_HEIGHT_PX = 4096;
const RESIZE_THRESHOLD_BYTES = 1_500_000;

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read that screenshot file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read that screenshot file.'));
    reader.readAsDataURL(file);
  });
}

function renderBitmapToJpegDataUrl(
  bitmap: ImageBitmap,
  scale: number,
  quality: number
): string | null {
  const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  // Paint a white backing before JPEG encoding so transparent PNG captures keep dark text readable.
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  const url = canvas.toDataURL('image/jpeg', quality);
  return url.startsWith('data:image/jpeg;base64,') ? url : null;
}

/**
 * Validates and downscales large phone or retina screenshots in the browser so uploads stay fast
 * and well under the 4 MB server ceiling without blurring tall scrolling mobile ladders.
 */
export async function prepareMigrationScreenshotDataUrl(file: File): Promise<string> {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_TYPES.has(mime)) {
    throw new Error('Upload a PNG, JPEG, or WebP screenshot.');
  }
  if (file.size === 0) {
    throw new Error('That screenshot file is empty.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error(
      'That screenshot is over 15 MB. Crop closer to the ladder or paste the team list.'
    );
  }

  if (typeof globalThis.createImageBitmap === 'function' && typeof document !== 'undefined') {
    try {
      const bitmap = await globalThis.createImageBitmap(file);
      try {
        const needsResize =
          bitmap.width > MAX_WIDTH_PX ||
          bitmap.height > MAX_HEIGHT_PX ||
          file.size > RESIZE_THRESHOLD_BYTES;

        if (needsResize && bitmap.width > 0 && bitmap.height > 0) {
          const baseScale = Math.min(1, MAX_WIDTH_PX / bitmap.width, MAX_HEIGHT_PX / bitmap.height);
          let scaledUrl = renderBitmapToJpegDataUrl(bitmap, baseScale, 0.85);
          if (scaledUrl && scaledUrl.length > MAX_DATA_URL_CHARS) {
            scaledUrl = renderBitmapToJpegDataUrl(bitmap, baseScale * 0.75, 0.75);
          }
          if (scaledUrl) {
            if (scaledUrl.length > MAX_DATA_URL_CHARS) {
              throw new Error(
                'That screenshot is over 4 MB. Crop closer to the ladder or paste the team list.'
              );
            }
            return scaledUrl;
          }
        }
      } finally {
        bitmap.close?.();
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('over 4 MB')) {
        throw error;
      }
      // Fall through to raw FileReader when createImageBitmap cannot decode in this environment.
    }
  }

  if (file.size > MAX_SERVER_BYTES) {
    throw new Error(
      'That screenshot is over 4 MB. Crop closer to the ladder or paste the team list.'
    );
  }

  const dataUrl = await readFileAsDataUrl(file);
  const normalizedUrl = dataUrl.startsWith('data:image/jpg;base64,')
    ? dataUrl.replace('data:image/jpg;base64,', 'data:image/jpeg;base64,')
    : dataUrl;

  if (normalizedUrl.length > MAX_DATA_URL_CHARS) {
    throw new Error(
      'That screenshot is over 4 MB. Crop closer to the ladder or paste the team list.'
    );
  }
  return normalizedUrl;
}
