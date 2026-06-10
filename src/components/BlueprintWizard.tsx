import React, { useState } from "react";
import { Copy, Check, Terminal, Layers, AlertTriangle, ShieldCheck, Cpu, RefreshCw } from "lucide-react";

interface BlueprintWizardProps {
  panelUrl: string;
}

export default function BlueprintWizard({ panelUrl }: BlueprintWizardProps) {
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedStep, setCopiedStep] = useState<number | null>(null);

  const cleanUrl = panelUrl ? panelUrl.replace(/\/+$/, "") : "https://your-panel.com";

  // Consolidated installation commands
  const consolidatedScript = `# ==========================================
# BLUEPRINT FRAMEWORK COMPLETE AUTO-INSTALLER
# TARGET PANEL: ${cleanUrl}
# ==========================================

# 1. Install primary utilities
sudo apt update && sudo apt install -y curl wget unzip ca-certificates git gnupg zip

# 2. Add Node.js v22.x GPG Keys & APT Repository
sudo mkdir -p /etc/apt/keyrings
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | sudo gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" | sudo tee /etc/apt/sources.list.d/nodesource.list

# 3. Update repositories and install Node.js v22
sudo apt update && sudo apt install -y nodejs

# 4. Navigate to Pterodactyl directory (adjust if different)
cd /var/www/pterodactyl || cd /var/www/pterodactyl-panel || pte_dir=$(pwd)

# 5. Download and extract Blueprint Framework Core
wget "https://github.com/BlueprintFramework/framework/releases/latest/download/release.zip" -O release.zip
unzip -o release.zip

# 6. Install Yarn globally and load Node/Yarn dependencies
sudo npm i -g yarn
yarn install

# 7. Complete Blueprint initialization
php artisan view:clear
php artisan cache:clear
php artisan queue:restart

echo "Blueprint framework has been prepared! Access your admin console."`;

  const steps = [
    {
      id: 1,
      title: "Prerequisite Tools",
      desc: "Install basic packages required for download and decryption actions.",
      command: "sudo apt install -y ca-certificates curl git gnupg unzip wget zip"
    },
    {
      id: 2,
      title: "Set up Node.js APT Repository",
      desc: "Add official NodeSource keys to access compiled Node.js v22 LTS libraries safely.",
      command: "sudo mkdir -p /etc/apt/keyrings\ncurl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | sudo gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg\necho \"deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main\" | sudo tee /etc/apt/sources.list.d/nodesource.list\nsudo apt update\nsudo apt install -y nodejs"
    },
    {
      id: 3,
      title: "Fetch Blueprint Framework Asset",
      desc: "Retrieve and overlay Blueprint framework files into your panel's root tree configuration.",
      command: "cd /var/www/pterodactyl\nwget \"https://github.com/BlueprintFramework/framework/releases/latest/download/release.zip\" -O release.zip\nunzip -o release.zip"
    },
    {
      id: 4,
      title: "Compile Yarn Context Assemblies",
      desc: "Install Yarn modules globally to fetch Node.js library trees required by the framework renderer.",
      command: "cd /var/www/pterodactyl\nsudo npm i -g yarn\nyarn install"
    }
  ];

  const handleCopyAll = () => {
    navigator.clipboard.writeText(consolidatedScript);
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const handleCopyStep = (id: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStep(id);
    setTimeout(() => setCopiedStep(null), 2000);
  };

  return (
    <div className="flex-1 flex flex-col gap-6 animate-fade-in font-sans pb-4">
      {/* HEADER HERO */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#1b253f] pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="bg-indigo-950/60 text-indigo-300 font-bold text-[10px] uppercase px-2 py-0.5 rounded-full border border-indigo-500/30">
              Extensions framework
            </span>
            <span className="bg-cyan-950/60 text-cyan-300 font-bold text-[10px] uppercase px-2 py-0.5 rounded-full border border-cyan-500/30">
              V22 Node Ready
            </span>
          </div>
          <h4 className="font-display font-medium text-base text-white tracking-tight flex items-center gap-2">
            <Layers className="h-4 w-4 text-indigo-400" />
            Blueprint™ Installer Assistant
          </h4>
          <p className="text-xs text-slate-400">
            Easily optimize and overlay Blueprint Framework layers on your main Pterodactyl server instance.
          </p>
        </div>

        <button
          onClick={handleCopyAll}
          className="self-start md:self-center px-4 py-2 bg-indigo-600 hover:bg-indigo-550 text-white rounded-lg text-xs font-semibold flex items-center gap-2 shadow-[0_0_12px_rgba(99,102,241,0.25)] hover:shadow-[0_0_15px_rgba(99,102,241,0.4)] transition-all cursor-pointer"
        >
          {copiedAll ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          {copiedAll ? "Consolidated Script Copied!" : "Copy Full Shell Script"}
        </button>
      </div>

      {/* HOST VPS NOTICE WARNING */}
      <div className="bg-amber-950/20 border border-amber-500/35 rounded-xl p-4 flex gap-3 text-xs text-amber-200">
        <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <strong className="font-semibold block text-amber-300">Host OS Context Execution Required</strong>
          <p className="leading-relaxed text-slate-300">
            These commands must be run via an <strong>SSH terminal session directly on your main VPS/Dedicated Node</strong> where the Pterodactyl Panel is hosted (typically <code>/var/www/pterodactyl</code>). Do <strong>not</strong> attempt to execute these commands in the terminal panel of isolated game containers, since they do not have root system privileges or apt packages access.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* COMPREHENSIVE TERMINAL SCRIPT PREVIEW */}
        <div className="lg:col-span-3 flex flex-col bg-[#05070d] text-slate-200 rounded-xl border border-slate-850 shadow-xl overflow-hidden">
          <div className="bg-[#0e1324] px-4 py-2.5 flex items-center justify-between border-b border-[#1b253f]">
            <div className="flex items-center gap-2">
              <div className="flex gap-1.5">
                <span className="w-2.5 h-2.5 bg-rose-500/80 rounded-full" />
                <span className="w-2.5 h-2.5 bg-amber-500/80 rounded-full" />
                <span className="w-2.5 h-2.5 bg-emerald-500/80 rounded-full" />
              </div>
              <span className="text-[10px] font-mono text-[#576b9b] tracking-wider font-semibold uppercase ml-2 flex items-center gap-1.5">
                <Terminal className="h-3 w-3" /> installer.sh
              </span>
            </div>
            <button
              onClick={handleCopyAll}
              className="text-[10px] text-[#576b9b] hover:text-white flex items-center gap-1 cursor-pointer font-semibold transition"
            >
              {copiedAll ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedAll ? "Copied" : "Copy block"}
            </button>
          </div>
          <div className="p-4 font-mono text-[11px] leading-relaxed overflow-y-auto max-h-[360px] text-slate-300 whitespace-pre scrollbar-thin select-all">
            {consolidatedScript}
          </div>
        </div>

        {/* STEP BY STEP EXPANSIONS */}
        <div className="lg:col-span-2 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <h5 className="text-[11px] font-bold text-indigo-300 uppercase tracking-widest pb-1 border-b border-[#1c263f]">
              Manual Step Breakdown
            </h5>
            
            <div className="space-y-3">
              {steps.map((st) => (
                <div
                  key={st.id}
                  className="bg-[#0e1324]/50 border border-[#1e2946] hover:border-[#2f3d64] rounded-xl p-3.5 shadow-sm transition-all space-y-2.5 group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <h6 className="font-bold text-slate-100 text-xs flex items-center gap-1.5">
                        <span className="flex items-center justify-center w-4 h-4 bg-[#141b31] group-hover:bg-indigo-950/60 text-[10px] font-extrabold text-indigo-300 rounded-sm ring-1 ring-indigo-500/20">
                          {st.id}
                        </span>
                        {st.title}
                      </h6>
                      <p className="text-[10px] text-slate-400 leading-normal">
                        {st.desc}
                      </p>
                    </div>
                    <button
                      onClick={() => handleCopyStep(st.id, st.command)}
                      className="text-slate-400 hover:text-slate-200 bg-[#131b31] hover:bg-[#1a2542] p-1.5 rounded cursor-pointer transition-colors shrink-0 border border-[#212c4d]"
                      title="Copy this step only"
                    >
                      {copiedStep === st.id ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    </button>
                  </div>
                  
                  <div className="bg-[#05070d] border border-slate-900 rounded-lg p-2 font-mono text-[9px] text-emerald-400 overflow-x-auto whitespace-nowrap scrollbar-none select-all relative">
                    <code>{st.command.split("\n")[0]}{st.command.split("\n").length > 1 ? " ..." : ""}</code>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-indigo-950/20 border border-indigo-900/30 rounded-xl p-3 flex gap-2.5 text-[10px] text-indigo-200 mt-2">
            <ShieldCheck className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Blueprint executes <code>yarn install</code> to link package libraries flawlessly. Make sure you clear Laravel cache configurations inside Pterodactyl directory using php artisan options once done.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
