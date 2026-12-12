import axios from "axios";
import { API_BASE } from "./apiBase";
import { readTabSessionToken } from "./tabSession";

const http = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

const setHeader = (headers, name, value) => {
  if (!headers) return;
  if (typeof headers.set === "function") headers.set(name, value);
  else headers[name] = value;
};

// Every request says which tab it comes from. With a token the server uses that tab's own session;
// without one it treats the tab as signed out instead of borrowing another tab's cookie.
http.interceptors.request.use((config) => {
  setHeader(config.headers, "X-Session-Mode", "tab");
  const token = readTabSessionToken();
  if (token) setHeader(config.headers, "X-Session-Token", token);
  return config;
});

let onUnauthorized = null;
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

// Auth endpoints answer 401 for ordinary reasons (wrong password, no session yet), not "session expired".
const isAuthEndpoint = (url = "") => url.includes("/auth/");

http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && !isAuthEndpoint(error.config?.url)) {
      onUnauthorized?.();
    }

    const response = error.response;
    const data = response?.data;
    const apiMessage = data?.error?.message ?? data?.message;

    // A plain static file server answers unknown API paths with an HTML page (or an empty 404),
    // not the API's JSON error. That usually means the request never reached the backend.
    const htmlBody = typeof data === "string" && /^\s*</.test(data);
    const htmlHeader = String(response?.headers?.["content-type"] ?? "").includes("text/html");
    const staticHost404 = response?.status === 404 && !apiMessage
      && (htmlBody || htmlHeader || data === "" || data === undefined);

    const message = apiMessage
      ?? (staticHost404
        ? "The web app could not reach the API server (404). Start the backend and check VITE_API_URL or the /api proxy so login requests reach it."
        : error.message ?? "Something went wrong. Please try again.");

    return Promise.reject(new Error(message, { cause: error }));
  },
);

export default http;
