import { Card } from "./Card";
import type { ContractItem } from "../lib/types";

const BADGE: Record<ContractItem["status"], string> = {
  "Pending Review": "bg-slate-200 text-slate-600",
  "Under Review": "bg-blue-100 text-blue-700",
  Completed: "bg-emerald-100 text-emerald-700",
};

export function ContractList({
  contracts,
  selectedId,
  onSelect,
}: {
  contracts: ContractItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Card title="Contract List">
      {contracts.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">No contracts uploaded yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {contracts.map((c) => (
            <li key={c.id}>
              <button
                onClick={() => onSelect(c.id)}
                className={`flex w-full items-center justify-between gap-2 px-1 py-3 text-left hover:bg-slate-50 ${
                  selectedId === c.id ? "bg-brand-50" : ""
                }`}
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-700">📄 {c.fileName}</div>
                  <div className="text-xs text-slate-400">
                    {new Date(c.uploadedAt).toLocaleString("en-GB")}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${BADGE[c.status]}`}
                >
                  {c.status}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
