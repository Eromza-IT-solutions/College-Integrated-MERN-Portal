// Cropping the photo (80 x 100) and the signature (80 x 50): the chosen area keeps the target's aspect ratio (no
// stretching), the result is drawn at exactly the target size, saved as a JPEG under 500 KB and checked again.
import { describe, expect, it, vi } from "vitest";
import {
  MAX_UPLOAD_BYTES, centredOffset, checkOutput, clampOffset, coverScale, cropRect, croppedName, frameFor, jpegSize, renderCrop,
  sourceProblem, zoomOffset,
} from "./imageCrop";

const PHOTO = { width: 80, height: 100 };
const SIGNATURE = { width: 80, height: 50 };

/** The bytes of a minimal JPEG of this size (SOI, SOF0, EOI), padded to `bytes`. */
function jpegBytes(width, height, bytes = 0) {
  const head = [0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const pad = Math.max(0, bytes - head.length - 2);
  return new Uint8Array([...head, ...new Array(pad).fill(0), 0xff, 0xd9]);
}
const jpegBlob = (w, h, bytes) => new Blob([jpegBytes(w, h, bytes)], { type: "image/jpeg" });

describe("crop geometry", () => {
  it("the frame has the target's aspect ratio", () => {
    for (const target of [PHOTO, SIGNATURE]) {
      const frame = frameFor(target);
      expect(frame.width / frame.height).toBeCloseTo(target.width / target.height, 2);
    }
  });

  it("at zoom 1 the image covers the frame and the crop has the target's aspect ratio (nothing stretched)", () => {
    const natural = { width: 4000, height: 3000 }; // a landscape phone photo
    for (const target of [PHOTO, SIGNATURE]) {
      const frame = frameFor(target);
      const scale = coverScale(natural, frame);
      const rect = cropRect(natural, frame, scale, centredOffset(natural, frame, scale));
      expect(rect.sw / rect.sh).toBeCloseTo(target.width / target.height, 3);
      expect(rect.sx).toBeGreaterThanOrEqual(0);
      expect(rect.sy).toBeGreaterThanOrEqual(0);
      expect(rect.sx + rect.sw).toBeLessThanOrEqual(natural.width + 1e-6);
      expect(rect.sy + rect.sh).toBeLessThanOrEqual(natural.height + 1e-6);
    }
  });

  it("the picture cannot be moved off the frame", () => {
    const natural = { width: 1000, height: 1000 };
    const frame = frameFor(PHOTO);
    const scale = coverScale(natural, frame);
    expect(clampOffset({ x: 500, y: 500 }, natural, frame, scale)).toEqual({ x: 0, y: 0 });
    const far = clampOffset({ x: -99999, y: -99999 }, natural, frame, scale);
    expect(far.x).toBeCloseTo(frame.width - natural.width * scale);
    expect(far.y).toBeCloseTo(frame.height - natural.height * scale);
  });

  it("zooming in shows a smaller area around the same centre, still with the same aspect ratio", () => {
    const natural = { width: 2000, height: 2000 };
    const frame = frameFor(PHOTO);
    const base = coverScale(natural, frame);
    const start = centredOffset(natural, frame, base);
    const before = cropRect(natural, frame, base, start);
    const zoomed = zoomOffset(start, natural, frame, base, base * 2);
    const after = cropRect(natural, frame, base * 2, zoomed);
    expect(after.sw).toBeCloseTo(before.sw / 2);
    expect(after.sx + after.sw / 2).toBeCloseTo(before.sx + before.sw / 2);
    expect(after.sw / after.sh).toBeCloseTo(0.8);
  });
});

describe("the cropped file", () => {
  it("jpegSize reads the real pixel size from the bytes", () => {
    expect(jpegSize(jpegBytes(80, 100))).toEqual({ width: 80, height: 100 });
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBeNull();
  });

  it("checkOutput accepts a JPEG of exactly the target size under 500 KB", async () => {
    expect(await checkOutput(jpegBlob(80, 100), PHOTO)).toBe("");
    expect(await checkOutput(jpegBlob(80, 50), SIGNATURE)).toBe("");
  });

  it("checkOutput refuses a wrong size, a non-JPEG and anything of 500 KB or more", async () => {
    expect(await checkOutput(jpegBlob(80, 100), SIGNATURE)).toMatch(/80 x 100 pixels; it must be 80 x 50/);
    expect(await checkOutput(new Blob(["x"], { type: "image/png" }), PHOTO)).toMatch(/JPEG/);
    expect(await checkOutput(jpegBlob(80, 100, MAX_UPLOAD_BYTES + 10), PHOTO)).toMatch(/under 500 KB/);
  });

  it("renderCrop draws the chosen area at exactly the target size and lowers the quality until it is under 500 KB", async () => {
    const drawImage = vi.fn();
    const qualities = [];
    const canvas = {
      width: 0, height: 0,
      getContext: () => ({ drawImage, fillRect: vi.fn(), fillStyle: "", imageSmoothingEnabled: false, imageSmoothingQuality: "" }),
      // A big picture at high quality, small enough from 0.75 down.
      toBlob: (cb, type, q) => { qualities.push(q); cb(jpegBlob(canvas.width, canvas.height, q > 0.8 ? 600 * 1024 : 20 * 1024)); },
    };
    const doc = { createElement: () => canvas };
    const rect = { sx: 10, sy: 20, sw: 800, sh: 1000 };
    const { blob, quality } = await renderCrop({}, rect, PHOTO, { document: doc });
    expect([canvas.width, canvas.height]).toEqual([80, 100]);
    expect(drawImage).toHaveBeenCalledWith({}, 10, 20, 800, 1000, 0, 0, 80, 100);
    expect(qualities).toEqual([0.92, 0.85, 0.75]);
    expect(quality).toBe(0.75);
    expect(await checkOutput(blob, PHOTO)).toBe("");
  });

  it("renderCrop says so when the browser cannot draw", async () => {
    const doc = { createElement: () => ({ getContext: () => null }) };
    await expect(renderCrop({}, { sx: 0, sy: 0, sw: 1, sh: 1 }, PHOTO, { document: doc })).rejects.toThrow(/cannot crop/);
  });

  it("the picture to crop must be a JPEG or PNG image of a sensible size; the result is always named .jpg", () => {
    expect(sourceProblem(new File(["x"], "a.gif", { type: "image/gif" }))).toMatch(/JPEG/);
    expect(sourceProblem(new File(["x"], "a.jpg", { type: "image/jpeg" }))).toBe("");
    expect(sourceProblem({ type: "image/png", size: 20 * 1024 * 1024 })).toMatch(/too large/);
    expect(croppedName("My Photo.PNG", "photo")).toBe("My Photo.jpg");
    expect(croppedName("", "signature")).toBe("signature.jpg");
  });
});
