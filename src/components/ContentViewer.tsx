import { useEffect, useMemo, useState } from "react";
import { Card } from "./Card";
import { Markdown } from "./Markdown";
import { PdfViewer } from "./PdfViewer";
import { fileDisplayName, fileDownloadUrl } from "../lib/markdown";
import type {
  ContractItem,
  DifyOutputFile,
  NodeOutput,
  WorkflowStatus,
} from "../lib/types";

type Source =
  | { kind: "pdf" }
  | { kind: "node"; index: number }
  | { kind: "report" };

function reportMarkdown(
  finalOutputs: Record<string, unknown> | null,
  nodeOutputs: NodeOutput[],
): string {
  // The final report body is the text of the "Execute Contract Review" LLM node,
  // which is the last LLM output we captured. Fall back to any string output.
  const last = nodeOutputs[nodeOutputs.length - 1];
  if (last?.text) return last.text;
  for (const v of Object.values(finalOutputs ?? {})) {
    if (typeof v === "string" && v.trim()) return v;
  }
  return "_No report text captured._";
}

function outputFiles(finalOutputs: Record<string, unknown> | null): DifyOutputFile[] {
  if (!finalOutputs) return [];
  const files: DifyOutputFile[] = [];
  const f = finalOutputs.files;
  if (Array.isArray(f)) files.push(...(f as DifyOutputFile[]));
  const annotated = finalOutputs.annotated_contract as DifyOutputFile | undefined;
  if (annotated && typeof annotated === "object") files.push(annotated);
  return files.filter((x) => x && (x.url || x.filename || x.name));
}

export function ContentViewer({
  contract,
  nodeOutputs,
  finalOutputs,
  status,
}: {
  contract: ContractItem | null;
  nodeOutputs: NodeOutput[];
  finalOutputs: Record<string, unknown> | null;
  status: WorkflowStatus;
}) {
  const hasReport = status === "COMPLETED" && finalOutputs != null;
  const [source, setSource] = useState<Source>({ kind: "pdf" });

  // Auto-jump to the report once the run finishes.
  useEffect(() => {
    if (hasReport) setSource({ kind: "report" });
  }, [hasReport]);

  const reportMd = useMemo(
    () => reportMarkdown(finalOutputs, nodeOutputs),
    [finalOutputs, nodeOutputs],
  );
  const files = useMemo(() => outputFiles(finalOutputs), [finalOutputs]);

  const value = serialize(source);

  return (
    <Card
      title="Content Viewer"
      right={
        <select
          value={value}
          onChange={(e) => setSource(deserialize(e.target.value))}
          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
        >
          <option value="pdf">Original Contract Preview</option>
          {nodeOutputs.map((n, i) => (
            <option key={n.nodeId} value={`node:${i}`}>
              {n.title} – Output
            </option>
          ))}
          {hasReport && <option value="report">Final Review Report (Markdown)</option>}
        </select>
      }
    >
      {source.kind === "pdf" &&
        (contract ? (
          <PdfViewer file={contract.file} />
        ) : (
          <p className="py-8 text-center text-sm text-slate-400">No contract selected.</p>
        ))}

      {source.kind === "node" && nodeOutputs[source.index] && (
        <div className="max-h-[70vh] overflow-y-auto">
          <Markdown source={nodeOutputs[source.index].text} />
        </div>
      )}

      {source.kind === "report" && (
        <div>
          {files.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {files.map((f, i) => (
                <a
                  key={i}
                  href={fileDownloadUrl(f) ?? "#"}
                  download={fileDisplayName(f)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
                >
                  ⬇ {fileDisplayName(f)}
                </a>
              ))}
              <button
                onClick={() => downloadMarkdown(reportMd)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                ⬇ report.md
              </button>
            </div>
          )}
          <div className="max-h-[70vh] overflow-y-auto">
            <Markdown source={reportMd} />
          </div>
        </div>
      )}
    </Card>
  );
}

function serialize(s: Source): string {
  if (s.kind === "node") return `node:${s.index}`;
  return s.kind;
}

function deserialize(v: string): Source {
  if (v === "pdf") return { kind: "pdf" };
  if (v === "report") return { kind: "report" };
  if (v.startsWith("node:")) return { kind: "node", index: Number(v.slice(5)) };
  return { kind: "pdf" };
}

function downloadMarkdown(md: string) {
  const blob = new Blob([md], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "review-report.md";
  a.click();
  URL.revokeObjectURL(url);
}
