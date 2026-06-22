import { STATUS_LABEL, type WorkflowStatus } from "../lib/types";

const STYLES: Record<WorkflowStatus, string> = {
  IDLE: "bg-slate-200 text-slate-600",
  CONTRACT_READY: "bg-slate-200 text-slate-600",
  RUNNING: "bg-blue-100 text-blue-700",
  AWAITING_HUMAN: "bg-amber-100 text-amber-800",
  COMPLETED: "bg-emerald-100 text-emerald-700",
  ENDED_REJECTED: "bg-rose-100 text-rose-700",
  FAILED: "bg-rose-100 text-rose-700",
};

export function StatusBadge({ status }: { status: WorkflowStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${STYLES[status]}`}
    >
      {status === "RUNNING" && (
        <span className="mr-1.5 h-2 w-2 animate-pulse rounded-full bg-blue-500" />
      )}
      {STATUS_LABEL[status]}
    </span>
  );
}
