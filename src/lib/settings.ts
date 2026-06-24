// Client-side settings: the Dify API base URL + app key (entered in the UI and
// persisted to localStorage), plus a stable per-browser `user` id.
//
// These are forwarded to the same-origin proxy via x-dify-base / x-dify-key
// headers; the proxy adds the Authorization header server-side.

const KEY_BASE = "dify.apiBase";
const KEY_APP_KEY = "dify.appKey";
const KEY_USER = "dify.user";

export interface Settings {
  apiBase: string;
  appKey: string;
}

// No pre-filled default: the user enters the base URL themselves (the field shows
// a greyed-out sample as a placeholder). The proxy needs an explicit value, so a
// silent default could mask a misconfiguration.
export function loadSettings(): Settings {
  return {
    apiBase: localStorage.getItem(KEY_BASE) ?? "",
    appKey: localStorage.getItem(KEY_APP_KEY) ?? "",
  };
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY_BASE, s.apiBase.trim());
  localStorage.setItem(KEY_APP_KEY, s.appKey.trim());
}

export function hasCredentials(s: Settings): boolean {
  return Boolean(s.apiBase.trim() && s.appKey.trim());
}

// Stable user id per browser session (CONTEXT §2): the same value must be used
// for run + form submit + resume.
export function getUserId(): string {
  let id = localStorage.getItem(KEY_USER);
  if (!id) {
    id = `web-${crypto.randomUUID()}`;
    localStorage.setItem(KEY_USER, id);
  }
  return id;
}
