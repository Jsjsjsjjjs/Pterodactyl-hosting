import { PanelConfig, PterodactylServerList, ServerStats, FileItem, DatabaseAttributes, BackupAttributes, PterodactylServer } from "./types";

// Local storage keys
const CONFIG_KEY = "pterodactyl_controller_config";

export function sanitizeUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  let trimmed = rawUrl.trim();
  
  // If user copied a server page url, like:
  // https://paid.oryzen.in/server/0db77bfd
  // We want to extract "https://paid.oryzen.in"
  try {
    const urlObj = new URL(trimmed);
    return `${urlObj.protocol}//${urlObj.host}`;
  } catch {
    // If URL parsing fails, standard string cleanups
    const serverIdx = trimmed.indexOf("/server/");
    if (serverIdx !== -1) {
      trimmed = trimmed.substring(0, serverIdx);
    }
    return trimmed;
  }
}

export function loadConfig(): PanelConfig {
  const saved = localStorage.getItem(CONFIG_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return {
        url: sanitizeUrl(parsed.url || ""),
        apiKey: parsed.apiKey || "",
        serverId: parsed.serverId || ""
      };
    } catch {
      // Return default if parsing fails
    }
  }
  return {
    url: "",
    apiKey: "",
    serverId: ""
  };
}

export function saveConfig(config: PanelConfig) {
  const cleanedUrl = sanitizeUrl(config.url);
  localStorage.setItem(CONFIG_KEY, JSON.stringify({
    url: cleanedUrl,
    apiKey: config.apiKey,
    serverId: config.serverId || ""
  }));
}

// Proxy request helper
async function makeProxyRequest(config: PanelConfig, subpath: string, options: RequestInit = {}) {
  const cleanUrl = sanitizeUrl(config.url);
  if (!cleanUrl || !config.apiKey) {
    throw new Error("Pterodactyl credentials are not configured. Please set them in Config.");
  }

  // Ensure the subpath is clean
  const cleanSubpath = subpath.startsWith("/") ? subpath : "/" + subpath;
  const url = `/api/pterodactyl${cleanSubpath}`;
  
  const headers = new Headers(options.headers || {});
  headers.set("x-pterodactyl-url", cleanUrl);
  headers.set("x-pterodactyl-key", config.apiKey);

  const finalOptions: RequestInit = {
    ...options,
    headers
  };

  const response = await fetch(url, finalOptions);
  
  if (!response.ok) {
    let errorMessage = `API Error: Status ${response.status}`;
    try {
      const errJson = await response.json();
      if (errJson.errors && errJson.errors[0]) {
        errorMessage = errJson.errors[0].detail || errJson.errors[0].code || errorMessage;
      } else if (errJson.message) {
        errorMessage = errJson.message;
      }
    } catch {
      // fallback
    }
    throw new Error(errorMessage);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return await response.json();
  }
  return await response.text();
}

export const PterodactylClient = {
  // Fetch servers list
  getServers: async (config: PanelConfig): Promise<PterodactylServerList> => {
    return await makeProxyRequest(config, "/");
  },

  // Fetch individual server metadata
  getServer: async (config: PanelConfig, serverUuid: string): Promise<PterodactylServer> => {
    return await makeProxyRequest(config, `/servers/${serverUuid}`);
  },

  // Fetch individual resource details
  getServerResources: async (config: PanelConfig, serverUuid: string, status?: "running" | "offline" | "starting" | "stopping", seed = 0): Promise<ServerStats> => {
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/resources`);
    return {
      current_state: res.attributes.current_state,
      is_suspended: res.attributes.is_suspended,
      resources: res.attributes.resources
    };
  },

  // Send power commands (start, stop, restart, kill)
  sendPowerAction: async (config: PanelConfig, serverUuid: string, signal: "start" | "stop" | "restart" | "kill"): Promise<void> => {
    await makeProxyRequest(config, `/servers/${serverUuid}/power`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ signal })
    });
  },

  // Send interactive RCON or control commands
  sendCommand: async (config: PanelConfig, serverUuid: string, command: string): Promise<string> => {
    await makeProxyRequest(config, `/servers/${serverUuid}/command`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command })
    });
    return "Command executed.";
  },

  // File Manager: List
  listFiles: async (config: PanelConfig, serverUuid: string, directory = "/"): Promise<FileItem[]> => {
    const encodedDir = encodeURIComponent(directory);
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/files/list?directory=${encodedDir}`);
    return (res.data || []).map((item: any) => item.attributes);
  },

  // File Manager: Read file content
  getFileContent: async (config: PanelConfig, serverUuid: string, filePath: string): Promise<string> => {
    const encodedFile = encodeURIComponent(filePath);
    return await makeProxyRequest(config, `/servers/${serverUuid}/files/contents?file=${encodedFile}`);
  },

  // File Manager: Write file content
  writeFileContent: async (config: PanelConfig, serverUuid: string, filePath: string, content: string): Promise<void> => {
    const encodedFile = encodeURIComponent(filePath);
    await makeProxyRequest(config, `/servers/${serverUuid}/files/write?file=${encodedFile}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: content
    });
  },

  // File Manager: Create Folder
  createFolder: async (config: PanelConfig, serverUuid: string, rootDir: string, name: string): Promise<void> => {
    await makeProxyRequest(config, `/servers/${serverUuid}/files/create-folder`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ root: rootDir, name })
    });
  },

  // File Manager: Delete File or Folder
  deleteItem: async (config: PanelConfig, serverUuid: string, rootDir: string, name: string, isFile: boolean): Promise<void> => {
    await makeProxyRequest(config, `/servers/${serverUuid}/files/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ root: rootDir, files: [name] })
    });
  },

  // Databases: List
  getDatabases: async (config: PanelConfig, serverUuid: string): Promise<DatabaseAttributes[]> => {
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/databases?include=password`);
    return (res.data || []).map((item: any) => item.attributes);
  },

  // Databases: Create database
  createDatabase: async (config: PanelConfig, serverUuid: string, databaseName: string, connectionsFrom = "%"): Promise<DatabaseAttributes> => {
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/databases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ database: databaseName, remote: connectionsFrom })
    });
    return res.attributes;
  },

  // Backups: List
  getBackups: async (config: PanelConfig, serverUuid: string): Promise<BackupAttributes[]> => {
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/backups`);
    return (res.data || []).map((item: any) => item.attributes);
  },

  // Backups: Create new backup
  createBackup: async (config: PanelConfig, serverUuid: string, name: string): Promise<BackupAttributes> => {
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/backups`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
    return res.attributes;
  },

  // Backups: Toggle lock state
  toggleBackupLock: async (config: PanelConfig, serverUuid: string, backupUuid: string): Promise<void> => {
    await makeProxyRequest(config, `/servers/${serverUuid}/backups/${backupUuid}/lock`, {
      method: "POST"
    });
  },

  // WebSocket: Fetch single-use token and daemon socket url
  getWebsocketCredentials: async (config: PanelConfig, serverUuid: string): Promise<{ token: string; socket: string }> => {
    const res = await makeProxyRequest(config, `/servers/${serverUuid}/websocket`);
    return res.data;
  }
};
