const MAX_EDGE_PX = 320;
const MAX_DATA_URL_BYTES = 45 * 1024; // ~45 KB binary (~60 KB base64)
const MAX_DATA_URL_CHARS = 60_000;
const VALID_ENCODED_DATA_URL_RE = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const RASTER_EXT_RE = /\.(jpe?g|png|webp|gif|avif|heic|heif|bmp)$/i;

function isSupportedRasterFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime === 'image/svg+xml' || mime.includes('svg')) {
    return false;
  }
  if (mime.startsWith('image/')) {
    return true;
  }
  // Mobile cameras occasionally produce files with empty MIME type; allow known raster extensions
  if (!mime && RASTER_EXT_RE.test(file.name || '')) {
    return true;
  }
  return false;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
    img.src = src;
  });
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  quality: number,
): string | null {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const webp = canvas.toDataURL('image/webp', quality);
  if (VALID_ENCODED_DATA_URL_RE.test(webp) && webp.startsWith('data:image/webp;base64,')) {
    return webp;
  }
  // Fill neutral background before JPEG fallback so transparent PNGs don't turn black
  ctx.fillStyle = '#15181E';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const jpeg = canvas.toDataURL('image/jpeg', quality);
  if (VALID_ENCODED_DATA_URL_RE.test(jpeg)) {
    return jpeg;
  }
  return null;
}

export async function compressExercisePhoto(file: File): Promise<string> {
  if (!isSupportedRasterFile(file)) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Could not determine image dimensions.');
  }

  const scale = Math.min(1, MAX_EDGE_PX / Math.max(srcWidth, srcHeight));
  let width = Math.max(1, Math.round(srcWidth * scale));
  let height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image compression is not supported in this browser.');
  }

  const qualities = [0.76, 0.64, 0.52, 0.4];
  let hadValidEncoding = false;
  for (let pass = 0; pass < 2; pass++) {
    canvas.width = width;
    canvas.height = height;

    for (const q of qualities) {
      const encoded = encodeCanvas(canvas, ctx, img, width, height, q);
      if (!encoded) continue;
      hadValidEncoding = true;
      if (
        encoded.length <= MAX_DATA_URL_CHARS &&
        Math.ceil((encoded.length * 3) / 4) <= MAX_DATA_URL_BYTES + 4096
      ) {
        return encoded;
      }
    }

    // Second pass: shrink to 240px max edge if still above cap
    width = Math.max(1, Math.round(width * 0.75));
    height = Math.max(1, Math.round(height * 0.75));
  }

  if (!hadValidEncoding) {
    throw new Error('Could not encode image in WebP or JPEG format in this browser.');
  }
  throw new Error('Photo is still too large after compression. Try a simpler image.');
}
