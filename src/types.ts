export interface ServerAttributes {
  uuid: string;
  identifier: string;
  name: string;
  node: string;
  description: string;
  is_suspended: boolean;
  status?: "running" | "offline" | "starting" | "stopping";
  limits: {
    memory: number; // MB (0 is unlimited)
    swap: number;
    disk: number; // MB
    io: number;
    cpu: number; // %
  };
  feature_limits: {
    databases: number;
    allocations: number;
    backups: number;
  };
  relationships?: {
    allocations?: {
      data: Array<{
        attributes: {
          id: number;
          ip: string;
          ip_alias: string | null;
          port: number;
          notes: string | null;
          is_default: boolean;
        };
      }>;
    };
  };
}

export interface PterodactylServer {
  object: "server";
  attributes: ServerAttributes;
}

export interface PterodactylServerList {
  object: "list";
  data: PterodactylServer[];
  meta: {
    pagination: {
      total: number;
      count: number;
      per_page: number;
      current_page: number;
      total_pages: number;
    };
  };
}

export interface ServerStats {
  current_state: "running" | "offline" | "starting" | "stopping";
  is_suspended: boolean;
  resources: {
    memory_bytes: number;
    cpu_absolute: number;
    disk_bytes: number;
    network_rx_bytes: number;
    network_tx_bytes: number;
    uptime?: number;
  };
}

export interface PanelConfig {
  url: string;
  apiKey: string;
  serverId?: string;
}

export interface FileItem {
  name: string;
  mode: string;
  size: number;
  is_file: boolean;
  is_symlink: boolean;
  is_editable: boolean;
  mimetype: string;
  created_at: string;
  modified_at: string;
}

export interface PterodactylFileResponse {
  object: "list";
  data: Array<{
    object: "file_object";
    attributes: FileItem;
  }>;
}

export interface DatabaseAttributes {
  id: string;
  name: string;
  username: string;
  connections_from: string;
  max_connections: number;
  host: {
    address: string;
    port: number;
  };
  relationships?: {
    password?: {
      attributes: {
        password: string;
      };
    };
  };
}

export interface PterodactylDatabase {
  object: "server_database";
  attributes: DatabaseAttributes;
}

export interface BackupAttributes {
  uuid: string;
  name: string;
  checksum: string | null;
  bytes: number;
  is_successful: boolean;
  is_locked: boolean;
  created_at: string;
  completed_at: string | null;
}

export interface PterodactylBackup {
  object: "backup";
  attributes: BackupAttributes;
}

export interface LogLine {
  id: string;
  time: string;
  text: string;
  type: "info" | "success" | "error" | "output" | "input";
}

export type ActiveTab = "console" | "files" | "databases" | "backups" | "blueprint";
