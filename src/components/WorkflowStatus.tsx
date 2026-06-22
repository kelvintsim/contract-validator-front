import { useEffect, useRef } from "react";
import { Card } from "./Card";
import { StatusBadge } from "./StatusBadge";
import { HitlForm } from "./HitlForm";
import type { WorkflowState } from "../state/useWorkflow";

export function WorkflowStatus({
  state,
  onSubmit,
  onStop,
}: {
  state: WorkflowState;
  onSubmit: (inputs: Record<string, string>, action: string) => void;
  onStop: () => void;
}) {
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [state.log]);

  const total = Math.max(state.totalStages, state.completedStages);
  const pct = total > 0 ? Math.round((state.completedStages / total) * 100) : 0;
  const running = state.status === "RUNNING" || state.status === "AWAITING_HUMAN";

  return (
    <Card
      title="AI Contract Review Workflow"
      right={
        <div className="flex items-center gap-2">
          {running && (
            <button
              onClick={onStop}
              className="rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-500 hover:bg-slate-50"
            >
              Stop
            </button>
          )}
          <StatusBadge status={state.status} />
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <div className="mb-1 flex justify-between text-xs text-slate-500">
            <span>
              Review Progress {state.completedStages} / {total || "?"} stages
            </span>
            <span>{pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-brand-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        <div ref={logRef} className="log-console h-44">
          {state.log.length === 0 ? (
            <span className="text-slate-500">Waiting to start…</span>
          ) : (
            state.log.map((l, i) => (
              <div key={i}>
                <span className="text-slate-500">[{l.time}]</span> {l.message}
              </div>
            ))
          )}
        </div>

        {state.errorMessage && state.status === "FAILED" && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {state.errorMessage}
          </p>
        )}

        {state.status === "AWAITING_HUMAN" && state.form && (
          <HitlForm
            form={state.form}
            stage={state.formStage}
            submitting={state.submitting}
            error={state.errorMessage}
            onSubmit={onSubmit}
          />
        )}
      </div>
    </Card>
  );
}
