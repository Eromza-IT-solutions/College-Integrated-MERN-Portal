// Base URL for every API call.
//
// In development it is a relative path handled by Vite's /api proxy, so the same build works from
// localhost and from a phone or another laptop using this computer's LAN address. If the API is
// hosted on a different origin, set VITE_API_URL when building (see client/.env.example).
export const API_BASE = import.meta.env.VITE_API_URL ?? "/api/v1";

const API_PATH = "/api/v1";

/**
 * A link the server gives for one of its own files (for example an uploaded syllabus PDF or gallery photo is stored
 * as "/api/v1/website/files/<name>"). Such a link is relative to the API server, so when the website is hosted on
 * another address than the API (VITE_API_URL set) it is pointed at the API server; otherwise it is left as it is.
 * Any other link (https://..., /assets/...) is returned unchanged.
 */
export function fileUrl(url, base = API_BASE) {
  if (typeof url !== "string" || !url.startsWith(`${API_PATH}/`)) return url;
  const root = String(base || API_PATH).replace(/\/+$/, "");
  return root === API_PATH ? url : `${root}${url.slice(API_PATH.length)}`;
}

/** The same for every such link inside an API answer (lists, items, attachments, images). Never sent back to the API. */
export function withFileUrls(value, base = API_BASE) {
  if (typeof value === "string") return fileUrl(value, base);
  if (Array.isArray(value)) return value.map((entry) => withFileUrls(entry, base));
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, withFileUrls(entry, base)]));
  }
  return value;
}
