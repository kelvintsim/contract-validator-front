import { marked } from "marked";
import DOMPurify from "dompurify";
import type { DifyOutputFile } from "./types";

marked.setOptions({ gfm: true, breaks: false });

/** Render Markdown (incl. GFM tables) to sanitized HTML. */
export function renderMarkdown(src: string): string {
  const raw = marked.parse(src ?? "", { async: false }) as string;
  return DOMPurify.sanitize(raw);
}

/**
 * Resolve a downloadable URL for a Dify output file.
 *
 * Dify Cloud returns public, pre-signed **HTTPS** URLs (on upload.dify.ai) — link
 * to those directly; they need no auth and proxying them only risks the rewrite
 * mangling the encoded query. HTTP or relative URLs (self-hosted Dify) still go
 * through the proxy to dodge mixed-content / add auth.
 */
export function fileDownloadUrl(file: DifyOutputFile): string | null {
  const url = file.url;
  if (!url) return null;
  if (/^https:\/\//i.test(url)) return url;
  return `/api/_file?url=${encodeURIComponent(url)}`;
}

export function fileDisplayName(file: DifyOutputFile, fallback = "report"): string {
  const raw = file.filename || file.name || `${fallback}.${(file.extension || "docx").replace(/^\./, "")}`;
  // Dify can return names containing slashes; strip path separators for a safe
  // download filename.
  return raw.replace(/[/\\]+/g, "-");
}
