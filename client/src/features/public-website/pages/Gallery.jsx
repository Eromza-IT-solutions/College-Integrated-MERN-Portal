import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, ChevronLeft, ChevronRight, Play, ZoomIn, ExternalLink, ImageOff } from "lucide-react";
import { useApiData } from "../../../hooks/useApiData";
import { fetchAllPublic } from "../publicContent";

/* ------------------------------------------------------------------ */
/* DATA — edit here. Images come from the college site; to host them   */
/* yourself copy the folder into /public and change IMG.               */
/* ------------------------------------------------------------------ */
const IMG = "https://abedainamdarcollege.org.in/assets/images/gallery";

const ITEMS = [
  { id: "p1", type: "photo", src: `${IMG}/h1.jpg`, caption: "Campus photo 1" },
  { id: "v1", type: "video", src: `${IMG}/h2.jpg`, provider: "vimeo", videoId: "45830194", caption: "College video 1" },
  { id: "p2", type: "photo", src: `${IMG}/w2.jpg`, caption: "Campus photo 2" },
  { id: "p3", type: "photo", src: `${IMG}/1.jpg`, caption: "Campus photo 3" },
  { id: "v2", type: "video", src: `${IMG}/4.jpg`, provider: "youtube", videoId: "0O2aH4XLbto", caption: "College video 2" },
  { id: "p4", type: "photo", src: `${IMG}/2.jpg`, caption: "Campus photo 4" },
  { id: "p5", type: "photo", src: `${IMG}/3.jpg`, caption: "Campus photo 5" },
  { id: "p6", type: "photo", src: `${IMG}/5.jpg`, caption: "Campus photo 6" },
  { id: "p7", type: "photo", src: `${IMG}/6.jpg`, caption: "Campus photo 7" },
];

const FILTERS = [["all", "All"], ["photo", "Photos"], ["video", "Videos"]];

// What the Website Admin has published ("Gallery & Documents") as gallery items.
const fromStoredGallery = (records) =>
  records.flatMap((item) => {
    const meta = item.meta || {};
    if (meta.mediaType === "video" || meta.videoId) {
      return [{
        id: `stored-${item.id}`,
        type: "video",
        src: item.imageUrl || item.images?.[0]?.url || "",
        provider: meta.provider || "youtube",
        videoId: meta.videoId || "",
        caption: item.title,
      }];
    }
    const images = item.images?.length
      ? item.images
      : item.imageUrl
        ? [{ url: item.imageUrl, caption: item.title }]
        : [];
    return images.map((image, index) => ({
      id: `stored-${item.id}-${index}`,
      type: "photo",
      src: image.url,
      caption: image.caption || item.title,
    }));
  });

const embedUrl = (it) =>
  it.provider === "youtube"
    ? `https://www.youtube-nocookie.com/embed/${it.videoId}?autoplay=1&rel=0`
    : `https://player.vimeo.com/video/${it.videoId}?autoplay=1`;
const watchUrl = (it) =>
  it.type === "video" ? (it.provider === "youtube" ? `https://www.youtube.com/watch?v=${it.videoId}` : `https://vimeo.com/${it.videoId}`) : it.src;

/* ------------------------------------------------------------------ */
/* Lightbox                                                            */
/* ------------------------------------------------------------------ */
function Lightbox({ items, index, onClose, onIndex }) {
  const item = items[index];
  const closeRef = useRef(null);
  const touch = useRef(null);
  const n = items.length;

  const prev = useCallback(() => onIndex((index - 1 + n) % n), [index, n, onIndex]);
  const next = useCallback(() => onIndex((index + 1) % n), [index, n, onIndex]);

  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "Tab") { // keep focus inside the dialog
        const f = [...document.querySelectorAll(".gl-box button, .gl-box a")].filter((x) => !x.disabled);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose, prev, next]);

  // preload neighbouring photos so arrows feel instant
  useEffect(() => {
    [items[(index + 1) % n], items[(index - 1 + n) % n]].forEach((it) => { if (it.type === "photo") new Image().src = it.src; });
  }, [index, items, n]);

  const onTouchStart = (e) => { touch.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => {
    if (touch.current == null) return;
    const dx = e.changedTouches[0].clientX - touch.current;
    touch.current = null;
    if (Math.abs(dx) > 50) (dx > 0 ? prev : next)();
  };

  return (
    <div className="gl-back" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="gl-box" role="dialog" aria-modal="true" aria-label={item.caption} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <header>
          <span>{index + 1} / {n}</span>
          <div>
            <a href={watchUrl(item)} target="_blank" rel="noopener noreferrer" aria-label="Open original in a new tab"><ExternalLink size={16} /></a>
            <button type="button" ref={closeRef} onClick={onClose} aria-label="Close"><X size={20} /></button>
          </div>
        </header>

        <div className="gl-stage">
          {n > 1 && <button type="button" className="nav l" onClick={prev} aria-label="Previous"><ChevronLeft size={26} /></button>}
          {item.type === "video" ? (
            <iframe key={item.id} title={item.caption} src={embedUrl(item)} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          ) : (
            <img key={item.id} src={item.src} alt={item.caption} />
          )}
          {n > 1 && <button type="button" className="nav r" onClick={next} aria-label="Next"><ChevronRight size={26} /></button>}
        </div>

        <footer>
          <b>{item.caption}</b>
          <div className="gl-thumbs" role="tablist" aria-label="Choose item">
            {items.map((t, i) => (
              <button key={t.id} type="button" role="tab" aria-selected={i === index} className={i === index ? "on" : ""} onClick={() => onIndex(i)} aria-label={t.caption}>
                <img src={t.src} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
export default function GalleryPage() {
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(null); // index inside the filtered list
  const [broken, setBroken] = useState(() => new Set());
  const { data: storedGallery } = useApiData(() =>
    fetchAllPublic("gallery").then(fromStoredGallery).catch(() => []),
  );

  // Use the published gallery as soon as there is one; until then the built-in photos.
  const allItems = useMemo(
    () => (storedGallery?.length ? storedGallery : ITEMS),
    [storedGallery],
  );
  const items = useMemo(
    () => allItems.filter((i) => !broken.has(i.id) && (filter === "all" || i.type === filter)),
    [allItems, filter, broken],
  );
  const counts = useMemo(() => ({
    all: allItems.filter((i) => !broken.has(i.id)).length,
    photo: allItems.filter((i) => i.type === "photo" && !broken.has(i.id)).length,
    video: allItems.filter((i) => i.type === "video" && !broken.has(i.id)).length,
  }), [allItems, broken]);

  return (
    <div className="gal">
      <style>{css}</style>

      <header className="banner">
        <h1>Gallery</h1>
        <p>Moments from Abeda Inamdar Senior College</p>
      </header>

      <main className="wrap">
        <div className="chips" role="tablist" aria-label="Filter gallery">
          {FILTERS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={filter === id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>
              {label} <span>{counts[id]}</span>
            </button>
          ))}
        </div>

        {items.length ? (
          <ul className="grid" key={filter}>
            {items.map((it, i) => (
              <li key={it.id} style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}>
                <button type="button" onClick={() => setOpen(i)} aria-label={`${it.type === "video" ? "Play" : "View"} ${it.caption}`}>
                  <img src={it.src} alt="" loading="lazy" onError={() => setBroken((b) => new Set(b).add(it.id))} />
                  <span className="ov">
                    <span className="ic">{it.type === "video" ? <Play size={22} fill="currentColor" /> : <ZoomIn size={22} />}</span>
                    <em>{it.caption}</em>
                  </span>
                  {it.type === "video" && <i className="tag">Video</i>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="none"><ImageOff size={32} /> Nothing to show here yet.</p>
        )}
      </main>

      {open !== null && items[open] && <Lightbox items={items} index={open} onClose={() => setOpen(null)} onIndex={setOpen} />}
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&display=swap');
.gal{--navy:#1d3567;--red:#e11d48;--gold:#e3b82b;position:relative;overflow:hidden;font-family:'Open Sans',system-ui,sans-serif;color:#e8ecff;min-height:100vh;
  background:
    radial-gradient(circle at 12% 8%,rgba(227,184,43,.18),transparent 34%),
    radial-gradient(circle at 92% 30%,rgba(225,29,72,.22),transparent 38%),
    radial-gradient(circle at 20% 92%,rgba(59,87,196,.35),transparent 40%),
    linear-gradient(160deg,#0a1440 0%,#14246b 45%,#26286a 72%,#5a1535 100%);background-attachment:fixed}
.gal::before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.07;
  background-image:linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px);background-size:46px 46px}
.gal>*{position:relative}
.gal *{box-sizing:border-box}
.gal button:focus-visible,.gal a:focus-visible{outline:3px solid var(--gold);outline-offset:2px}

.banner{position:relative;height:190px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;padding:0 16px}
.banner h1{margin:0;color:#fff;font:700 49.5px 'Open Sans',sans-serif;text-shadow:0 4px 20px rgba(0,0,0,.35)}
.banner h1::after{content:"";display:block;width:64px;height:4px;margin:12px auto 0;border-radius:4px;background:linear-gradient(90deg,var(--gold),var(--red))}
.banner p{margin:12px 0 0;color:#e3b82b;font-size:15.5px;font-weight:600;letter-spacing:.1em;text-transform:uppercase}
.back{position:absolute;top:16px;left:16px;display:inline-flex;align-items:center;gap:7px;padding:8px 16px;border-radius:999px;color:#fff;text-decoration:none;
  font:600 14px 'Open Sans',sans-serif;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.45);backdrop-filter:blur(4px);transition:background .15s}
.back:hover{background:rgba(255,255,255,.24)}

.wrap{width:min(1040px,100%);margin:0 auto;padding:40px 20px 80px}
.chips{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-bottom:34px}
.chips button{display:inline-flex;align-items:center;gap:8px;padding:10px 22px;border-radius:999px;cursor:pointer;background:rgba(255,255,255,.08);color:#fff;
  border:1.5px solid rgba(255,255,255,.28);backdrop-filter:blur(6px);font:600 16px 'Open Sans',sans-serif;transition:all .15s}
.chips button span{display:inline-grid;place-items:center;min-width:22px;height:22px;padding:0 6px;border-radius:99px;background:rgba(255,255,255,.16);font-size:13.5px}
.chips button:hover{border-color:#fff;background:rgba(255,255,255,.16)}
.chips button.on{background:var(--gold);color:#241c00;border-color:var(--gold);box-shadow:0 10px 24px rgba(227,184,43,.35)}
.chips button.on span{background:rgba(0,0,0,.15);color:#241c00}

.grid{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px}
.grid li{margin:0;animation:pop .45s ease both}
@keyframes pop{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}
.grid button{position:relative;display:block;width:100%;aspect-ratio:4/3;padding:0;border:0;border-radius:12px;overflow:hidden;cursor:pointer;background:#1a2560;
  border:2px solid rgba(255,255,255,.14);box-shadow:0 8px 22px rgba(0,0,0,.35);transition:box-shadow .25s,transform .25s,border-color .25s}
.grid img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .5s ease}
.grid button:hover{border-color:var(--gold);box-shadow:0 18px 38px rgba(0,0,0,.5),0 0 0 4px rgba(227,184,43,.18);transform:translateY(-4px)}
.grid button:hover img{transform:scale(1.06)}
.ov{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#fff;
  background:linear-gradient(180deg,rgba(15,29,87,.15),rgba(15,29,87,.75));opacity:0;transition:opacity .25s}
.ov em{font-style:normal;font-size:15.5px;font-weight:600;padding:0 14px;text-align:center}
.ic{width:42px;height:42px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.2);border:1.5px solid rgba(255,255,255,.7);backdrop-filter:blur(3px);transform:scale(.8);transition:transform .25s}
.grid button:hover .ov,.grid button:focus-visible .ov{opacity:1}
.grid button:hover .ic,.grid button:focus-visible .ic{transform:none}
.tag{position:absolute;top:12px;left:12px;padding:3px 11px;border-radius:99px;background:var(--red);color:#fff;font:700 13px 'Open Sans',sans-serif;font-style:normal;letter-spacing:.05em;text-transform:uppercase}
.none{display:flex;flex-direction:column;align-items:center;gap:10px;padding:70px 16px;color:#c8d0f5;font-size:17.5px}

/* lightbox */
.gl-back{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:16px;background:rgba(8,12,34,.9);backdrop-filter:blur(4px);animation:fade .2s ease}
@keyframes fade{from{opacity:0}to{opacity:1}}
.gl-box{width:min(860px,100%);max-height:100%;display:flex;flex-direction:column;gap:12px;color:#fff}
.gl-box header{display:flex;justify-content:space-between;align-items:center;font-size:15.5px;font-weight:600;color:#c8d0f5}
.gl-box header div{display:flex;gap:8px}
.gl-box header a,.gl-box header button{width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;text-decoration:none}
.gl-box header a:hover,.gl-box header button:hover{background:rgba(255,255,255,.25)}
.gl-stage{position:relative;display:grid;place-items:center;min-height:0;height:min(58vh,500px);border-radius:14px;overflow:hidden;background:#000}
.gl-stage img{max-width:100%;max-height:100%;object-fit:contain;animation:fade .25s ease}
.gl-stage iframe{width:100%;height:100%;border:0}
.nav{position:absolute;top:50%;transform:translateY(-50%);z-index:2;width:46px;height:46px;border:0;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.16);color:#fff;cursor:pointer;backdrop-filter:blur(4px)}
.nav:hover{background:rgba(255,255,255,.32)}.nav.l{left:12px}.nav.r{right:12px}
.gl-box footer{display:grid;gap:10px;justify-items:center}
.gl-box footer b{font-size:16.5px;font-weight:600}
.gl-thumbs{display:flex;gap:8px;max-width:100%;overflow-x:auto;padding:4px;scrollbar-width:thin}
.gl-thumbs button{flex:none;width:62px;height:46px;padding:0;border:2px solid transparent;border-radius:8px;overflow:hidden;cursor:pointer;opacity:.55;background:#222;transition:all .15s}
.gl-thumbs button img{width:100%;height:100%;object-fit:cover;display:block}
.gl-thumbs button:hover{opacity:.9}.gl-thumbs button.on{opacity:1;border-color:var(--gold)}

@media(max-width:640px){
  .banner{height:160px}.banner h1{font-size:37.5px;margin-top:22px}
  .wrap{padding:28px 14px 60px}
  .grid{grid-template-columns:repeat(2,1fr);gap:10px}
  .gl-stage{height:56vh}.nav{width:40px;height:40px}
  .gl-thumbs button{width:52px;height:40px}
}
@media(prefers-reduced-motion:reduce){.grid li,.gl-back,.gl-stage img{animation:none}.grid button,.grid img,.ov,.ic,.back{transition:none}}
`;