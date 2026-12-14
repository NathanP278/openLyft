const MAX_EDGE_PX = 320;
const MAX_DATA_URL_BYTES = 45 * 1024; // ~45 KB binary (~60 KB base64)
const MAX_DATA_URL_CHARS = 60_000;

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
  mime: 'image/webp' | 'image/jpeg',
  quality: number,
): string {
  const out = canvas.toDataURL(mime, quality);
  if (mime === 'image/webp' && !out.startsWith('data:image/webp;base64,')) {
    return canvas.toDataURL('image/jpeg', quality);
  }
  return out;
}

export async function compressExercisePhoto(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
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
  for (let pass = 0; pass < 2; pass++) {
    canvas.width = width;
    canvas.height = height;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const q of qualities) {
      const encoded = encodeCanvas(canvas, 'image/webp', q);
      if (encoded.length <= MAX_DATA_URL_CHARS && Math.ceil((encoded.length * 3) / 4) <= MAX_DATA_URL_BYTES + 4096) {
        return encoded;
      }
    }

    // Second pass: shrink to 240px max edge if still above cap
    width = Math.max(1, Math.round(width * 0.75));
    height = Math.max(1, Math.round(height * 0.75));
  }

  throw new Error('Photo is still too large after compression. Try a simpler image.');
}
