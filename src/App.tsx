import React, { useState, useEffect, useRef } from "react";
import { 
  Server, Settings, Key, Globe, RefreshCw, Play, Square, Trash2, FolderOpen, 
  FileCode, Plus, Search, Database, Save, Undo2, HardDrive, Lock, Unlock, 
  AlertCircle, Terminal, CornerDownLeft, FileText, Check, UploadCloud, Sparkles, 
  Cpu, Layers, Activity, Clock, Ban, Eye, EyeOff
} from "lucide-react";
import { PterodactylClient, loadConfig, saveConfig } from "./pterodactylClient";
import { PanelConfig, PterodactylServer, ServerStats, FileItem, DatabaseAttributes, BackupAttributes, LogLine, ActiveTab } from "./types";
import ConfigPanel from "./components/ConfigPanel";
import BlueprintWizard from "./components/BlueprintWizard";

export default function App() {
  // Configuration
  const [panelConfig, setPanelConfig] = useState<PanelConfig>(loadConfig);
  const [showConfig, setShowConfig] = useState(false);

  // Core States
  const [servers, setServers] = useState<PterodactylServer[]>([]);
  const [selectedServer, setSelectedServer] = useState<PterodactylServer | null>(null);
  const [serverStats, setServerStats] = useState<ServerStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [errorHeader, setErrorHeader] = useState<string | null>(null);

  // Interval Counter for poll synchronization
  const [seed, setSeed] = useState(0);

  // Selected Section Tab
  const [activeTab, setActiveTab] = useState<ActiveTab>("console");

  // Real-time Console Log line states
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [consoleInput, setConsoleInput] = useState("");
  const consoleBottomRef = useRef<HTMLDivElement>(null);

  // AI Troubleshooter state
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // File system state
  const [currentPath, setCurrentPath] = useState("/");
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [savingFile, setSavingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [newDirName, setNewDirName] = useState("");
  const [showNewDirModal, setShowNewDirModal] = useState(false);

  // Databases state
  const [databases, setDatabases] = useState<DatabaseAttributes[]>([]);
  const [loadingDatabases, setLoadingDatabases] = useState(false);
  const [newDbName, setNewDbName] = useState("");
  const [creatingDatabase, setCreatingDatabase] = useState(false);
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  // Backups state
  const [backups, setBackups] = useState<BackupAttributes[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [creatingBackup, setCreatingBackup] = useState(false);

  // WebSocket Connection States
  const [isWsConnected, setIsWsConnected] = useState(false);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<any>(null);

  // Setup validation checking URL & API Key
  const isSetup = panelConfig.url !== "" && panelConfig.apiKey !== "";

  // Initial fetcher triggers
  useEffect(() => {
    fetchServersList();
  }, [panelConfig]);

  const fetchServersList = async () => {
    setLoading(true);
    setErrorHeader(null);
    try {
      if (!isSetup) {
        setLoading(false);
        return;
      }

      let serversList: any[] = [];
      let fetchError: string | null = null;
      
      try {
        const listData = await PterodactylClient.getServers(panelConfig);
        serversList = listData.data || [];
      } catch (err: any) {
        fetchError = err.message || "Failed to load servers list.";
        console.warn("Standard client API servers query returned error:", err);
      }

      const extractedId = localStorage.getItem("pterodactyl_extracted_server_id");
      const targetId = extractedId || panelConfig.serverId;
      
      let matchedServer = null;
      if (targetId && serversList.length > 0) {
        matchedServer = serversList.find((s: any) => {
          const lUuid = s.attributes.uuid.toLowerCase();
          const sId = targetId.toLowerCase();
          // Match if standard uuid starts with raw short uuid, or if key fields match the extraction
          return (
            lUuid === sId || 
            lUuid.replace(/-/g, "").startsWith(sId) || 
            sId.replace(/-/g, "").startsWith(lUuid) || 
            (s.attributes.identifier && s.attributes.identifier.toLowerCase() === sId)
          );
        });
      }

      // If we couldn't find the target server from the general list, OR if listing failed or returned empty,
      // and we have a targetId, let's attempt to fetch it directly using granular Client API key privilege!
      if (!matchedServer && targetId) {
        try {
          const singleServer = await PterodactylClient.getServer(panelConfig, targetId);
          if (singleServer && singleServer.attributes) {
            matchedServer = singleServer;
            // Append or make it the only server in the client's working nodes list
            serversList = [singleServer, ...serversList.filter((s: any) => s.attributes.uuid !== singleServer.attributes.uuid)];
          }
        } catch (err: any) {
          console.warn("Direct individual server request skipped or failed:", err);
          // If both list failed and direct request failed, and we have no servers, throw error feedback
          if (serversList.length === 0) {
            throw new Error(`Failed to access server "${targetId}". Verify credentials or URL: ${err.message || ""}`);
          }
        }
      }

      setServers(serversList);

      if (matchedServer) {
        setSelectedServer(matchedServer);
        if (extractedId) {
          localStorage.removeItem("pterodactyl_extracted_server_id");
        }
      } else if (serversList.length > 0) {
        setSelectedServer(serversList[0]);
      } else {
        setSelectedServer(null);
        if (fetchError) {
          throw new Error(fetchError);
        }
      }
    } catch (err: any) {
      setErrorHeader(err.message || "Failed to load server details. Please verify your URL and Client API credentials.");
      setServers([]);
      setSelectedServer(null);
    } finally {
      setLoading(false);
    }
  };

  // Active WebSocket pipeline for sub-second Pterodactyl streaming
  useEffect(() => {
    if (!selectedServer || !panelConfig.apiKey || !panelConfig.url) {
      setIsWsConnected(false);
      return;
    }

    let isSubscribed = true;
    let ws: WebSocket | null = null;

    async function initWebSocket() {
      if (socketRef.current) {
        try { socketRef.current.close(); } catch {}
        socketRef.current = null;
      }
      setIsWsConnected(false);

      try {
        const credentials = await PterodactylClient.getWebsocketCredentials(
          panelConfig,
          selectedServer!.attributes.identifier
        );

        if (!isSubscribed) return;

        // Establish connection directly to Oryzen/wings nodes
        ws = new WebSocket(credentials.socket);
        socketRef.current = ws;

        ws.onopen = () => {
          if (!isSubscribed) return;
          setIsWsConnected(true);
          
          // Send authenticating token payload
          ws?.send(
            JSON.stringify({
              event: "auth",
              args: [credentials.token]
            })
          );

          // Clear stale logs & show active link success message
          const timestamp = () => new Date().toLocaleTimeString();
          setLogs([
            {
              id: "ws-auth-success",
              time: timestamp(),
              text: `🟢 Real-time stream channel established with wings node. Logs and statistics are active.`,
              type: "success"
            }
          ]);
        };

        ws.onmessage = (event) => {
          if (!isSubscribed) return;
          try {
            const data = JSON.parse(event.data);
            if (!data || !data.event) return;

            if (data.event === "console output") {
              const textLine = data.args[0] || "";
              setLogs(prev => {
                const newLog: LogLine = {
                  id: String(Date.now() + Math.random()),
                  time: new Date().toLocaleTimeString(),
                  text: textLine,
                  type: "output"
                };
                const combined = [...prev, newLog];
                if (combined.length > 500) return combined.slice(-300);
                return combined;
              });
            } else if (data.event === "status") {
              const stateCode = data.args[0];
              setSelectedServer(prev => {
                if (!prev || prev.attributes.status === stateCode) return prev;
                return {
                  ...prev,
                  attributes: {
                    ...prev.attributes,
                    status: stateCode
                  }
                };
              });
            } else if (data.event === "stats") {
              try {
                const metrics = JSON.parse(data.args[0]);
                setServerStats({
                  current_state: metrics.state,
                  is_suspended: false,
                  resources: {
                    memory_bytes: metrics.memory_bytes,
                    cpu_absolute: metrics.cpu_absolute,
                    disk_bytes: metrics.disk_bytes,
                    network_rx_bytes: metrics.network_rx_bytes,
                    network_tx_bytes: metrics.network_tx_bytes,
                    // Convert WebSocket milliseconds to seconds for standard rendering
                    uptime: Math.floor(metrics.uptime / 1000)
                  }
                });
              } catch (err) {}
            }
          } catch (e) {}
        };

        ws.onerror = (e) => {
          console.warn("Telemetry socket report warning:", e);
        };

        ws.onclose = () => {
          if (!isSubscribed) return;
          setIsWsConnected(false);
          // Auto-reconnect in 6 seconds
          reconnectTimeoutRef.current = setTimeout(() => {
            if (isSubscribed) initWebSocket();
          }, 6000);
        };
      } catch (err) {
        if (!isSubscribed) return;
        setIsWsConnected(false);
        console.warn("Telemetry WS skipped, falling back to HTTP intervals:", err);
      }
    }

    initWebSocket();

    return () => {
      isSubscribed = false;
      if (ws) {
        try { ws.close(); } catch {}
      }
      if (socketRef.current) {
        try { socketRef.current.close(); } catch {}
        socketRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [selectedServer, panelConfig]);

  // Poll machine statistics over HTTP every 5 seconds only if WebSocket is disconnected
  useEffect(() => {
    if (!selectedServer || !isSetup) return;

    let isSubscribed = true;
    
    // Only invoke manual HTTP poll if WebSocket stream isn't connected yet
    if (!isWsConnected) {
      fetchActiveStats();
    }

    const interval = setInterval(() => {
      if (isWsConnected) return; // Skip HTTP requests entirely while WebSocket is online!
      setSeed(prev => prev + 5000);
      fetchActiveStats();
    }, 5000);

    async function fetchActiveStats() {
      try {
        const stats = await PterodactylClient.getServerResources(
          panelConfig,
          selectedServer!.attributes.identifier,
          selectedServer!.attributes.status || "offline",
          seed
        );
        if (isSubscribed) {
          // Keep API statistics intact, converting seconds naturally 
          setServerStats(stats);
          
          if (stats.current_state !== selectedServer!.attributes.status) {
            setSelectedServer(prev => {
              if (!prev) return null;
              return {
                ...prev,
                attributes: {
                  ...prev.attributes,
                  status: stats.current_state
                }
              };
            });
          }
        }
      } catch (err) {
        // Fail silently during auto-refresh intervals
      }
    }

    return () => {
      isSubscribed = false;
      clearInterval(interval);
    };
  }, [selectedServer, panelConfig, seed, isWsConnected]);

  // Retrieve contents when nodes or view-tabs shift
  useEffect(() => {
    if (!selectedServer) return;
    setAiAnalysis(null);
    setFileError(null);

    // Reset path hierarchies on server change
    if (editingPath) {
      setEditingPath(null);
    }

    const timestamp = () => new Date().toLocaleTimeString();
    setLogs([
      {
        id: "connection-sync",
        time: timestamp(),
        text: `📊 Connected securely to Node thread [${selectedServer.attributes.name}]. Standard live channel initialized.`,
        type: "success"
      }
    ]);

    if (activeTab === "files") {
      fetchFiles(currentPath);
    } else if (activeTab === "databases") {
      fetchDatabases();
    } else if (activeTab === "backups") {
      fetchBackups();
    }
  }, [selectedServer, activeTab]);

  useEffect(() => {
    consoleBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const handleConfigSave = (newConfig: PanelConfig) => {
    // If user's url contains /server/[id], extract the [id]
    const serverIdMatch = newConfig.url.match(/\/server\/([a-zA-Z0-9\-]+)/);
    let extractedId = "";
    if (serverIdMatch) {
      extractedId = serverIdMatch[1];
      localStorage.setItem("pterodactyl_extracted_server_id", extractedId);
    }

    // Reset old states, so stale data from different server is wiped out immediately
    setServers([]);
    setSelectedServer(null);
    setServerStats(null);
    setLogs([]);

    saveConfig({
      url: newConfig.url,
      apiKey: newConfig.apiKey,
      serverId: extractedId || "" // Reset serverId if they provided a clean base URL without server route block
    });

    // Reload configuration (which automatically sanitizes it via loadConfig & saveConfig)
    const freshConfig = loadConfig();
    setPanelConfig(freshConfig);
    setShowConfig(false);
  };

  // Trigger power cycle requests
  const handlePowerAction = async (signal: "start" | "stop" | "restart" | "kill") => {
    if (!selectedServer) return;
    setActionLoading(signal);
    const timestamp = () => new Date().toLocaleTimeString();

    try {
      setLogs(prev => [
        ...prev, 
        { 
          id: String(Date.now()), 
          time: timestamp(), 
          text: `⚡ Dispatched server thread power command: ${signal.toUpperCase()}`, 
          type: "input" 
        }
      ]);

      await PterodactylClient.sendPowerAction(panelConfig, selectedServer.attributes.identifier, signal);

      const targetState = signal === "start" ? "starting" : signal === "stop" ? "stopping" : signal === "restart" ? "starting" : "offline";
      
      setSelectedServer(prev => {
        if (!prev) return null;
        return {
          ...prev,
          attributes: { ...prev.attributes, status: targetState }
        };
      });

      setTimeout(() => {
        setLogs(prev => [
          ...prev,
          {
            id: String(Date.now() + 1),
            time: timestamp(),
            text: `ℹ️ Panel acknowledged. Process context is transitioning node state to: [${targetState.toUpperCase()}]`,
            type: "info"
          }
        ]);
      }, 700);

    } catch (err: any) {
      setLogs(prev => [
        ...prev,
        {
          id: String(Date.now()),
          time: timestamp(),
          text: `🚨 PANEL SIGNAL FAULT: ${err.message}`,
          type: "error"
        }
      ]);
    } finally {
      setActionLoading(null);
    }
  };

  // Send physical CLI input commands
  const sendConsoleCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServer || !consoleInput.trim()) return;

    const cmd = consoleInput.trim();
    setConsoleInput("");

    const timestamp = () => new Date().toLocaleTimeString();
    setLogs(prev => [...prev, { id: String(Date.now()), time: timestamp(), text: cmd, type: "input" }]);

    try {
      await PterodactylClient.sendCommand(panelConfig, selectedServer.attributes.identifier, cmd);
      setLogs(prev => [...prev, { id: String(Date.now() + 1), time: timestamp(), text: `✓ Client API request resolved. command sent to target.`, type: "success" }]);
    } catch (err: any) {
      setLogs(prev => [...prev, { id: String(Date.now()), time: timestamp(), text: `✖ API error delivering signal: ${err.message}`, type: "error" }]);
    }
  };

  // AI log troubleshooting
  const triggerAiTroubleshoot = async () => {
    if (logs.length === 0) return;
    setAnalyzing(true);
    setAiAnalysis(null);

    const recentLogs = logs.slice(-20).map(l => `[${l.time}] ${l.text}`).join("\n");
    const contextStr = selectedServer?.attributes.name || "Live Container Node";

    try {
      const response = await fetch("/api/troubleshoot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logs: recentLogs,
          serverContext: contextStr
        })
      });

      if (!response.ok) {
        throw new Error("Troubleshooter proxy returned a network error.");
      }

      const resData = await response.json();
      setAiAnalysis(resData.analysis);
    } catch (err: any) {
      setAiAnalysis(`### ⚠️ AI Analysis Unreachable\n${err.message || "An issue occurred communicating with the server."}\nVerify that the main server has the GEMINI_API_KEY environment variable configured correctly.`);
    } finally {
      setAnalyzing(false);
    }
  };

  // FILES LOGIC
  const fetchFiles = async (dirPath: string) => {
    if (!selectedServer) return;
    setLoadingFiles(true);
    setFileError(null);
    try {
      const folderFiles = await PterodactylClient.listFiles(panelConfig, selectedServer.attributes.identifier, dirPath);
      const sorted = [...folderFiles].sort((a, b) => {
        if (!a.is_file && b.is_file) return -1;
        if (a.is_file && !b.is_file) return 1;
        return a.name.localeCompare(b.name);
      });
      setFiles(sorted);
      setCurrentPath(dirPath);
    } catch (err: any) {
      setFileError(err.message || "Failed to list folders.");
    } finally {
      setLoadingFiles(false);
    }
  };

  const navigateToDirectory = (folderName: string) => {
    const divider = currentPath.endsWith("/") ? "" : "/";
    const nextPath = `${currentPath}${divider}${folderName}`;
    fetchFiles(nextPath);
  };

  const navigateBack = () => {
    if (currentPath === "/") return;
    const parts = currentPath.split("/");
    parts.pop();
    const parentPath = parts.join("/") || "/";
    fetchFiles(parentPath);
  };

  const openFileInEditor = async (file: FileItem) => {
    if (!selectedServer) return;
    setFileError(null);
    const divider = currentPath.endsWith("/") ? "" : "/";
    const fullFilePath = `${currentPath}${divider}${file.name}`;
    
    setLoadingFiles(true);
    try {
      const content = await PterodactylClient.getFileContent(panelConfig, selectedServer.attributes.identifier, fullFilePath);
      setEditingPath(fullFilePath);
      setEditingContent(content);
    } catch (err: any) {
      setFileError(`Failed to fetch file contents: ${err.message}`);
    } finally {
      setLoadingFiles(false);
    }
  };

  const saveEditedFile = async () => {
    if (!selectedServer || !editingPath) return;
    setSavingFile(true);
    setFileError(null);
    try {
      await PterodactylClient.writeFileContent(panelConfig, selectedServer.attributes.identifier, editingPath, editingContent);
      setEditingPath(null);
      fetchFiles(currentPath);
    } catch (err: any) {
      setFileError(`Failed to save file: ${err.message}`);
    } finally {
      setSavingFile(false);
    }
  };

  const createNewDirectorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServer || !newDirName.trim()) return;
    setLoadingFiles(true);
    setFileError(null);
    try {
      await PterodactylClient.createFolder(panelConfig, selectedServer.attributes.identifier, currentPath, newDirName.trim());
      setNewDirName("");
      setShowNewDirModal(false);
      fetchFiles(currentPath);
    } catch (err: any) {
      setFileError(err.message);
      setLoadingFiles(false);
    }
  };

  const deleteFileOrFolder = async (file: FileItem) => {
    if (!selectedServer) return;
    if (!confirm(`Are you sure you want to permanently delete "${file.name}"?`)) return;

    setLoadingFiles(true);
    setFileError(null);
    try {
      await PterodactylClient.deleteItem(panelConfig, selectedServer.attributes.identifier, currentPath, file.name, file.is_file);
      fetchFiles(currentPath);
    } catch (err: any) {
      setFileError(`Directory error: ${err.message}`);
      setLoadingFiles(false);
    }
  };

  // DATABASES LOGIC
  const fetchDatabases = async () => {
    if (!selectedServer) return;
    setLoadingDatabases(true);
    try {
      const dbs = await PterodactylClient.getDatabases(panelConfig, selectedServer.attributes.identifier);
      setDatabases(dbs);
    } catch (err) {
      // quiet database logger info
    } finally {
      setLoadingDatabases(false);
    }
  };

  const handleCreateDatabaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServer || !newDbName.trim()) return;

    setCreatingDatabase(true);
    try {
      await PterodactylClient.createDatabase(panelConfig, selectedServer.attributes.identifier, newDbName.trim());
      setNewDbName("");
      fetchDatabases();
    } catch (err: any) {
      alert(`Database creation failed: ${err.message}`);
    } finally {
      setCreatingDatabase(false);
    }
  };

  const togglePasswordVisibility = (dbId: string) => {
    setVisiblePasswords(prev => ({ ...prev, [dbId]: !prev[dbId] }));
  };

  // BACKUPS LOGIC
  const fetchBackups = async () => {
    if (!selectedServer) return;
    setLoadingBackups(true);
    try {
      const baks = await PterodactylClient.getBackups(panelConfig, selectedServer.attributes.identifier);
      setBackups(baks);
    } catch (err) {
      // ignore
    } finally {
      setLoadingBackups(false);
    }
  };

  const startInstantBackup = async () => {
    if (!selectedServer) return;
    setCreatingBackup(true);
    try {
      const defaultName = `Backup_${new Date().toISOString().substring(0, 10)}_${Math.floor(Math.random() * 900 + 100)}`;
      const reqName = prompt("Provide a name for this backup:", defaultName) || defaultName;
      await PterodactylClient.createBackup(panelConfig, selectedServer.attributes.identifier, reqName);
      fetchBackups();
    } catch (err: any) {
      alert(`Backup initialization failed: ${err.message}`);
    } finally {
      setCreatingBackup(false);
    }
  };

  const toggleLockOnBackup = async (backupUuid: string) => {
    if (!selectedServer) return;
    try {
      await PterodactylClient.toggleBackupLock(panelConfig, selectedServer.attributes.identifier, backupUuid);
      setBackups(prev => prev.map(b => b.uuid === backupUuid ? { ...b, is_locked: !b.is_locked } : b));
    } catch (err: any) {
      alert(`Lock parameter failed: ${err.message}`);
    }
  };

  // HELPERS
  const formatBytes = (bytes: number) => {
    if (!bytes || bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  const formatUptime = (ms: number) => {
    if (!ms) return "0s";
    // Wings returns uptime in milliseconds, so we convert to seconds
    const seconds = Math.floor(ms / 1000);
    const d = Math.floor(seconds / (3600 * 24));
    const h = Math.floor((seconds % (3600 * 24)) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    let res = "";
    if (d > 0) res += `${d}d `;
    if (h > 0) res += `${h}h `;
    if (m > 0) res += `${m}m `;
    res += `${s}s`;
    return res;
  };

  const filteredServers = servers.filter(
    s => s.attributes.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
         (s.attributes.description && s.attributes.description.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="min-h-screen bg-[#070913] text-slate-100 font-sans flex flex-col antialiased relative overflow-x-hidden selection:bg-indigo-500/30 selection:text-white">
      {/* Background Decorative Cosmic Glows */}
      <div className="absolute top-0 left-0 right-0 h-[600px] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/15 via-violet-900/5 to-transparent pointer-events-none z-0" />
      <div className="absolute bottom-1/4 right-[-10%] w-[500px] h-[500px] rounded-full bg-indigo-950/10 blur-[130px] pointer-events-none z-0" />
      
      {/* Upper Header Nav */}
      <header className="sticky top-0 z-30 bg-[#0d1222]/85 backdrop-blur-md border-b border-[#1b253f] shadow-lg px-6 py-3.5 flex items-center justify-between z-10">
        <div className="flex items-center gap-2.5">
          <div className="bg-gradient-to-tr from-indigo-500 to-purple-600 p-2 rounded-lg text-white shadow-[0_0_15px_rgba(129,140,248,0.3)]">
            <Server className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display font-medium text-lg text-white tracking-tight flex items-center gap-1.5 leading-none">
              ScholarAI Pterodactyl Controller
            </h1>
            <p className="text-[10px] text-indigo-400 font-semibold tracking-wide uppercase mt-1">Real-Time Core Controller</p>
          </div>
        </div>

        <div id="header-controls" className="flex items-center gap-3">
          {isSetup && (
            <div className={`hidden md:flex items-center gap-1.5 px-3 py-1 bg-[#131b31] rounded-full border border-[#212d4d] text-xs font-semibold ${
              isWsConnected ? "text-indigo-300" : "text-amber-300"
            }`}>
              <span className={`inline-block h-2 w-2 rounded-full ${isWsConnected ? "bg-indigo-400 animate-pulse shadow-[0_0_8px_rgba(129,140,248,0.7)]" : "bg-amber-400 animate-pulse"}`} />
              <span>{isWsConnected ? "WebSocket Real-time Active" : "HTTP polling interval"}</span>
            </div>
          )}
          
          <button
            id="header-config-btn"
            onClick={() => setShowConfig(!showConfig)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#17203b] hover:bg-[#1f2b4e] border border-[#26355d] active:bg-[#131a31] text-indigo-100 font-semibold text-xs rounded-lg shadow-sm transition-all cursor-pointer"
          >
            <Settings className="h-3.5 w-3.5" />
            Config Options
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-4 gap-6 z-10 relative">
        
        {/* Toggle Credentials Config */}
        {(showConfig || !isSetup) && (
          <div className="lg:col-span-4 max-w-2xl mx-auto w-full mb-2 bg-[#0c101f]/90 border border-[#1e273f] rounded-xl p-4 shadow-xl backdrop-blur">
            <ConfigPanel config={panelConfig} onSave={handleConfigSave} />
          </div>
        )}

        {isSetup && (
          <>
            {/* LEFT CONTAINER: Servers selection lists */}
            <section className="lg:col-span-1 flex flex-col gap-6">
              <div className="bg-[#0b0e1a]/80 backdrop-blur-md border border-[#1b253f] rounded-xl p-4 shadow-xl flex flex-col flex-1 min-h-[460px]">
                <h3 className="font-display font-semibold text-xs text-indigo-300 tracking-wider uppercase mb-3.5 flex items-center justify-between border-b border-[#1b253f]/80 pb-2">
                  <span>Servers Pool</span>
                  <span className="text-[10px] font-mono bg-[#141b31] border border-[#212c4d] text-indigo-200 px-2.5 py-0.5 rounded-full">{filteredServers.length} Servers Found</span>
                </h3>

                <div className="relative mb-4">
                  <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                    <Search className="h-4 w-4" />
                  </span>
                  <input
                    id="server-search-input"
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search node pool..."
                    className="block w-full pl-8 pr-3 py-1.5 bg-[#0f1426] border border-[#1e2946] focus:border-indigo-500 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-indigo-500/30 transition-all"
                  />
                </div>

                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 max-h-[360px] lg:max-h-[580px]">
                  {loading ? (
                    <div className="py-12 text-center text-xs text-indigo-400 font-medium flex flex-col items-center gap-3">
                      <RefreshCw className="h-6 w-6 text-indigo-500 animate-spin" />
                      Loading servers list from node endpoints...
                    </div>
                  ) : filteredServers.length === 0 ? (
                    <div className="py-12 text-center text-xs text-slate-400 font-sans">
                      No matching servers. Verify config if pool is empty.
                    </div>
                  ) : (
                    filteredServers.map((server) => {
                      const isActive = selectedServer?.attributes.uuid === server.attributes.uuid;
                      const statsState = server.attributes.status || "offline";
                      
                      return (
                        <button
                          id={`server-btn-${server.attributes.uuid}`}
                          key={server.attributes.uuid}
                          onClick={() => setSelectedServer(server)}
                          className={`w-full text-left p-3.5 rounded-xl border text-sm transition-all relative flex flex-col gap-2 cursor-pointer ${
                            isActive
                              ? "bg-gradient-to-r from-[#141a31] via-[#0f1426] to-[#0c0f1d] border-indigo-500/60 text-white shadow-[0_0_15px_rgba(99,102,241,0.2)]"
                              : "bg-[#0c0f1a]/50 hover:bg-[#12182d] border-[#1e2946] text-slate-300 hover:text-white"
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <span className="font-semibold tracking-tight truncate max-w-[80%] text-slate-100">
                              {server.attributes.name}
                            </span>
                            
                            <span className="inline-flex items-center gap-1">
                              <span className={`h-2 w-2 rounded-full ring-4 ${
                                statsState === "running" 
                                  ? "bg-emerald-400 ring-emerald-500/10" 
                                  : statsState === "starting"
                                  ? "bg-amber-400 ring-amber-400/10"
                                  : statsState === "stopping"
                                  ? "bg-orange-500 ring-orange-500/10" 
                                  : "bg-rose-500 ring-rose-500/10"
                              }`} />
                            </span>
                          </div>

                          <p className={`line-clamp-1 text-[11px] ${isActive ? "text-indigo-200" : "text-slate-400"}`}>
                            {server.attributes.description || "Core server process."}
                          </p>

                          <div className="flex items-center justify-between text-[10px] mt-1 pr-1 font-mono">
                            <span className="text-slate-500 text-[9px] truncate max-w-[70%]">
                              IP: {server.attributes.relationships?.allocations?.data?.find(a => a.attributes.is_default)?.attributes.ip_alias || 
                                   server.attributes.relationships?.allocations?.data?.find(a => a.attributes.is_default)?.attributes.ip || 
                                   "localhost"}:{server.attributes.relationships?.allocations?.data?.find(a => a.attributes.is_default)?.attributes.port || "25565"}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${isActive ? "bg-[#1f294d] text-indigo-200" : "bg-[#131a31] text-slate-400"}`}>
                              {server.attributes.limits.memory === 0 ? "Unlimited" : `${server.attributes.limits.memory}MB`}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </section>

            {/* RIGHT CONTAINER: Active server operations and detail tab panels */}
            <section className="lg:col-span-3 flex flex-col gap-6">
              
              {!selectedServer ? (
                <div className="bg-[#0b0e1a]/80 backdrop-blur-md border border-[#1b253f] rounded-xl p-12 text-center flex flex-col items-center justify-center flex-1 shadow-xl h-full font-sans">
                  <AlertCircle className="h-10 w-10 text-indigo-400 mb-3" />
                  <h4 className="font-display font-semibold text-base text-white">No servers active.</h4>
                  <p className="text-slate-400 text-xs mt-1">Select an active container from the left pool, or configure credentials.</p>
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  
                  {/* Detailed metrics & hardware logs and speed controls */}
                  <div className="bg-[#0b0e1a]/80 backdrop-blur-md border border-[#1b253f] rounded-xl p-5 shadow-xl">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#1b253f]/80">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h2 className="font-display font-medium text-xl text-white tracking-tight">
                            {selectedServer.attributes.name}
                          </h2>
                          <span className={`px-2.5 py-0.5 text-[11px] font-mono font-bold rounded-full uppercase flex items-center gap-1.5 ${
                            selectedServer.attributes.status === "running"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : selectedServer.attributes.status === "starting"
                              ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                              : selectedServer.attributes.status === "stopping"
                              ? "bg-orange-500/10 text-orange-400 border border-orange-500/20"
                              : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                          }`}>
                            <span className={`h-1.5 w-1.5 rounded-full ${
                              selectedServer.attributes.status === "running" ? "bg-emerald-400 animate-pulse" :
                              selectedServer.attributes.status === "starting" ? "bg-amber-400 animate-pulse" :
                              selectedServer.attributes.status === "stopping" ? "bg-amber-500 animate-pulse" : "bg-rose-400"
                            }`} />
                            {selectedServer.attributes.status || "offline"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 max-w-xl">
                          UUID: <span className="font-mono text-indigo-300 bg-[#131a31] px-1.5 py-0.5 rounded text-[11px] border border-[#212d4d]">{selectedServer.attributes.uuid}</span> • Node: <strong className="text-indigo-200 font-mono text-[11px]">{selectedServer.attributes.node}</strong>
                        </p>
                      </div>

                      {/* Power Cycle Control toolbar */}
                      <div id="power-toolbar" className="flex items-center gap-2 flex-wrap">
                        <button
                          id="power-start-btn"
                          disabled={selectedServer.attributes.status === "running" || actionLoading !== null}
                          onClick={() => handlePowerAction("start")}
                          className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:bg-[#111624] disabled:text-slate-600 text-white font-semibold text-xs rounded-lg shadow-md cursor-pointer transition-all disabled:cursor-not-allowed hover:shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                        >
                          {actionLoading === "start" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                          Start
                        </button>
                        <button
                          id="power-restart-btn"
                          disabled={selectedServer.attributes.status === "offline" || actionLoading !== null}
                          onClick={() => handlePowerAction("restart")}
                          className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:bg-[#111624] disabled:text-slate-600 text-white font-semibold text-xs rounded-lg shadow-md cursor-pointer transition-all disabled:cursor-not-allowed hover:shadow-[0_0_12px_rgba(99,102,241,0.3)]"
                        >
                          {actionLoading === "restart" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                          Restart
                        </button>
                        <button
                          id="power-stop-btn"
                          disabled={selectedServer.attributes.status === "offline" || actionLoading !== null}
                          onClick={() => handlePowerAction("stop")}
                          className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-orange-600 hover:bg-orange-500 active:bg-orange-700 disabled:bg-[#111624] disabled:text-slate-600 text-white font-semibold text-xs rounded-lg shadow-md cursor-pointer transition-all disabled:cursor-not-allowed hover:shadow-[0_0_12px_rgba(249,115,22,0.3)]"
                        >
                          {actionLoading === "stop" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Square className="h-3.5 w-3.5 fill-current" />}
                          Stop
                        </button>
                        <button
                          id="power-kill-btn"
                          disabled={selectedServer.attributes.status === "offline" || actionLoading !== null}
                          onClick={() => handlePowerAction("kill")}
                          className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 disabled:bg-[#111624] disabled:text-slate-600 text-white font-semibold text-xs rounded-lg shadow-md cursor-pointer transition-all disabled:cursor-not-allowed hover:shadow-[0_0_12px_rgba(239,68,68,0.3)]"
                        >
                          {actionLoading === "kill" ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                          Kill
                        </button>
                      </div>
                    </div>

                    {/* Resources Hardware Gauges */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 font-sans">
                      <div className="bg-[#0f1426]/50 border border-[#1e2946] rounded-xl p-3.5 hover:border-[#27355a] transition-colors">
                        <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                          <span className="flex items-center gap-1.5 text-indigo-300 font-medium text-[11px]">
                            <Cpu className="h-3.5 w-3.5 text-indigo-400" />
                            CPU Absolute
                          </span>
                          <span className="font-mono text-slate-400 text-[10px]">{selectedServer.attributes.limits.cpu}% max</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xl font-bold font-mono text-white tracking-tight">
                            {serverStats ? `${serverStats.resources.cpu_absolute}%` : "0%"}
                          </span>
                        </div>
                        <div className="w-full bg-[#141a31] h-1.5 rounded-full mt-3 overflow-hidden border border-[#0d1222]">
                          <div 
                            className="bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 h-full rounded-full transition-all duration-1000 shadow-[0_0_8px_rgba(139,92,246,0.5)]" 
                            style={{ 
                              width: `${Math.min(
                                100, 
                                serverStats && selectedServer.attributes.limits.cpu > 0 
                                  ? (serverStats.resources.cpu_absolute / selectedServer.attributes.limits.cpu) * 100 
                                  : 0
                              )}%` 
                            }} 
                          />
                        </div>
                      </div>

                      <div className="bg-[#0f1426]/50 border border-[#1e2946] rounded-xl p-3.5 hover:border-[#27355a] transition-colors">
                        <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                          <span className="flex items-center gap-1.5 text-indigo-300 font-medium text-[11px]">
                            <Layers className="h-3.5 w-3.5 text-indigo-400" />
                            Memory Load
                          </span>
                          <span className="font-mono text-slate-400 text-[10px]">{selectedServer.attributes.limits.memory} MB</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xl font-bold font-mono text-white tracking-tight">
                            {serverStats ? `${Math.round(serverStats.resources.memory_bytes / 1024 / 1024)}` : "0"}
                          </span>
                          <span className="text-xs text-slate-400 font-semibold">MB</span>
                        </div>
                        <div className="w-full bg-[#141a31] h-1.5 rounded-full mt-3 overflow-hidden border border-[#0d1222]">
                          <div 
                            className="bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 h-full rounded-full transition-all duration-1000 shadow-[0_0_8px_rgba(52,211,153,0.5)]" 
                            style={{ 
                              width: `${Math.min(
                                100, 
                                serverStats && selectedServer.attributes.limits.memory > 0 
                                  ? ((serverStats.resources.memory_bytes / 1024 / 1024) / selectedServer.attributes.limits.memory) * 100 
                                  : 0
                              )}%` 
                            }} 
                          />
                        </div>
                      </div>

                      <div className="bg-[#0f1426]/50 border border-[#1e2946] rounded-xl p-3.5 hover:border-[#27355a] transition-colors">
                        <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                          <span className="flex items-center gap-1.5 text-indigo-300 font-medium text-[11px]">
                            <HardDrive className="h-3.5 w-3.5 text-indigo-400" />
                            SSD Storage
                          </span>
                          <span className="font-mono text-slate-400 text-[10px]">{Math.round(selectedServer.attributes.limits.disk / 1024)} GB</span>
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xl font-bold font-mono text-white tracking-tight">
                            {serverStats ? `${(serverStats.resources.disk_bytes / 1024 / 1024 / 1024).toFixed(2)}` : "0.00"}
                          </span>
                          <span className="text-xs text-slate-400 font-semibold">GB</span>
                        </div>
                        <div className="w-full bg-[#141a31] h-1.5 rounded-full mt-3 overflow-hidden border border-[#0d1222]">
                          <div 
                            className="bg-gradient-to-r from-[#8b5cf6] to-[#6366f1] h-full rounded-full transition-all duration-1000" 
                            style={{ 
                              width: `${Math.min(
                                100, 
                                serverStats && selectedServer.attributes.limits.disk > 0 
                                  ? ((serverStats.resources.disk_bytes / 1024 / 1024) / selectedServer.attributes.limits.disk) * 100 
                                  : 0
                              )}%` 
                            }} 
                          />
                        </div>
                      </div>

                      <div className="bg-[#0f1426]/50 border border-[#1e2946] rounded-xl p-3.5 hover:border-[#27355a] transition-colors">
                        <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
                          <span className="flex items-center gap-1.5 text-indigo-300 font-medium text-[11px]">
                            <Activity className="h-3.5 w-3.5 text-indigo-400" />
                            Uptime Duration
                          </span>
                          <span className={`font-mono text-[9px] uppercase font-bold ${selectedServer.attributes.status === "running" ? "text-emerald-400" : "text-rose-400"}`}>
                            {selectedServer.attributes.status || "offline"}
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span className="text-[13px] font-bold font-mono tracking-tight text-white leading-tight">
                            {serverStats && serverStats.resources.uptime ? formatUptime(serverStats.resources.uptime) : "Offline Process"}
                          </span>
                        </div>
                        <div className="flex items-center gap-x-2 text-[8px] font-mono text-indigo-200 mt-3 pt-1.5 border-t border-[#1e2946]">
                          <span>▲ {serverStats ? formatBytes(serverStats.resources.network_tx_bytes) : "0B"}</span>
                          <span>▼ {serverStats ? formatBytes(serverStats.resources.network_rx_bytes) : "0B"}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* BOTTOM WORKSPACE TABS */}
                  <div className="bg-[#0b0e1a]/80 backdrop-blur-md border border-[#1b253f] rounded-xl shadow-xl flex flex-col min-h-[460px]">
                    <div className="flex border-b border-[#1b253f]/80 px-4 bg-[#0d1222]/30 rounded-t-xl overflow-x-auto gap-1 pt-1">
                      {(["console", "files", "databases", "backups", "blueprint"] as ActiveTab[]).map((tab) => (
                        <button
                          id={`tab-header-${tab}`}
                          key={tab}
                          onClick={() => setActiveTab(tab)}
                          className={`px-4.5 py-3 text-xs font-semibold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
                            activeTab === tab
                              ? "border-indigo-500 text-indigo-400 bg-[#070913]/40"
                              : "border-transparent text-slate-400 hover:text-indigo-200 hover:bg-[#12182d]/25"
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            {tab === "console" && <Terminal className="h-3.5 w-3.5" />}
                            {tab === "files" && <FolderOpen className="h-3.5 w-3.5" />}
                            {tab === "databases" && <Database className="h-3.5 w-3.5" />}
                            {tab === "backups" && <HardDrive className="h-3.5 w-3.5" />}
                            {tab === "blueprint" && <Layers className="h-3.5 w-3.5 text-indigo-400" />}
                            {tab}
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="p-5 flex-1 flex flex-col">
                      
                      {/* TABS 1: CONSOLE OUT */}
                      {activeTab === "console" && (
                        <div className="flex-1 flex flex-col gap-4 animate-fade-in z-10 relative">
                          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 flex-1">
                            
                            <div className="xl:col-span-2 flex flex-col bg-[#05070c] text-slate-100 rounded-xl p-4 font-mono text-[11px] h-[320px] md:h-[400px] shadow-xl select-text border border-[#1b253f]">
                              <div className="flex items-center justify-between pb-2 border-b border-[#161f36] mb-3 text-[10px] text-indigo-300 uppercase tracking-widest font-sans font-semibold">
                                <span className="flex items-center gap-1.5 pt-0.5">
                                  <Terminal className="h-3 w-3 text-indigo-400" />
                                  Live Terminal Node Console (Real WebSocket)
                                </span>
                                <span className="flex items-center gap-1 font-mono text-[9px] text-[#4f5d88]">
                                  buffer state: active
                                </span>
                              </div>

                              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 bg-transparent max-h-[240px] md:max-h-[300px]">
                                {logs.map((log) => (
                                  <div 
                                    key={log.id} 
                                    className={`leading-relaxed break-all ${
                                      log.type === "error" ? "text-rose-400" :
                                      log.type === "success" ? "text-emerald-400 font-semibold" :
                                      log.type === "info" ? "text-sky-400" :
                                      log.type === "input" ? "text-indigo-300 font-semibold" : "text-slate-300"
                                    }`}
                                  >
                                    <span className="text-[#3c4a6e] font-sans mr-2 text-[9px]">{log.time}</span>
                                    {log.type === "input" ? "❯ " : ""}
                                    {log.text}
                                  </div>
                                ))}
                                <div ref={consoleBottomRef} />
                              </div>

                              <form onSubmit={sendConsoleCommand} className="mt-3 flex gap-2 border-t border-[#161f36] pt-3">
                                <span className="text-indigo-400 self-center text-sm font-bold pl-0.5">❯</span>
                                <input
                                  id="console-input-line"
                                  type="text"
                                  placeholder="Type wings RCON command and press enter..."
                                  value={consoleInput}
                                  onChange={(e) => setConsoleInput(e.target.value)}
                                  className="flex-1 bg-transparent border-none outline-none focus:outline-none focus:ring-0 text-slate-100 py-1 font-mono text-xs placeholder-slate-600"
                                />
                                <button
                                  id="send-cmd-btn"
                                  type="submit"
                                  className="bg-[#12182c] hover:bg-indigo-600 hover:text-white text-indigo-300 border border-[#212d4d] p-1.5 rounded-lg transition-all cursor-pointer"
                                >
                                  <CornerDownLeft className="h-4 w-4" />
                                </button>
                              </form>
                            </div>

                            {/* Gemini AI sidebar */}
                            <div className="xl:col-span-1 bg-[#0c1020]/95 border border-[#1b253f] rounded-xl p-4 flex flex-col justify-between h-[320px] md:h-[400px] shadow-xl font-sans relative overflow-hidden">
                              <div className="flex flex-col flex-1">
                                <div className="flex items-center justify-between pb-2 border-b border-[#1b253f]/80 mb-3">
                                  <h4 className="font-display font-medium text-xs text-indigo-200 uppercase tracking-widest flex items-center gap-1.5 leading-none">
                                    <Sparkles className="h-4 w-4 text-indigo-400" />
                                    Troubleshooting Advisor
                                  </h4>
                                  <span className="text-[9px] bg-indigo-950/60 text-indigo-300 ring-1 ring-indigo-500/30 px-2 py-0.5 font-bold rounded-full">Gemini Advanced</span>
                                </div>
                                
                                <div className="overflow-y-auto text-xs text-slate-300 leading-relaxed max-h-[220px] md:max-h-[280px] pr-1 space-y-2 prose prose-invert">
                                  {analyzing ? (
                                    <div className="py-12 text-center text-indigo-300 flex flex-col items-center gap-2">
                                      <RefreshCw className="h-5 w-5 text-indigo-400 animate-spin" />
                                      Evaluating node outputs with Gemini...
                                    </div>
                                  ) : aiAnalysis ? (
                                    <div className="markdown-body whitespace-pre-wrap font-sans text-slate-300 antialiased">
                                      {aiAnalysis}
                                    </div>
                                  ) : (
                                    <div className="text-slate-500 pt-6 text-center italic flex flex-col items-center">
                                      <Terminal className="h-8 w-8 text-indigo-500/40 stroke-1 mb-2" />
                                      Process crashed?
                                      <span className="text-[10px] block font-sans mt-1.5 not-italic text-slate-600">Press the diagnostics trigger below to generate custom Gemini solutions for system logs.</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <button
                                id="ai-diagnose-btn"
                                onClick={triggerAiTroubleshoot}
                                disabled={logs.length === 0 || analyzing}
                                className="w-full flex items-center justify-center gap-2 py-2.5 bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 active:from-indigo-700 active:to-indigo-600 disabled:bg-[#121625] disabled:from-transparent disabled:to-transparent disabled:text-slate-600 disabled:border-[#1e2946] text-white font-bold text-xs rounded-lg transition-all shadow-[0_0_15px_rgba(99,102,241,0.25)] hover:shadow-[0_0_20px_rgba(99,102,241,0.4)] cursor-pointer mt-2"
                              >
                                <Sparkles className="h-4 w-4 shrink-0" />
                                Run Gemini Diagnostics
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* TABS 2: INTERACTIVE DIRECTORY FILE SYSTEM */}
                      {activeTab === "files" && (
                        <div className="flex-1 flex flex-col gap-4 animate-fade-in font-sans">
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
                            <div className="flex items-center gap-1.5 text-xs text-slate-600 font-mono overflow-x-auto py-1">
                              <span className="text-indigo-600 hover:underline cursor-pointer" onClick={() => fetchFiles("/")}>root</span>
                              
                              {currentPath !== "/" && currentPath.split("/").filter(Boolean).map((part, index, arr) => {
                                const assembledPath = "/" + arr.slice(0, index + 1).join("/");
                                return (
                                  <React.Fragment key={index}>
                                    <span className="text-slate-300">/</span>
                                    <span 
                                      className="hover:underline cursor-pointer text-slate-850 font-semibold"
                                      onClick={() => fetchFiles(assembledPath)}
                                    >
                                      {part}
                                    </span>
                                  </React.Fragment>
                                );
                              })}
                            </div>

                            <div className="flex items-center gap-2">
                              {currentPath !== "/" && (
                                <button
                                  onClick={navigateBack}
                                  className="flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 rounded text-xs font-semibold text-slate-700 cursor-pointer"
                                >
                                  <Undo2 className="h-3.5 w-3.5" />
                                  Back
                                </button>
                              )}
                              <button
                                id="show-new-folder-modal"
                                onClick={() => setShowNewDirModal(true)}
                                className="flex items-center gap-1 px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-semibold cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                New Folder
                              </button>
                            </div>
                          </div>

                          {fileError && (
                            <div className="p-3 bg-rose-50 border border-rose-100 text-rose-700 rounded-lg text-xs flex items-center gap-2 select-text">
                              <AlertCircle className="h-4 w-4" />
                              {fileError}
                            </div>
                          )}

                          {editingPath ? (
                            <div id="inline-file-editor" className="flex-1 flex flex-col bg-slate-900 border border-slate-800 rounded-lg p-4 text-slate-100 font-sans shadow-md animate-fade-in min-h-[340px]">
                              <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-3 text-xs">
                                <span className="flex items-center gap-1.5 font-mono text-slate-300 font-semibold truncate select-all">
                                  <FileCode className="h-4 w-4 text-amber-400 shrink-0" />
                                  {editingPath}
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    id="close-editor-btn"
                                    onClick={() => setEditingPath(null)}
                                    className="px-2.5 py-1 text-slate-400 hover:text-slate-100 hover:bg-slate-805 rounded text-xs cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    id="save-editor-btn"
                                    disabled={savingFile}
                                    onClick={saveEditedFile}
                                    className="flex items-center gap-1.5 px-4.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-xs font-bold cursor-pointer"
                                  >
                                    {savingFile ? <RefreshCw className="h-3 w-3 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                    Save Changes
                                  </button>
                                </div>
                              </div>

                              <textarea
                                id="editor-textarea-field"
                                value={editingContent}
                                onChange={(e) => setEditingContent(e.target.value)}
                                className="flex-1 w-full bg-slate-905 border border-slate-800 rounded p-3 font-mono text-xs text-slate-100 h-[260px] md:h-[320px] focus:outline-none focus:border-indigo-500 outline-none"
                                placeholder="// Write code or configurations..."
                              />
                            </div>
                          ) : (
                            <>
                              <div className="border border-slate-200 rounded-lg flex-1 overflow-x-auto min-h-[220px]">
                                <table className="w-full text-left border-collapse min-w-[500px]">
                                  <thead>
                                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-400 font-sans text-[10px] font-bold uppercase tracking-wider select-none">
                                      <th className="py-2.5 px-4">File Name</th>
                                      <th className="py-2.5 px-4">Size</th>
                                      <th className="py-2.5 px-4">Permissions</th>
                                      <th className="py-2.5 px-4 text-right pr-6">Actions</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 text-xs text-slate-705">
                                    {loadingFiles ? (
                                      <tr>
                                        <td colSpan={4} className="py-12 text-center text-slate-400">
                                          <RefreshCw className="h-5 w-5 mx-auto text-indigo-500 animate-spin mb-1" />
                                          Accessing live node files...
                                        </td>
                                      </tr>
                                    ) : files.length === 0 ? (
                                      <tr>
                                        <td colSpan={4} className="py-12 text-center text-slate-400 italic">
                                          This server directory path is empty.
                                        </td>
                                      </tr>
                                    ) : (
                                      files.map((file) => (
                                        <tr key={file.name} className="hover:bg-slate-50 transition-colors">
                                          <td className="py-2 px-4 font-medium max-w-[280px]">
                                            {!file.is_file ? (
                                              <button
                                                id={`open-dir-${file.name}`}
                                                onClick={() => navigateToDirectory(file.name)}
                                                className="flex items-center gap-2 text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer text-left truncate"
                                              >
                                                <FolderOpen className="h-4 w-4 text-amber-500 shrink-0" />
                                                {file.name}
                                              </button>
                                            ) : (
                                              <span className="flex items-center gap-2 text-slate-800 truncate">
                                                <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                                                {file.name}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-4 font-mono text-[11px] text-slate-500">
                                            {file.is_file ? formatBytes(file.size) : "-"}
                                          </td>
                                          <td className="py-2 px-4 font-mono text-[11px] text-slate-400">
                                            {file.mode || "drwxrwxrwx"}
                                          </td>
                                          <td className="py-2 px-4 text-right pr-6">
                                            <div className="flex items-center justify-end gap-1.5">
                                              {file.is_file && file.is_editable !== false && (
                                                <button
                                                  id={`edit-file-${file.name}`}
                                                  onClick={() => openFileInEditor(file)}
                                                  className="p-1 text-slate-500 hover:text-slate-850 hover:bg-slate-100 rounded cursor-pointer font-semibold px-2 border border-slate-200"
                                                >
                                                  Edit
                                                </button>
                                              )}
                                              <button
                                                id={`delete-file-${file.name}`}
                                                onClick={() => deleteFileOrFolder(file)}
                                                className="p-1 hover:bg-red-50 text-rose-500 rounded cursor-pointer"
                                                title="Delete item"
                                              >
                                                <Trash2 className="h-4 w-4" />
                                              </button>
                                            </div>
                                          </td>
                                        </tr>
                                      ))
                                    )}
                                  </tbody>
                                </table>
                              </div>
                            </>
                          )}

                          {showNewDirModal && (
                            <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
                              <form onSubmit={createNewDirectorySubmit} className="bg-white border border-slate-200 rounded-xl p-5 shadow-2xl max-w-sm w-full space-y-4 animate-scale-up">
                                <h4 className="font-display font-semibold text-slate-950 text-sm">Create New Folder</h4>
                                <input
                                  id="new-folder-name"
                                  type="text"
                                  required
                                  placeholder="Folder name (e.g. plugins)"
                                  value={newDirName}
                                  onChange={(e) => setNewDirName(e.target.value)}
                                  className="w-full px-3 py-1.5 border border-slate-205 rounded-lg text-xs text-slate-800"
                                />
                                <div className="flex justify-end gap-2 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => { setShowNewDirModal(false); setNewDirName(""); }}
                                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="submit"
                                    className="px-4.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-semibold cursor-pointer"
                                  >
                                    Create
                                  </button>
                                </div>
                              </form>
                            </div>
                          )}
                        </div>
                      )}

                      {/* TABS 3: DATABASES */}
                      {activeTab === "databases" && (
                        <div className="flex-1 flex flex-col gap-6 animate-fade-in font-sans">
                          <form onSubmit={handleCreateDatabaseSubmit} className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-end gap-4">
                            <div className="flex-1 space-y-1.5">
                              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider">Database Node Name</label>
                              <input
                                id="db-name-input"
                                type="text"
                                required
                                placeholder="e.g. survival_db"
                                value={newDbName}
                                onChange={(e) => setNewDbName(e.target.value)}
                                className="block w-full px-3 py-1.5 bg-white border border-slate-250 rounded-lg text-xs text-slate-800"
                              />
                            </div>
                            <button
                              id="create-db-submit"
                              type="submit"
                              disabled={creatingDatabase}
                              className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg shadow-sm cursor-pointer whitespace-nowrap"
                            >
                              {creatingDatabase ? "Provisioning..." : "Provision Database"}
                            </button>
                          </form>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {loadingDatabases ? (
                              <div className="col-span-2 py-12 text-center text-slate-400">
                                <RefreshCw className="h-5 w-5 mx-auto text-indigo-505 animate-spin mb-1" />
                                Synchronizing panel databases...
                              </div>
                            ) : databases.length === 0 ? (
                              <div className="col-span-2 py-12 text-center text-slate-450 italic border border-dashed rounded-xl border-slate-200">
                                No databases allocated to this host. Provision one above.
                              </div>
                            ) : (
                              databases.map((db) => {
                                const showPass = !!visiblePasswords[db.id];
                                const passVal = db.relationships?.password?.attributes?.password || "••••••••";
                                
                                return (
                                  <div key={db.id} className="bg-white border border-slate-200 rounded-xl p-4.5 shadow-sm space-y-3.5 relative">
                                    <div className="flex items-start justify-between pb-2 border-b border-slate-100">
                                      <div>
                                        <h5 className="font-semibold text-indigo-600 text-xs tracking-tight">{db.name}</h5>
                                        <span className="text-[10px] text-slate-500 font-mono">Host: {db.host.address}:{db.host.port}</span>
                                      </div>
                                      <Database className="h-4.5 w-4.5 text-slate-400" />
                                    </div>

                                    <div className="grid grid-cols-2 gap-x-2 gap-y-3.5 text-[11px] font-mono select-all">
                                      <div>
                                        <span className="text-slate-400 block text-[9px] uppercase font-sans font-bold select-none mb-0.5">Database User</span>
                                        <span className="text-slate-800 font-semibold">{db.username}</span>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block text-[9px] uppercase font-sans font-bold select-none mb-0.5">Connections</span>
                                        <span className="text-slate-800">{db.connections_from}</span>
                                      </div>
                                    </div>

                                    <div className="border-t border-slate-100 pt-3 flex items-center justify-between gap-2.5">
                                      <div className="flex-1 overflow-hidden">
                                        <span className="text-slate-400 block text-[9px] uppercase font-sans font-bold select-none mb-0.5">Secure Password</span>
                                        <span className="text-slate-800 font-mono text-[11px] break-all block truncate pr-1">
                                          {passVal}
                                        </span>
                                      </div>
                                      {db.relationships?.password?.attributes?.password && (
                                        <button
                                          type="button"
                                          onClick={() => togglePasswordVisibility(db.id)}
                                          className="p-1 px-2 border border-slate-200 rounded text-[10px] hover:bg-slate-50 text-slate-600 font-medium cursor-pointer"
                                        >
                                          {showPass ? "Hide" : "Show"}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}

                      {/* TABS 4: BACKUPS */}
                      {activeTab === "backups" && (
                        <div className="flex-1 flex flex-col gap-5 animate-fade-in font-sans">
                          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                            <div>
                              <h4 className="font-display font-semibold text-sm text-slate-900 tracking-tight">Active Backups Archive</h4>
                              <p className="text-[10px] text-slate-500">Backups are saved on local machine disk spaces.</p>
                            </div>
                            <button
                              id="start-backup-btn"
                              disabled={creatingBackup}
                              onClick={startInstantBackup}
                              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 shadow-sm"
                            >
                              {creatingBackup ? <RefreshCw className="h-3 w-3 animate-spin" /> : <HardDrive className="h-3.5 w-3.5" />}
                              Trigger Backup Now
                            </button>
                          </div>

                          <div className="space-y-3">
                            {loadingBackups ? (
                              <div className="py-12 text-center text-slate-400">
                                <RefreshCw className="h-5 w-5 mx-auto text-indigo-500 animate-spin mb-1" />
                                Accessing live backup schedules...
                              </div>
                            ) : backups.length === 0 ? (
                              <div className="py-12 text-center text-slate-400 italic border border-dashed rounded-xl border-slate-200">
                                No backups archived. Click the button above to generate a new live backup.
                              </div>
                            ) : (
                              backups.map((bak) => (
                                <div key={bak.uuid} className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                                  <div className="space-y-1">
                                    <h5 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                                      {bak.name}
                                      {bak.is_locked && (
                                        <span className="bg-indigo-100 text-indigo-700 border border-indigo-200 px-1.5 py-0.2 rounded text-[9px] font-bold">LOCKED</span>
                                      )}
                                    </h5>
                                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-500 font-mono select-all">
                                      <span>Size: {formatBytes(bak.bytes)}</span>
                                      <span>Checksum: {bak.checksum ? bak.checksum.substring(0, 20) + "..." : "N/A"}</span>
                                      <span>Date: {new Date(bak.created_at).toLocaleDateString()}</span>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      onClick={() => toggleLockOnBackup(bak.uuid)}
                                      className="px-3 py-1 bg-white hover:bg-slate-100 border border-slate-205 rounded text-xs text-slate-700 flex items-center gap-1 cursor-pointer font-semibold"
                                    >
                                      {bak.is_locked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                                      {bak.is_locked ? "Unlock" : "Lock"}
                                    </button>
                                  </div>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      {/* TABS 5: BLUEPRINT */}
                      {activeTab === "blueprint" && (
                        <BlueprintWizard panelUrl={panelConfig.url} />
                      )}

                    </div>
                  </div>

                </div>
              )}

            </section>
          </>
        )}

      </main>
    </div>
  );
}
