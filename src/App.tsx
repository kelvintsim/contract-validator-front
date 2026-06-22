import { useEffect, useMemo, useState } from "react";
import { TopBar } from "./components/TopBar";
import { ContractUpload } from "./components/ContractUpload";
import { ContractList } from "./components/ContractList";
import { ContractInfo } from "./components/ContractInfo";
import { WorkflowStatus } from "./components/WorkflowStatus";
import { ContentViewer } from "./components/ContentViewer";
import { useWorkflow } from "./state/useWorkflow";
import { hasCredentials, loadSettings, type Settings } from "./lib/settings";
import type { ContractItem } from "./lib/types";
import type { RunInputs } from "./lib/dify";

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const wf = useWorkflow();

  const configured = hasCredentials(settings);
  const selected = useMemo(
    () => contracts.find((c) => c.id === selectedId) ?? null,
    [contracts, selectedId],
  );

  const onUploaded = (item: ContractItem) => {
    setContracts((prev) => [item, ...prev]);
    setSelectedId(item.id);
    wf.reset();
    wf.markReady();
  };

  const onSelect = (id: string) => {
    setSelectedId(id);
    wf.reset();
    wf.markReady();
  };

  const onRun = (inputs: RunInputs) => {
    // Reflect "Under Review" on the selected contract.
    setContracts((prev) =>
      prev.map((c) => (c.id === selectedId ? { ...c, status: "Under Review" } : c)),
    );
    void wf.start(inputs);
  };

  // Reflect completion on the contract list.
  const status = wf.state.status;
  useEffect(() => {
    if (status === "COMPLETED" && selectedId) {
      setContracts((prev) =>
        prev.map((c) => (c.id === selectedId ? { ...c, status: "Completed" } : c)),
      );
    }
  }, [status, selectedId]);

  return (
    <div className="min-h-screen">
      <TopBar onSettingsChange={setSettings} />

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
        {/* Left column */}
        <div className="space-y-4">
          <ContractUpload disabled={!configured} onUploaded={onUploaded} />
          <ContractList contracts={contracts} selectedId={selectedId} onSelect={onSelect} />
        </div>

        {/* Right column */}
        <div className="space-y-4">
          <ContractInfo
            contract={selected}
            status={wf.state.status}
            canRun={configured}
            onRun={onRun}
          />
          <WorkflowStatus state={wf.state} onSubmit={wf.submit} onStop={wf.stop} />
          <ContentViewer
            contract={selected}
            nodeOutputs={wf.state.nodeOutputs}
            finalOutputs={wf.state.finalOutputs}
            status={wf.state.status}
          />
        </div>
      </main>

      <footer className="py-6 text-center text-xs text-slate-400">
        Contract Management Platform · AI Contract Review (Human-in-the-Loop) · Dify Workflow
      </footer>
    </div>
  );
}
