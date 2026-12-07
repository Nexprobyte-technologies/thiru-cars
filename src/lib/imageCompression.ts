/** Maximum size for each uploaded car image after automatic compression. */
export const MAX_CAR_IMAGE_BYTES = 2 * 1024 * 1024;

/** Longest edge used when re-encoding oversized car photos. */
const MAX_RENDER_EDGE = 2400;

/** Do not shrink below this edge; quality reduction is preferred first. */
const MIN_RENDER_EDGE = 640;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`${file.name || 'This image'} could not be opened. Try a JPG, PNG or WebP photo.`));
    };
    image.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('The image could not be compressed.'));
      },
      type,
      quality
    );
  });
}

function baseFileName(name: string): string {
  return (name || 'car-image').replace(/\.[^.]+$/, '').trim() || 'car-image';
}

/**
 * Ensures a car photo is at most 2 MB before upload.
 * Images already under the limit are returned untouched; larger photos are
 * resized/re-encoded as JPEG until they fit.
 */
export async function compressCarImage(file: File): Promise<File> {
  if (file.size <= MAX_CAR_IMAGE_BYTES) return file;
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error(`${file.name || 'This file'} is not an image.`);
  }

  const image = await loadImage(file);
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) {
    throw new Error(`${file.name || 'This image'} could not be read.`);
  }

  const initialScale = Math.min(1, MAX_RENDER_EDGE / Math.max(naturalWidth, naturalHeight));
  const baseWidth = Math.max(1, Math.round(naturalWidth * initialScale));
  const baseHeight = Math.max(1, Math.round(naturalHeight * initialScale));

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Image compression is not supported in this browser.');
  }

  let quality = 0.9;
  let scale = 1;
  let blob: Blob | null = null;

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const width = Math.max(1, Math.round(baseWidth * scale));
    const height = Math.max(1, Math.round(baseHeight * scale));

    // Setting width/height also clears the canvas.
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);

    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (blob.size <= MAX_CAR_IMAGE_BYTES) break;

    if (quality > 0.55) {
      quality = Math.max(0.5, quality - 0.1);
    } else {
      if (Math.max(width, height) <= MIN_RENDER_EDGE) break;
      scale *= 0.8;
      quality = 0.7;
    }
  }

  if (!blob || blob.size > MAX_CAR_IMAGE_BYTES) {
    throw new Error(`${file.name || 'This image'} could not be reduced below 2 MB.`);
  }

  return new File([blob], `${baseFileName(file.name)}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });
}
