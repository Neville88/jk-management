// Photo capture helpers: load, rotate, crop, blur check, JPEG export.
// Everything runs on the device; only the chosen images are uploaded.

export async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Draw image rotated by `quarter` * 90deg into a canvas, scaled to maxSide. */
export function rotatedCanvas(img, quarter, maxSide = 2400) {
  const q = ((quarter % 4) + 4) % 4;
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const c = document.createElement('canvas');
  c.width = q % 2 ? h : w;
  c.height = q % 2 ? w : h;
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.rotate((q * Math.PI) / 2);
  g.drawImage(img, -w / 2, -h / 2, w, h);
  return c;
}

export function cropCanvas(src, rect) {
  if (!rect || rect.w < 20 || rect.h < 20) return src;
  const c = document.createElement('canvas');
  c.width = Math.round(rect.w);
  c.height = Math.round(rect.h);
  c.getContext('2d').drawImage(src, rect.x, rect.y, rect.w, rect.h, 0, 0, rect.w, rect.h);
  return c;
}

/** Variance of the Laplacian on a small greyscale copy: low = blurry. */
export function sharpness(canvas) {
  const W = 480;
  const s = Math.min(1, W / canvas.width);
  const w = Math.max(3, Math.round(canvas.width * s));
  const h = Math.max(3, Math.round(canvas.height * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(canvas, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  let sum = 0;
  let sum2 = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = gray[i - 1] + gray[i + 1] + gray[i - w] + gray[i + w] - 4 * gray[i];
      sum += lap;
      sum2 += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  return sum2 / n - mean * mean;
}

export const BLUR_THRESHOLD = 60;

export function toJpeg(canvas, quality = 0.85) {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', quality));
}
