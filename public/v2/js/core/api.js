import { store } from "./store.js";

export class ApiError extends Error {
  constructor(message, status, details) { super(message); this.status = status; this.details = details; }
}

export async function api(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { Accept: "application/json", ...options.headers };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const csrf = store.get().session?.csrfToken;
  if (!["GET", "HEAD", "OPTIONS"].includes(method) && csrf && !url.endsWith("/login") && !url.endsWith("/register")) headers["X-CSRF-Token"] = csrf;
  let response;
  try {
    response = await fetch(url, { method, headers, credentials: "same-origin", body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  let data = null;
  if (response.status !== 204) { try { data = await response.json(); } catch { data = null; } }
  if (!response.ok) {
    if (response.status === 401 && !url.includes("/api/auth/")) api.onUnauthorized?.();
    throw new ApiError(data?.error || "The request could not be completed.", response.status, data);
  }
  return data;
}
