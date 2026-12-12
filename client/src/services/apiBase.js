// Base URL for every API call.
//
// In development it is a relative path handled by Vite's /api proxy, so the same build works from
// localhost and from a phone or another laptop using this computer's LAN address. If the API is
// hosted on a different origin, set VITE_API_URL when building (see client/.env.example).
export const API_BASE = import.meta.env.VITE_API_URL ?? "/api/v1";
