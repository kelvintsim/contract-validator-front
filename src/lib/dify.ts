// Dify Service API client (CONTEXT §4). Every request goes to the same-origin
// /api/* proxy; the client attaches the configured base + key as headers, which
// the proxy turns into the upstream URL + Authorization.

import { consumeSse, type SseHandlers } from "./sse";
import type {
  DifyFileInput,
  DifyUploadedFile,
  HumanInputForm,
} from "./types";
import { loadSettings, type Settings } from "./settings";

const PROXY_PREFIX = "/api";

export class DifyApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "DifyApiError";
    this.status = status;
    this.code = code;
  }
}

function authHeaders(s: Settings = loadSettings()): Record<string, string> {
  return {
    "x-dify-base": s.apiBase,
    "x-dify-key": s.appKey,
  };
}

async function toApiError(res: Response): Promise<DifyApiError> {
  let code: string | undefined;
  let message = `${res.status} ${res.statusText}`;
  try {
    const body = await res.json();
    code = body.code ?? body.error;
    message = body.message ?? body.error ?? message;
  } catch {
    /* non-JSON error body */
  }
  return new DifyApiError(message, res.status, code);
}

/** §4.1 Upload a file. */
export async function uploadFile(file: File, user: string): Promise<DifyUploadedFile> {
  const form = new FormData();
  form.append("file", file);
  form.append("user", user);

  const res = await fetch(`${PROXY_PREFIX}/files/upload`, {
    method: "POST",
    headers: authHeaders(),
    body: form,
  });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as DifyUploadedFile;
}

export interface RunInputs {
  contract_file: DifyFileInput;
  review_module: string;
  review_perspective: string;
  reviewer_role: string;
  reference_materials?: DifyFileInput[];
}

/** §4.2 Start the workflow run (streaming). Returns the live SSE Response. */
export async function runWorkflow(
  inputs: RunInputs,
  user: string,
  signal?: AbortSignal,
): Promise<Response> {
  const res = await fetch(`${PROXY_PREFIX}/workflows/run`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ inputs, response_mode: "streaming", user }),
    signal,
  });
  if (!res.ok) throw await toApiError(res);
  return res;
}

/**
 * §4.6 Resume / follow workflow events across HITL pauses. Returns the SSE Response.
 *
 * NB: despite the docs naming the path param `:task_id`, the endpoint actually
 * resolves by **workflow_run_id** (verified: task_id → 404, run_id → 200).
 */
export async function streamEvents(
  workflowRunId: string,
  user: string,
  signal?: AbortSignal,
): Promise<Response> {
  const params = new URLSearchParams({
    user,
    include_state_snapshot: "true",
    continue_on_pause: "true",
  });
  const res = await fetch(
    `${PROXY_PREFIX}/workflow/${encodeURIComponent(workflowRunId)}/events?${params}`,
    {
      method: "GET",
      headers: authHeaders(),
      signal,
    },
  );
  if (!res.ok) throw await toApiError(res);
  return res;
}

/** §4.4 Fetch the Human Input form. */
export async function getHumanInputForm(formToken: string): Promise<HumanInputForm> {
  const res = await fetch(`${PROXY_PREFIX}/form/human_input/${encodeURIComponent(formToken)}`, {
    method: "GET",
    headers: authHeaders(),
  });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as HumanInputForm;
}

/** §4.5 Submit the Human Input form. */
export async function submitHumanInputForm(
  formToken: string,
  inputs: Record<string, string>,
  action: string,
  user: string,
): Promise<void> {
  const res = await fetch(`${PROXY_PREFIX}/form/human_input/${encodeURIComponent(formToken)}`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ inputs, action, user }),
  });
  if (!res.ok) throw await toApiError(res);
}

/** §4.3 Poll run status (fallback when SSE is blocked). */
export async function getRunStatus(workflowRunId: string): Promise<{
  status: string;
  outputs?: Record<string, unknown>;
}> {
  const res = await fetch(`${PROXY_PREFIX}/workflows/run/${encodeURIComponent(workflowRunId)}`, {
    method: "GET",
    headers: authHeaders(),
  });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as { status: string; outputs?: Record<string, unknown> };
}

/** §4.7 Stop a running task. */
export async function stopRun(taskId: string, user: string): Promise<void> {
  await fetch(`${PROXY_PREFIX}/workflows/tasks/${encodeURIComponent(taskId)}/stop`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ user }),
  });
}

// Re-export the SSE consumer so callers import everything Dify-related from here.
export { consumeSse };
export type { SseHandlers };
