import { useState } from "react";
import { Card } from "./Card";
import { StatusBadge } from "./StatusBadge";
import { REVIEW_MODULE, REVIEW_PERSPECTIVE, REVIEWER_ROLE } from "../lib/mappings";
import { uploadFile } from "../lib/dify";
import { getUserId } from "../lib/settings";
import type { ContractItem, DifyFileInput, WorkflowStatus } from "../lib/types";
import type { RunInputs } from "../lib/dify";

interface Props {
  contract: ContractItem | null;
  status: WorkflowStatus;
  canRun: boolean;
  onRun: (inputs: RunInputs) => void;
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { label: string; value: string }[];
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ContractInfo({ contract, status, canRun, onRun }: Props) {
  const [reviewModule, setReviewModule] = useState(REVIEW_MODULE[0].value);
  const [perspective, setPerspective] = useState(REVIEW_PERSPECTIVE[0].value);
  const [role, setRole] = useState(REVIEWER_ROLE[0].value);
  const [refFiles, setRefFiles] = useState<DifyFileInput[]>([]);
  const [refNames, setRefNames] = useState<string[]>([]);
  const [uploadingRef, setUploadingRef] = useState(false);

  const running = status === "RUNNING" || status === "AWAITING_HUMAN";

  const addReference = async (files: FileList) => {
    setUploadingRef(true);
    try {
      const user = getUserId();
      for (const file of Array.from(files)) {
        const uploaded = await uploadFile(file, user);
        setRefFiles((prev) => [
          ...prev,
          { type: "document", transfer_method: "local_file", upload_file_id: uploaded.id },
        ]);
        setRefNames((prev) => [...prev, file.name]);
      }
    } finally {
      setUploadingRef(false);
    }
  };

  const run = () => {
    if (!contract) return;
    onRun({
      contract_file: {
        type: "document",
        transfer_method: "local_file",
        upload_file_id: contract.uploadFileId,
      },
      review_module: reviewModule,
      review_perspective: perspective,
      reviewer_role: role,
      ...(refFiles.length ? { reference_materials: refFiles } : {}),
    });
  };

  return (
    <Card
      title="Contract Information Preview"
      right={
        <button
          onClick={run}
          disabled={!contract || !canRun || running}
          className="rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          🤖 AI Pre-Review
        </button>
      }
    >
      {!contract ? (
        <p className="py-4 text-center text-sm text-slate-400">
          Upload or select a contract to begin.
        </p>
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            <Field label="Contract Name" value={contract.fileName} />
            <Field label="Approval Status" value={<StatusBadge status={status} />} />
            <Field label="Submitter" value="Current User" />
            <Field
              label="Submit Time"
              value={new Date(contract.uploadedAt).toLocaleString("en-GB")}
            />
          </dl>

          <div className="flex items-center gap-2 text-xs text-emerald-600">
            ✅ Synced
            <button className="text-slate-400 underline hover:text-slate-600">Re-sync</button>
          </div>

          <div className="rounded-lg bg-slate-50 p-3">
            <p className="mb-2 text-xs font-semibold text-slate-500">Review Parameters</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                label="Review Module"
                value={reviewModule}
                onChange={setReviewModule}
                options={REVIEW_MODULE}
              />
              <Select
                label="Review Perspective"
                value={perspective}
                onChange={setPerspective}
                options={REVIEW_PERSPECTIVE}
              />
              <Select label="Reviewer Role" value={role} onChange={setRole} options={REVIEWER_ROLE} />
            </div>

            <div className="mt-3">
              <label className="text-xs font-medium text-slate-600">
                Reference Materials (optional)
              </label>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.txt"
                disabled={running}
                onChange={(e) => {
                  if (e.target.files?.length) void addReference(e.target.files);
                  e.target.value = "";
                }}
                className="mt-1 block w-full text-xs text-slate-500 file:mr-2 file:rounded file:border-0 file:bg-slate-200 file:px-2 file:py-1 file:text-xs"
              />
              {uploadingRef && <p className="mt-1 text-xs text-slate-400">Uploading…</p>}
              {refNames.length > 0 && (
                <ul className="mt-1 text-xs text-slate-500">
                  {refNames.map((n, i) => (
                    <li key={i}>• {n}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd className="font-medium text-slate-700">{value}</dd>
    </div>
  );
}
