/**
 * High-resolution, mobile & iframe-safe STAM image ingestion and downscaling engine.
 * Supports JPEG, PNG, WebP with EXIF orientation awareness and safe dual-axis scaling
 * so extreme megapixel smartphone captures stay crisp for hairline crack / dibuk checks
 * without exhausting browser canvas memory.
 */

export type ImageSourceKind = 'upload' | 'camera' | 'paste' | 'drop' | 'sample';

export interface LoadedImageMeta {
  fileName: string;
  originalWidth: number;
  originalHeight: number;
  processedWidth: number;
  processedHeight: number;
  wasDownscaled: boolean;
  source: ImageSourceKind;
}

export interface LoadedImageResult extends LoadedImageMeta {
  canvas: HTMLCanvasElement;
}

export const ACCEPTED_IMAGE_MIME = 'image/jpeg,image/png,image/webp,image/*';

const VALID_MIME_SET = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

const VALID_EXT_REGEX = /\.(jpe?g|png|webp|bmp|heic|heif)$/i;

const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
const DEFAULT_MAX_DIMENSION = 1800; // Preserves >60px median letter height while bounding RAM

export function validateImageFile(file: Blob, fileName = 'parchment.jpg'): string | null {
  if (!file || file.size === 0) {
    return 'Selected file is empty. Please choose a valid JPEG, PNG, or WebP photo.';
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'Image exceeds 50 MB limit. Please capture or export a standard JPEG, PNG, or WebP photo.';
  }

  const mime = (file.type || '').toLowerCase();
  const hasValidMime = mime.startsWith('image/') && (VALID_MIME_SET.has(mime) || mime !== 'image/svg+xml');
  const hasValidExt = VALID_EXT_REGEX.test(fileName);

  if (mime === 'image/svg+xml') {
    return 'SVG vector files are not supported. Please upload a JPEG, PNG, or WebP photograph.';
  }

  if (mime && !hasValidMime && !hasValidExt) {
    return `Unsupported file format (${mime}). Please upload a JPEG, PNG, or WebP image.`;
  }

  if (!mime && fileName && !hasValidExt) {
    return 'Unsupported file type. Please choose a JPEG, PNG, or WebP image.';
  }

  return null;
}

function drawSourceToBoundedCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxDimension: number
): {
  canvas: HTMLCanvasElement;
  processedWidth: number;
  processedHeight: number;
  wasDownscaled: boolean;
} {
  if (srcW <= 0 || srcH <= 0) {
    throw new Error('Decoded image has invalid zero dimensions.');
  }

  const longest = Math.max(srcW, srcH);
  const scale = longest > maxDimension ? maxDimension / longest : 1;
  const processedWidth = Math.max(1, Math.round(srcW * scale));
  const processedHeight = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = processedWidth;
  canvas.height = processedHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Unable to initialize 2D canvas context for image processing.');
  }

  // Fill neutral parchment-white background so transparent PNGs never turn black in binarization
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, processedWidth, processedHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, processedWidth, processedHeight);

  return {
    canvas,
    processedWidth,
    processedHeight,
    wasDownscaled: scale < 1,
  };
}

function loadViaObjectUrl(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Browser could not decode this image file.'));
    };
    img.src = objectUrl;
  });
}

function loadViaDataUrl(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file from device storage.'));
    reader.onload = () => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error('Could not decode image. Convert HEIC/RAW photos to JPEG, PNG, or WebP and retry.'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(blob);
  });
}

export async function decodeImageToCanvas(
  file: Blob,
  options: {
    fileName?: string;
    source: ImageSourceKind;
    maxDimension?: number;
  }
): Promise<LoadedImageResult> {
  const fileName =
    options.fileName ||
    (file instanceof File && file.name ? file.name : `stam-${options.source}-${Date.now()}.jpg`);
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;

  const validationError = validateImageFile(file, fileName);
  if (validationError) {
    throw new Error(validationError);
  }

  // Path 1: createImageBitmap (respects EXIF smartphone orientation automatically)
  if (typeof window !== 'undefined' && typeof window.createImageBitmap === 'function') {
    try {
      const bitmap = await window.createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      try {
        const result = drawSourceToBoundedCanvas(bitmap, bitmap.width, bitmap.height, maxDimension);
        return {
          ...result,
          fileName,
          originalWidth: bitmap.width,
          originalHeight: bitmap.height,
          source: options.source,
        };
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through cleanly to HTMLImageElement decoders
    }
  }

  // Path 2: Object URL -> HTMLImageElement
  try {
    const img = await loadViaObjectUrl(file);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const result = drawSourceToBoundedCanvas(img, w, h, maxDimension);
    return {
      ...result,
      fileName,
      originalWidth: w,
      originalHeight: h,
      source: options.source,
    };
  } catch {
    // Path 3: FileReader DataURL fallback (handles certain mobile WebView edge cases)
    const img = await loadViaDataUrl(file);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const result = drawSourceToBoundedCanvas(img, w, h, maxDimension);
    return {
      ...result,
      fileName,
      originalWidth: w,
      originalHeight: h,
      source: options.source,
    };
  }
}

export function downscaleCanvasIfNeeded(
  inputCanvas: HTMLCanvasElement,
  fileName: string,
  source: ImageSourceKind,
  maxDimension = DEFAULT_MAX_DIMENSION
): LoadedImageResult {
  const result = drawSourceToBoundedCanvas(
    inputCanvas,
    inputCanvas.width,
    inputCanvas.height,
    maxDimension
  );
  return {
    ...result,
    fileName,
    originalWidth: inputCanvas.width,
    originalHeight: inputCanvas.height,
    source,
  };
}

export async function readImageFromClipboard(): Promise<File> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.read) {
    throw new Error('CLIPBOARD_UNAVAILABLE');
  }

  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch {
    throw new Error('CLIPBOARD_PERMISSION');
  }

  const preferredTypes = ['image/png', 'image/jpeg', 'image/webp'];
  for (const item of items) {
    const matchingType =
      preferredTypes.find((type) => item.types.includes(type)) ||
      item.types.find((type) => type.startsWith('image/'));
    if (matchingType) {
      const blob = await item.getType(matchingType);
      const ext = matchingType.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      return new File([blob], `clipboard-parchment.${ext}`, { type: matchingType });
    }
  }

  throw new Error('CLIPBOARD_EMPTY');
}
