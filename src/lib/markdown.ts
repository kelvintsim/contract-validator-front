import { marked } from "marked";
import DOMPurify from "dompurify";
import type { DifyOutputFile } from "./types";

marked.setOptions({ gfm: true, breaks: false });

/** Render Markdown (incl. GFM tables) to sanitized HTML. */
export function renderMarkdown(src: string): string {
  const raw = marked.parse(src ?? "", { async: false }) as string;
  return DOMPurify.sanitize(raw);
}

/** Build a same-origin proxied download URL for a Dify output file. */
export function fileDownloadUrl(file: DifyOutputFile): string | null {
  const url = file.url;
  if (!url) return null;
  return `/api/_file?url=${encodeURIComponent(url)}`;
}

export function fileDisplayName(file: DifyOutputFile, fallback = "report"): string {
  return file.filename || file.name || `${fallback}.${file.extension || "docx"}`;
}
