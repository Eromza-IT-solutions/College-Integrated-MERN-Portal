import { ArrowLeft } from "lucide-react";

/**
 * Shared "Back to Home" / "Back" control for the public website.
 *
 * The look is the pill used on the Gallery page: translucent white on a dark
 * banner, rounded, with a 12px semibold label and a left arrow.
 *
 * Props
 *  - href   : link target (default "/")
 *  - label  : visible text (default "Back to Home")
 *  - onClick: optional click handler; call preventDefault() in it to handle
 *             navigation yourself (e.g. react-router or an onBack callback)
 */
export default function PublicBackButton({ href = "/", label = "Back to Home", onClick }) {
  return (
    <>
      <style>{css}</style>
      <a href={href} className="public-back" onClick={onClick}>
        <ArrowLeft size={14} aria-hidden="true" /> {label}
      </a>
    </>
  );
}

const css = `
.public-back{position:absolute;top:16px;left:16px;display:inline-flex;align-items:center;gap:7px;padding:8px 16px;border-radius:999px;
  color:#fff!important;text-decoration:none!important;font:600 12px 'Open Sans',system-ui,sans-serif;
  background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.45);backdrop-filter:blur(4px);
  transition:background .15s;z-index:3}
.public-back:hover{background:rgba(255,255,255,.24)}
.public-back:focus-visible{outline:3px solid #e3b82b;outline-offset:2px}
@media(max-width:480px){.public-back{top:12px;left:12px;padding:7px 13px}}
@media(prefers-reduced-motion:reduce){.public-back{transition:none}}
`;
