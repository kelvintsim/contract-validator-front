import { useState } from "react";
import { hasCredentials, loadSettings, saveSettings, type Settings } from "../lib/settings";

export function TopBar({ onSettingsChange }: { onSettingsChange: (s: Settings) => void }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [open, setOpen] = useState(() => !hasCredentials(loadSettings()));
  const [saved, setSaved] = useState(false);

  const save = () => {
    saveSettings(settings);
    onSettingsChange(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    if (hasCredentials(settings)) setOpen(false);
  };

  const configured = hasCredentials(settings);

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white font-bold">
            CM
          </div>
          <div>
            <div className="text-base font-semibold text-slate-800">
              Contract Management Platform
            </div>
            <div className="text-xs text-slate-500">
              AI Contract Review – Human-Machine Collaboration
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setOpen((o) => !o)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            {configured ? "⚙ Settings" : "⚠ Configure API"}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-slate-100 bg-slate-50">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-xs font-medium text-slate-600">Dify API Base URL</span>
              <input
                value={settings.apiBase}
                onChange={(e) => setSettings((s) => ({ ...s, apiBase: e.target.value }))}
                placeholder="https://api.dify.ai/v1"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-xs font-medium text-slate-600">Dify App API Key</span>
              <input
                type="password"
                value={settings.appKey}
                onChange={(e) => setSettings((s) => ({ ...s, appKey: e.target.value }))}
                placeholder="app-xxxxxxxxxxxxxxxx"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <button
              onClick={save}
              className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              {saved ? "Saved ✓" : "Save"}
            </button>
          </div>
          <p className="mx-auto max-w-7xl px-4 pb-3 text-xs text-slate-500">
            Stored in your browser and sent only to this site's proxy, which forwards calls to
            Dify. The key is not exposed cross-origin.
          </p>
        </div>
      )}
    </header>
  );
}
