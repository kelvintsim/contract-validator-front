import { useMemo, useState } from "react";
import { Markdown } from "./Markdown";
import { ACTION_LABELS, isRejectAction } from "../lib/mappings";
import type { HumanInputForm } from "../lib/types";

export function HitlForm({
  form,
  stage,
  submitting,
  error,
  onSubmit,
}: {
  form: HumanInputForm;
  stage: string;
  submitting: boolean;
  error: string | null;
  onSubmit: (inputs: Record<string, string>, action: string) => void;
}) {
  const initial = useMemo(() => {
    const vals: Record<string, string> = {};
    for (const field of form.inputs) {
      vals[field.output_variable_name] =
        form.resolved_default_values?.[field.output_variable_name] ??
        field.default?.value ??
        "";
    }
    return vals;
  }, [form]);

  const [values, setValues] = useState<Record<string, string>>(initial);

  const expired =
    form.expiration_time != null && form.expiration_time * 1000 < Date.now();

  return (
    <div className="mt-4 rounded-xl border-2 border-amber-200 bg-amber-50/60 p-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-lg">⏸</span>
        <h3 className="text-sm font-semibold text-amber-800">{stage || "Human Approval"}</h3>
      </div>

      <div className="max-h-80 overflow-y-auto rounded-lg border border-amber-100 bg-white p-3">
        <Markdown source={form.form_content} />
      </div>

      <div className="mt-3 space-y-3">
        {form.inputs.map((field) => (
          <label key={field.output_variable_name} className="block">
            <span className="text-xs font-medium text-slate-600">
              {field.label || field.output_variable_name}
            </span>
            <textarea
              value={values[field.output_variable_name] ?? ""}
              onChange={(e) =>
                setValues((v) => ({ ...v, [field.output_variable_name]: e.target.value }))
              }
              rows={field.type === "paragraph" ? 3 : 1}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        ))}
      </div>

      {expired && (
        <p className="mt-2 text-xs text-rose-600">This form has expired and may be rejected.</p>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        {form.user_actions.map((action) => {
          const reject = isRejectAction(action.id);
          const label = ACTION_LABELS[action.id] ?? action.title ?? action.id;
          return (
            <button
              key={action.id}
              disabled={submitting}
              onClick={() => onSubmit(values, action.id)}
              className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
                reject ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              {submitting ? "Submitting…" : label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
