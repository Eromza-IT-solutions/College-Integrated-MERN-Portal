import { useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut, RotateCcw, Check, X } from "lucide-react";
import {
  MAX_ZOOM, centredOffset, checkOutput, clampOffset, coverScale, cropRect, frameFor, renderCrop, zoomOffset,
} from "./imageCrop";

/**
 * Crop a photo or signature to the exact size the college asks for. The frame has the target's aspect ratio; the
 * applicant moves (drag or arrow keys) and zooms the picture under it, sees the result at its real size, then
 * confirms. The result is a JPEG of exactly target.width x target.height pixels under 500 KB, checked before it is
 * handed back with onDone({ blob, dataUrl }).
 */
export default function ImageCropModal({ source, target, title, onCancel, onDone }) {
  const frame = frameFor(target);
  const [img, setImg] = useState(null);
  const [natural, setNatural] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const drag = useRef(null);
  const preview = useRef(null);
  const dialog = useRef(null);

  // Load the chosen picture.
  useEffect(() => {
    let live = true;
    const image = new Image();
    image.onload = () => {
      if (!live) return;
      const n = { width: image.naturalWidth, height: image.naturalHeight };
      if (!n.width || !n.height) return setError("This picture could not be read. Choose another one.");
      setImg(image);
      setNatural(n);
      setZoom(1);
      setOffset(centredOffset(n, frame, coverScale(n, frame)));
    };
    image.onerror = () => live && setError("This picture could not be read. Choose another JPEG / JPG file.");
    image.src = source;
    return () => { live = false; };
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { dialog.current?.focus(); }, []);

  const base = natural ? coverScale(natural, frame) : 1;
  const scale = base * zoom;
  const rect = natural ? cropRect(natural, frame, scale, offset) : null;

  // Live preview at the real output size.
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas || !img || !rect) return;
    const ctx = canvas.getContext?.("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, target.width, target.height);
  });

  const setZoomTo = (z) => {
    if (!natural) return;
    const next = Math.min(MAX_ZOOM, Math.max(1, z));
    setOffset((o) => zoomOffset(o, natural, frame, base * zoom, base * next));
    setZoom(next);
  };
  const moveBy = (dx, dy) => natural && setOffset((o) => clampOffset({ x: o.x + dx, y: o.y + dy }, natural, frame, scale));
  const reset = () => {
    if (!natural) return;
    setZoom(1);
    setOffset(centredOffset(natural, frame, base));
  };

  const onPointerDown = (e) => {
    if (!natural) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    moveBy(dx, dy);
  };
  const onPointerUp = () => { drag.current = null; };
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 10 : 2;
    const keys = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (keys[e.key]) { e.preventDefault(); moveBy(...keys[e.key]); }
    else if (e.key === "+" || e.key === "=") { e.preventDefault(); setZoomTo(zoom + 0.1); }
    else if (e.key === "-") { e.preventDefault(); setZoomTo(zoom - 0.1); }
  };

  const confirm = async () => {
    if (!img || !rect || busy) return;
    setBusy(true);
    setError("");
    try {
      const { blob } = await renderCrop(img, rect, target);
      const problem = await checkOutput(blob, target);
      if (problem) throw new Error(problem);
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error("The cropped image could not be shown."));
        r.readAsDataURL(blob);
      });
      onDone({ blob, dataUrl });
    } catch (err) {
      setError(err?.message || "The picture could not be cropped. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="presentation"
      style={{ position: "fixed", inset: 0, background: "rgba(15,29,87,.55)", display: "grid", placeItems: "center", zIndex: 1000, padding: 16 }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        style={{ background: "#fff", borderRadius: 16, padding: 20, width: "min(560px, 100%)", maxHeight: "100%", overflow: "auto", boxShadow: "0 24px 60px rgba(15,29,87,.35)" }}
      >
        <h3 className="step-h" style={{ margin: 0 }}>{title}</h3>
        <p className="lead" style={{ margin: "4px 0 14px", fontSize: 13 }}>
          Drag the picture (or use the arrow keys) and zoom so the frame shows what should be uploaded. It is saved at exactly {target.width} x {target.height} pixels.
        </p>

        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div
            data-testid="crop-frame"
            role="application"
            aria-label="Crop area: drag or use the arrow keys to move the picture, + and - to zoom"
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={(e) => setZoomTo(zoom + (e.deltaY < 0 ? 0.1 : -0.1))}
            onKeyDown={onKeyDown}
            style={{
              position: "relative", width: frame.width, height: frame.height, overflow: "hidden", borderRadius: 8,
              background: "#e5e8f4", cursor: natural ? "move" : "default", touchAction: "none", outline: "2px solid var(--navy, #0f1d57)", flexShrink: 0,
            }}
          >
            {natural && (
              <img
                src={source}
                alt=""
                draggable={false}
                style={{
                  position: "absolute", left: 0, top: 0, width: natural.width * scale, height: natural.height * scale,
                  maxWidth: "none", transform: `translate(${offset.x}px, ${offset.y}px)`, userSelect: "none", pointerEvents: "none",
                }}
              />
            )}
            {!natural && !error && <span style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", fontSize: 13 }}>Loading…</span>}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 150 }}>
            <span className="lbl" style={{ fontSize: 12, fontWeight: 600 }}>Preview ({target.width} x {target.height} px)</span>
            <canvas
              ref={preview}
              width={target.width}
              height={target.height}
              aria-label="Cropped preview"
              style={{ width: target.width, height: target.height, border: "1px solid #d6dbef", borderRadius: 4, background: "#fff" }}
            />
            <label style={{ fontSize: 12, fontWeight: 600, display: "flex", flexDirection: "column", gap: 4 }}>
              Zoom
              <input
                type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} disabled={!natural}
                aria-label="Zoom" onChange={(e) => setZoomTo(Number(e.target.value))}
              />
            </label>
            <div className="btns" style={{ gap: 6 }}>
              <button type="button" className="mini" aria-label="Zoom out" disabled={!natural} onClick={() => setZoomTo(zoom - 0.2)}><ZoomOut size={14} /></button>
              <button type="button" className="mini" aria-label="Zoom in" disabled={!natural} onClick={() => setZoomTo(zoom + 0.2)}><ZoomIn size={14} /></button>
              <button type="button" className="mini" aria-label="Reset crop" disabled={!natural} onClick={reset}><RotateCcw size={14} /></button>
            </div>
          </div>
        </div>

        {error && <small className="e" role="alert" style={{ display: "block", marginTop: 12, color: "#d92d20", fontSize: 12.5 }}>{error}</small>}

        <div className="btns" style={{ marginTop: 18, justifyContent: "flex-end" }}>
          <button type="button" className="btn ghost" onClick={onCancel}><X size={15} /> Cancel</button>
          <button type="button" className="btn" onClick={confirm} disabled={!natural || busy}><Check size={15} /> {busy ? "Saving…" : "Use this crop"}</button>
        </div>
      </div>
    </div>
  );
}
