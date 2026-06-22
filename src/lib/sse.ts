// Fetch-based SSE reader (CONTEXT §7 "SSE parsing note").
//
// EventSource can't set headers and can't POST, so we stream text/event-stream
// over fetch(): read the ReadableStream, split on the blank-line record separator,
// strip the `data: ` prefix from each line, and JSON.parse the payload.

import type { SseEvent } from "./types";

export interface SseHandlers {
  onEvent: (evt: SseEvent) => void;
  onError?: (err: Error) => void;
  onDone?: () => void;
}

/** Parse one SSE record (which may contain multiple `data:` lines) into JSON. */
function parseRecord(record: string): SseEvent | null {
  const dataLines: string[] = [];
  for (const rawLine of record.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (line.startsWith(":")) continue; // comment / keep-alive
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /, ""));
    }
  }
  if (dataLines.length === 0) return null;
  const payload = dataLines.join("\n").trim();
  if (!payload || payload === "[DONE]") return null;
  try {
    return JSON.parse(payload) as SseEvent;
  } catch {
    return null;
  }
}

/**
 * Consume an SSE response body, dispatching each parsed event. Resolves when the
 * stream closes. Pass an AbortSignal to stop early.
 */
export async function consumeSse(
  response: Response,
  handlers: SseHandlers,
  signal?: AbortSignal,
): Promise<void> {
  if (!response.body) {
    handlers.onDone?.();
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const abortListener = () => reader.cancel().catch(() => {});
  signal?.addEventListener("abort", abortListener);

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Records are separated by a blank line.
      let sepIndex: number;
      while ((sepIndex = indexOfSeparator(buffer)) !== -1) {
        const record = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex).replace(/^(\r?\n){2}/, "");
        const evt = parseRecord(record);
        if (evt) handlers.onEvent(evt);
      }
    }
    // Flush any trailing record without a terminating blank line.
    const tail = parseRecord(buffer);
    if (tail) handlers.onEvent(tail);
    handlers.onDone?.();
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      handlers.onDone?.();
    } else {
      handlers.onError?.(err as Error);
    }
  } finally {
    signal?.removeEventListener("abort", abortListener);
  }
}

function indexOfSeparator(buf: string): number {
  const lf = buf.indexOf("\n\n");
  const crlf = buf.indexOf("\r\n\r\n");
  if (lf === -1) return crlf;
  if (crlf === -1) return lf;
  return Math.min(lf, crlf);
}
