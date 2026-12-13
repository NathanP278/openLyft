export interface CompressedPhotoResult {
  blob: Blob;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall back to <img> decoding if createImageBitmap fails on EXIF/format quirks
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width || 640,
        height: img.naturalHeight || img.height || 640,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode uploaded image.'));
    };
    img.src = url;
  });
}

export async function compressImageToWebp(
  file: File,
  maxDimension = 1280,
  quality = 0.82,
): Promise<CompressedPhotoResult> {
  const { source, width: origW, height: origH, cleanup } = await loadImageSource(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(1, origW, origH));
    const width = Math.max(1, Math.round(origW * scale));
    const height = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(source, 0, 0, width, height);

      const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
      if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0) {
        return { blob: webpBlob, width, height, mimeType: 'image/webp' };
      }

      const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
      if (jpegBlob && jpegBlob.size > 0) {
        return { blob: jpegBlob, width, height, mimeType: 'image/jpeg' };
      }
    }

    if (file.type === 'image/webp' || file.type === 'image/jpeg') {
      return {
        blob: new Blob([await file.arrayBuffer()], { type: file.type }),
        width: origW,
        height: origH,
        mimeType: file.type,
      };
    }

    throw new Error('Could not compress photo in this browser. Try a JPEG or WebP image.');
  } finally {
    cleanup();
  }
}
