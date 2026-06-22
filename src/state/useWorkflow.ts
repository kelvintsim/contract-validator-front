import { useCallback, useRef, useState } from "react";
import {
  consumeSse,
  getHumanInputForm,
  runWorkflow,
  streamEvents,
  submitHumanInputForm,
  stopRun,
  DifyApiError,
  type RunInputs,
} from "../lib/dify";
import { getUserId } from "../lib/settings";
import { isRejectAction } from "../lib/mappings";
import type {
  HumanInputForm,
  LogEntry,
  NodeOutput,
  SseEvent,
  WorkflowStatus,
} from "../lib/types";

function now(): string {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

// Tolerate both `{ event, data: {...} }` and flattened payloads.
function field<T = unknown>(evt: SseEvent, key: string): T | undefined {
  const data = evt.data as Record<string, unknown> | undefined;
  return (data?.[key] ?? (evt as Record<string, unknown>)[key]) as T | undefined;
}

// Extract the pause "reason" (the form descriptor) from either a
// `human_input_required` event (fields on `data`) or a `workflow_paused` event
// (fields nested in `data.reasons[0]`).
function pauseReason(evt: SseEvent): Record<string, unknown> | null {
  const data = (evt.data ?? evt) as Record<string, unknown>;
  const reasons = data.reasons as Record<string, unknown>[] | undefined;
  if (Array.isArray(reasons) && reasons.length > 0) return reasons[0];
  if (data.form_token) return data; // human_input_required shape
  return null;
}

// Build a HumanInputForm from the inline pause payload, if complete. The inline
// shape uses `actions`; the GET endpoint uses `user_actions` — normalize here.
function inlineForm(reason: Record<string, unknown>): HumanInputForm | null {
  const actions = (reason.user_actions ?? reason.actions) as
    | HumanInputForm["user_actions"]
    | undefined;
  if (typeof reason.form_content !== "string" || !Array.isArray(actions)) return null;
  return {
    form_content: reason.form_content,
    inputs: (reason.inputs as HumanInputForm["inputs"]) ?? [],
    user_actions: actions,
    resolved_default_values:
      (reason.resolved_default_values as Record<string, string>) ?? {},
    expiration_time: reason.expiration_time as number | undefined,
  };
}

export interface WorkflowState {
  status: WorkflowStatus;
  log: LogEntry[];
  nodeOutputs: NodeOutput[];
  completedStages: number;
  totalStages: number;
  form: HumanInputForm | null;
  formToken: string | null;
  formStage: string;
  finalOutputs: Record<string, unknown> | null;
  errorMessage: string | null;
  submitting: boolean;
}

const INITIAL: WorkflowState = {
  status: "IDLE",
  log: [],
  nodeOutputs: [],
  completedStages: 0,
  totalStages: 0,
  form: null,
  formToken: null,
  formStage: "",
  finalOutputs: null,
  errorMessage: null,
  submitting: false,
};

export function useWorkflow() {
  const [state, setState] = useState<WorkflowState>(INITIAL);

  const taskIdRef = useRef<string | null>(null);
  const runIdRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const eventsStartedRef = useRef(false);
  const lastActionRejectRef = useRef(false);
  const seenNodesRef = useRef<Set<string>>(new Set());

  const patch = useCallback((p: Partial<WorkflowState>) => {
    setState((s) => ({ ...s, ...p }));
  }, []);

  const addLog = useCallback((message: string) => {
    setState((s) => ({ ...s, log: [...s.log, { time: now(), message }] }));
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    taskIdRef.current = null;
    runIdRef.current = null;
    eventsStartedRef.current = false;
    lastActionRejectRef.current = false;
    seenNodesRef.current = new Set();
    setState(INITIAL);
  }, []);

  // Mark the workflow ready once a contract is uploaded (no run yet).
  const markReady = useCallback(() => {
    setState((s) => (s.status === "IDLE" ? { ...s, status: "CONTRACT_READY" } : s));
  }, []);

  const handleEvent = useCallback(
    async (evt: SseEvent) => {
      const taskId = field<string>(evt, "task_id") ?? evt.task_id;
      if (taskId && !taskIdRef.current) taskIdRef.current = taskId;
      const runId = field<string>(evt, "workflow_run_id") ?? evt.workflow_run_id;
      if (runId && !runIdRef.current) runIdRef.current = runId;

      switch (evt.event) {
        case "workflow_started":
          addLog("▶ Workflow started");
          break;

        case "node_started": {
          const title = field<string>(evt, "title") ?? "node";
          addLog(`▶ Started: ${title}`);
          setState((s) => ({ ...s, totalStages: Math.max(s.totalStages, s.completedStages + 1) }));
          break;
        }

        case "node_finished": {
          const nodeId =
            field<string>(evt, "node_id") ?? field<string>(evt, "id") ?? crypto.randomUUID();
          if (seenNodesRef.current.has(nodeId)) break; // dedupe snapshot replays
          seenNodesRef.current.add(nodeId);

          const title = field<string>(evt, "title") ?? "node";
          const nodeType = field<string>(evt, "node_type") ?? "";
          const outputs = field<Record<string, unknown>>(evt, "outputs") ?? {};
          const text = typeof outputs.text === "string" ? outputs.text : "";

          addLog(`✅ Completed: ${title}`);
          setState((s) => {
            const next: Partial<WorkflowState> = {
              completedStages: s.completedStages + 1,
              totalStages: Math.max(s.totalStages, s.completedStages + 1),
            };
            if (nodeType === "llm" && text) {
              next.nodeOutputs = [
                ...s.nodeOutputs,
                { nodeId, title, nodeType, text },
              ];
            }
            return { ...s, ...next };
          });
          break;
        }

        // Initial run stream pauses as `human_input_required`; the resume events
        // stream pauses as `workflow_paused` (with the same form payload nested
        // under data.reasons[]). Both carry the full form inline.
        case "human_input_required":
        case "workflow_paused": {
          const reason = pauseReason(evt);
          const token = reason?.form_token as string | undefined;
          const title = (reason?.node_title as string) ?? "Human Approval";
          if (!reason || !token) {
            addLog("⚠ Human input required but no form token received");
            break;
          }
          addLog(`⏸ Waiting for human approval: ${title}`);
          // Prefer the inline form (no extra call, no 412 race); fall back to GET.
          const inline = inlineForm(reason);
          patch({ status: "AWAITING_HUMAN", formStage: title, formToken: token });
          if (inline) {
            patch({ form: inline });
          } else {
            try {
              const form = await getHumanInputForm(token);
              patch({ form });
            } catch (err) {
              patch({ errorMessage: describeError(err) });
            }
          }
          break;
        }

        case "human_input_form_timeout": {
          addLog("⌛ Human input form timed out.");
          patch({ status: "FAILED", errorMessage: "The approval form timed out." });
          break;
        }

        case "human_input_form_filled":
          addLog("✓ Form submitted, resuming…");
          break;

        case "workflow_finished": {
          const outputs = field<Record<string, unknown>>(evt, "outputs") ?? {};
          if (lastActionRejectRef.current) {
            addLog("⛔ Review ended (rejected).");
            patch({ status: "ENDED_REJECTED", finalOutputs: outputs });
          } else {
            addLog("🏁 Review complete.");
            patch({ status: "COMPLETED", finalOutputs: outputs });
          }
          abortRef.current?.abort();
          break;
        }

        case "error": {
          const msg = field<string>(evt, "message") ?? "Workflow error";
          addLog(`❌ Error: ${msg}`);
          patch({ status: "FAILED", errorMessage: msg });
          break;
        }

        case "ping":
        default:
          break;
      }
    },
    [addLog, patch],
  );

  const consume = useCallback(
    async (response: Response) => {
      const ctrl = abortRef.current ?? new AbortController();
      abortRef.current = ctrl;
      await consumeSse(
        response,
        {
          onEvent: (evt) => {
            void handleEvent(evt);
          },
          onError: (err) => {
            // A pause naturally closes the run stream; only surface real failures.
            if (!isTerminal(stateRef.current.status)) {
              addLog(`⚠ Stream interrupted: ${err.message}`);
            }
          },
        },
        ctrl.signal,
      );
    },
    [addLog, handleEvent],
  );

  // Keep a ref of the latest status for use inside stream callbacks.
  const stateRef = useRef(state);
  stateRef.current = state;

  const start = useCallback(
    async (inputs: RunInputs) => {
      reset();
      patch({ status: "RUNNING" });
      addLog("Submitting contract for AI pre-review…");
      const user = getUserId();
      try {
        const res = await runWorkflow(inputs, user, abortRef.current?.signal);
        await consume(res);
      } catch (err) {
        patch({ status: "FAILED", errorMessage: describeError(err) });
        addLog(`❌ ${describeError(err)}`);
      }
    },
    [reset, patch, addLog, consume],
  );

  const submit = useCallback(
    async (inputs: Record<string, string>, action: string) => {
      const token = stateRef.current.formToken;
      if (!token) return;
      patch({ submitting: true, errorMessage: null });
      const user = getUserId();
      lastActionRejectRef.current = isRejectAction(action);
      try {
        await submitHumanInputForm(token, inputs, action, user);
        addLog(`Submitted: ${action}`);
        patch({ status: "RUNNING", form: null, formToken: null, submitting: false });

        // Open the resumable events stream once; continue_on_pause keeps it alive
        // across the remaining HITL pauses. The events endpoint resolves by
        // workflow_run_id (not task_id, despite the docs' path-param name).
        if (!eventsStartedRef.current && runIdRef.current) {
          eventsStartedRef.current = true;
          const res = await streamEvents(runIdRef.current, user, abortRef.current?.signal);
          await consume(res);
        }
      } catch (err) {
        patch({ submitting: false, errorMessage: describeError(err) });
        addLog(`❌ ${describeError(err)}`);
      }
    },
    [patch, addLog, consume],
  );

  const stop = useCallback(async () => {
    const user = getUserId();
    if (taskIdRef.current) await stopRun(taskIdRef.current, user).catch(() => {});
    abortRef.current?.abort();
    addLog("Run stopped.");
    patch({ status: "FAILED", form: null, formToken: null });
  }, [addLog, patch]);

  return { state, start, submit, stop, reset, markReady };
}

function isTerminal(status: WorkflowStatus): boolean {
  return status === "COMPLETED" || status === "ENDED_REJECTED" || status === "FAILED";
}

function describeError(err: unknown): string {
  if (err instanceof DifyApiError) {
    if (err.status === 412 && /submitted/i.test(err.message + (err.code ?? ""))) {
      return "This form was already answered (forms are one-time use).";
    }
    if (err.status === 412 && /expired/i.test(err.message + (err.code ?? ""))) {
      return "This form has expired and can no longer be submitted.";
    }
    if (err.status === 404) return `Not found: ${err.message}`;
    if (err.status === 503) return `${err.message}`;
    return `${err.message} (HTTP ${err.status})`;
  }
  return err instanceof Error ? err.message : String(err);
}
