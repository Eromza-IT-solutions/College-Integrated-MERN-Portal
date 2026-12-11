/* ------------------------------------------------------------------ */
/* Photo / signature cropping: the geometry and the JPEG output.       */
/* The crop frame always has the target's aspect ratio (photo 80x100, */
/* signature 80x50), so the chosen area is resized without stretching. */
/* The server checks the type, size and pixel size again on upload.   */
/* ------------------------------------------------------------------ */

export const MAX_UPLOAD_BYTES = 500 * 1024;
// The picture the applicant starts from may be a large phone photo; only the cropped result must be under 500 KB.
export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
export const SOURCE_TYPES = ["image/jpeg", "image/png"];
export const MAX_ZOOM = 4;
const QUALITIES = [0.92, 0.85, 0.75, 0.6, 0.45, 0.3];

/** The on-screen crop frame: the target's aspect ratio, fitted in a box of `box` x `box` pixels. */
export function frameFor(target, box = 280) {
  const k = Math.min(box / target.width, box / target.height);
  return { width: Math.round(target.width * k), height: Math.round(target.height * k) };
}

/** The smallest scale at which the image still covers the whole frame (zoom 1). */
export function coverScale(natural, frame) {
  return Math.max(frame.width / natural.width, frame.height / natural.height);
}

/**
 * Keeps the image covering the frame. `offset` is where the image's top-left corner sits, relative to the frame's
 * top-left corner (always <= 0 on both axes once clamped).
 */
export function clampOffset(offset, natural, frame, scale) {
  const w = natural.width * scale;
  const h = natural.height * scale;
  return {
    x: Math.min(0, Math.max(frame.width - w, offset.x)),
    y: Math.min(0, Math.max(frame.height - h, offset.y)),
  };
}

/** The image centred in the frame at this scale. */
export function centredOffset(natural, frame, scale) {
  return clampOffset({ x: (frame.width - natural.width * scale) / 2, y: (frame.height - natural.height * scale) / 2 }, natural, frame, scale);
}

/** A new offset after zooming from `from` to `to`, keeping the point at the frame's centre where it was. */
export function zoomOffset(offset, natural, frame, from, to) {
  const cx = frame.width / 2;
  const cy = frame.height / 2;
  const next = { x: cx - ((cx - offset.x) / from) * to, y: cy - ((cy - offset.y) / from) * to };
  return clampOffset(next, natural, frame, to);
}

/** The part of the original image (in its own pixels) that the frame shows. Same aspect ratio as the frame. */
export function cropRect(natural, frame, scale, offset) {
  const o = clampOffset(offset, natural, frame, scale);
  const sw = Math.min(natural.width, frame.width / scale);
  const sh = Math.min(natural.height, frame.height / scale);
  return {
    sx: Math.max(0, Math.min(natural.width - sw, -o.x / scale)),
    sy: Math.max(0, Math.min(natural.height - sh, -o.y / scale)),
    sw,
    sh,
  };
}

/** Width and height read from a JPEG's own bytes (its SOF marker), or null when the bytes are not a JPEG. */
export function jpegSize(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (b[i + 2] << 8) | b[i + 3];
    const sof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (sof && i + 8 < b.length) return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    i += 2 + length;
  }
  return null;
}

const readBytes = (blob) =>
  typeof blob.arrayBuffer === "function"
    ? blob.arrayBuffer()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(r.error);
        r.readAsArrayBuffer(blob);
      });

/** Checks a finished file: a JPEG, under 500 KB, exactly the target's pixel size. Answers "" or the problem. */
export async function checkOutput(blob, target, maxBytes = MAX_UPLOAD_BYTES) {
  if (!blob || blob.type !== "image/jpeg") return "The cropped image could not be saved as a JPEG.";
  if (blob.size > maxBytes) return `The cropped image is ${Math.ceil(blob.size / 1024)} KB; it must be under ${Math.round(maxBytes / 1024)} KB.`;
  const size = jpegSize(await readBytes(blob));
  if (!size) return "The cropped image could not be read back.";
  if (size.width !== target.width || size.height !== target.height) {
    return `The cropped image is ${size.width} x ${size.height} pixels; it must be ${target.width} x ${target.height}.`;
  }
  return "";
}

const toBlob = (canvas, quality) => new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));

/**
 * Draws the chosen area at exactly the target size and saves it as a JPEG under `maxBytes`, lowering the quality
 * until it fits. Answers { blob, quality }. Throws when the browser cannot draw or encode the image.
 */
export async function renderCrop(img, rect, target, { maxBytes = MAX_UPLOAD_BYTES, document: doc = globalThis.document } = {}) {
  const canvas = doc.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser cannot crop images. Please use a current version of Chrome, Edge, Firefox or Safari.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff"; // a transparent PNG becomes white, not black, as a JPEG
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, target.width, target.height);
  for (const quality of QUALITIES) {
    const blob = await toBlob(canvas, quality);
    if (!blob) break;
    if (blob.size <= maxBytes) return { blob, quality };
  }
  throw new Error("The cropped image could not be made smaller than 500 KB. Please choose another picture.");
}

/** Problem with the picture the applicant chose to crop, or "". */
export function sourceProblem(file) {
  if (!file) return "No file chosen";
  if (!SOURCE_TYPES.includes(file.type)) return "Choose a JPEG / JPG (or PNG) picture";
  if (file.size > MAX_SOURCE_BYTES) return "The picture is too large to crop (over 15 MB). Choose a smaller one.";
  return "";
}

/** The file name the cropped picture is uploaded as (always .jpg). */
export const croppedName = (name, fallback) => `${String(name || fallback).replace(/\.[^.]*$/, "") || fallback}.jpg`;
