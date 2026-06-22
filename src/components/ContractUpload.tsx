import { useRef, useState } from "react";
import { Card } from "./Card";
import { uploadFile } from "../lib/dify";
import { getUserId } from "../lib/settings";
import type { ContractItem } from "../lib/types";

const ACCEPT = ".pdf,.doc,.docx,.txt";

export function ContractUpload({
  disabled,
  onUploaded,
}: {
  disabled: boolean;
  onUploaded: (item: ContractItem) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      const uploaded = await uploadFile(file, getUserId());
      onUploaded({
        id: uploaded.id,
        fileName: file.name,
        uploadFileId: uploaded.id,
        file,
        status: "Pending Review",
        uploadedAt: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Contract Upload">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (disabled) return;
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
        onClick={() => !disabled && inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
          dragging ? "border-brand-500 bg-brand-50" : "border-slate-300 bg-slate-50"
        } ${disabled ? "cursor-not-allowed opacity-60" : "hover:border-brand-400"}`}
      >
        <div className="text-3xl">📄</div>
        <p className="text-sm text-slate-600">
          {busy ? "Uploading…" : "Drag a PDF/DOCX file here, or click to select"}
        </p>
        <button
          type="button"
          disabled={disabled || busy}
          className="rounded-lg bg-brand-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          Select File
        </button>
        <p className="text-xs text-slate-400">Accepted: {ACCEPT}</p>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
      </div>
      {disabled && (
        <p className="mt-2 text-xs text-amber-600">Configure the API key (top right) to upload.</p>
      )}
      {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
    </Card>
  );
}
