'use client';

/** Re-encodes a data URL to a smaller JPEG so archives do not fill storage. */
export async function compress(dataUrl: string, maxWidth = 720, quality = 0.82): Promise<string> {
  const image = await loadImage(dataUrl);
  const scale = Math.min(1, maxWidth / image.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Decodes the source once and encodes several sizes from it. Where available
 * the whole encode runs in an OffscreenCanvas worker; otherwise it falls back
 * to a single source decode on the main thread.
 */
export async function compressVariants(
  dataUrl: string,
  variants: Array<{ maxWidth: number; quality: number }>,
): Promise<string[]> {
  if (!workerUnavailable && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try {
      const blobs = await workerCompress(dataUrl, variants);
      return await Promise.all(blobs.map(blobToDataUrl));
    } catch {
      workerUnavailable = true;
    }
  }
  const image = await loadImage(dataUrl);
  const outputs: string[] = [];
  for (let index = 0; index < variants.length; index += 1) {
    const variant = variants[index];
    const scale = Math.min(1, variant.maxWidth / image.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      outputs.push(dataUrl);
    } else {
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      outputs.push(canvas.toDataURL('image/jpeg', variant.quality));
    }
    if (index < variants.length - 1) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
  }
  return outputs;
}

let worker: Worker | null = null;
let workerUnavailable = false;
let workerSequence = 0;
const workerRequests = new Map<
  number,
  { resolve: (blobs: Blob[]) => void; reject: (error: Error) => void }
>();

function getImageWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker('/image-worker.js');
  } catch {
    workerUnavailable = true;
    return null;
  }
  worker.onmessage = (event: MessageEvent<{ id?: number; results?: Blob[]; error?: string }>) => {
    const id = event.data?.id;
    if (id === undefined) return;
    const request = workerRequests.get(id);
    if (!request) return;
    workerRequests.delete(id);
    if (event.data.error) request.reject(new Error(event.data.error));
    else request.resolve(event.data.results ?? []);
  };
  worker.onerror = () => {
    workerUnavailable = true;
    for (const request of workerRequests.values()) request.reject(new Error('图片压缩 worker 出错'));
    workerRequests.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

async function workerCompress(
  dataUrl: string,
  variants: Array<{ maxWidth: number; quality: number }>,
): Promise<Blob[]> {
  const target = getImageWorker();
  if (!target) throw new Error('Worker unavailable');
  const blob = await fetch(dataUrl).then((response) => response.blob());
  const id = ++workerSequence;
  return new Promise<Blob[]>((resolve, reject) => {
    workerRequests.set(id, { resolve, reject });
    target.postMessage({ id, blob, variants });
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('图片编码失败'));
    reader.readAsDataURL(blob);
  });
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片加载失败'));
    image.src = src;
  });
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}
