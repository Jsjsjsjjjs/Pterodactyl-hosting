import React, { useState } from "react";
import { PanelConfig } from "../types";
import { Key, Globe, ShieldCheck, HelpCircle, HardDrive, Info } from "lucide-react";

interface ConfigPanelProps {
  config: PanelConfig;
  onSave: (newConfig: PanelConfig) => void;
}

export default function ConfigPanel({ config, onSave }: ConfigPanelProps) {
  const [url, setUrl] = useState(config.url);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [showHelp, setShowHelp] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      url: url.trim(),
      apiKey: apiKey.trim()
    });
  };

  const isConnected = config.url !== "" && config.apiKey !== "";

  return (
    <div id="credentials-panel" className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow-2xl animate-fade-in">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
        <h2 className="font-display font-semibold text-lg text-slate-100 flex items-center gap-2">
          <HardDrive className="h-5 w-5 text-indigo-400" />
          Pterodactyl Node Configuration
        </h2>
        <span className={`px-2.5 py-1 text-xs rounded-full font-mono font-medium border ${
          isConnected 
            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
            : "bg-amber-500/10 text-amber-400 border-amber-500/20"
        }`}>
          {isConnected ? "● Credentials Loaded" : "● Setup Required"}
        </span>
      </div>

      <div className="mb-4 text-xs text-slate-400 leading-relaxed flex items-start gap-2 bg-slate-950/40 p-3 rounded-lg border border-slate-800/60">
        <Info className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
        <div>
          This dashboard connects directly with your Pterodactyl hosting panel client endpoints using secure server-side headers. Your credentials are used to interface with servers in real-time, browse the directory, configure databases, and view console logs. They are stored locally in your browser's private application memory.
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-4">
          {/* Panel URL */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>Pterodactyl Panel URL</span>
              <span className="text-[10px] text-slate-500 capitalize">Public address</span>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Globe className="h-4 w-4 text-slate-500" />
              </div>
              <input
                id="panel-url-input"
                type="url"
                required
                placeholder="https://panel.mypterodactylhost.com"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 text-sm placeholder-slate-600 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-mono"
              />
            </div>
          </div>

          {/* API Key */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5 flex items-center justify-between">
              <span>Client API Key</span>
              <button
                type="button"
                onClick={() => setShowHelp(!showHelp)}
                className="text-[10px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-sans cursor-pointer"
              >
                <HelpCircle className="h-3.5 w-3.5" />
                Where do I get this?
              </button>
            </label>
            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Key className="h-4 w-4 text-slate-500" />
              </div>
              <input
                id="panel-key-input"
                type="password"
                required
                placeholder="ptlc_EwI8lP..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                className="block w-full pl-10 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-100 text-sm placeholder-slate-700 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-all font-mono"
              />
            </div>
            
            {showHelp && (
              <div className="mt-2 text-[11px] text-slate-400 bg-slate-950 p-2.5 rounded border border-slate-800 space-y-1 animate-fade-in leading-relaxed">
                <p className="font-semibold text-indigo-300">How to generate a private Client Key:</p>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>Log in to your Pterodactyl hosting panel server website.</li>
                  <li>Click your user profile avatar in the upper right.</li>
                  <li>Go to the <strong className="text-slate-300">API Keys</strong> navigation tab.</li>
                  <li>Create a new API Key (must start with <code className="bg-slate-900 px-1 py-0.5 rounded text-amber-400">ptlc_</code>).</li>
                  <li>Copy it here! <strong className="text-slate-300">Never</strong> share this client key with third-parties.</li>
                </ol>
              </div>
            )}
          </div>
        </div>

        <button
          id="save-config-btn"
          type="submit"
          className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-medium py-2 rounded-lg text-sm shadow-lg hover:shadow-indigo-500/20 active:scale-[0.98] transition-all cursor-pointer"
        >
          <ShieldCheck className="h-4 w-4" />
          Apply Configuration
        </button>
      </form>
    </div>
  );
}
