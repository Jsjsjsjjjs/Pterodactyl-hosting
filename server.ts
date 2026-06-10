import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lazy initialize Gemini client to prevent crash if key is loaded later
let aiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  if (!aiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (key && key !== "MY_GEMINI_API_KEY" && key.trim() !== "") {
      aiClient = new GoogleGenAI({
        apiKey: key,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          }
        }
      });
    }
  }
  return aiClient;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Support JSON and text bodies (vital for file management operations)
  app.use(express.json({ limit: "50mb" }));
  app.use(express.text({ limit: "50mb", type: ["text/*", "application/octet-stream"] }));

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // AI Troubleshooter API route
  app.post("/api/troubleshoot", async (req, res) => {
    const { logs, serverContext } = req.body;
    
    if (!logs) {
      return res.status(400).json({ error: "Missing logs data to analyze." });
    }

    const client = getGeminiClient();
    if (!client) {
      // Expert fallback report
      const fallbackReport = `### 📋 Offline Expert Diagnostics System
We detected a possible issue in your server container. Since the Gemini API Key is loading or missing:
1. **Accept EULA**: Minecraft servers require \`eula.txt\` containing \`eula=true\` to run.
2. **Port Binding Conflict**: Check if another server is already bound with the target port.
3. **Out of Memory limit**: Node or Java containers may crash with exit status 137 if allocations are exceeded. Increase the memory limit of your server configuration or optimize resource bounds.`;
      return res.json({ analysis: fallbackReport });
    }

    try {
      const response = await client.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `You are an expert Systems Architect & Pterodactyl Panel Systems Engineer.
A user has experienced an error or warning on their server of type "${serverContext || "Minecraft/Node.js Workspace"}".
Provide a highly specialized, concise, and structured troubleshooting report explaining:
- What exactly cause this warning/error sequence.
- Step-by-step instructions on how to solve it immediately (e.g. edit server.properties, change package.json commands, adjust limits, or modify folder systems).
- Keep recommendations friendly, professional, extremely logical, and formatted in clear markdown list bullets.

Logs gathered:
${logs}`,
      });

      return res.json({ analysis: response.text || "No diagnostics generated. Server looks stable!" });
    } catch (err: any) {
      return res.status(500).json({ 
        error: "AI Diagnostics Fault", 
        message: "Failed to communicate with Gemini API backend.", 
        details: err.message 
      });
    }
  });

  // Dynamic Pterodactyl API proxy to seamlessly bypass CORS
  app.all("/api/pterodactyl/*", async (req, res) => {
    const pterodactylUrl = req.headers["x-pterodactyl-url"] as string;
    const pterodactylKey = req.headers["x-pterodactyl-key"] as string;

    if (!pterodactylUrl || !pterodactylKey) {
      return res.status(400).json({
        error: "Missing credentials",
        message: "Please provide both Pterodactyl URL and Client API Key in configuration settings."
      });
    }

    // Extract subpath from the request
    // e.g. /api/pterodactyl/servers/123/resources -> /servers/123/resources
    const subPath = req.params[0] || req.path.replace(/^\/api\/pterodactyl/, "");
    
    // Clean trailing slash and path components (e.g. /server/...) from panel URL
    let cleanBaseUrl = pterodactylUrl.trim();
    try {
      const urlObj = new URL(cleanBaseUrl);
      cleanBaseUrl = `${urlObj.protocol}//${urlObj.host}`;
    } catch {
      const serverIdx = cleanBaseUrl.indexOf("/server/");
      if (serverIdx !== -1) {
        cleanBaseUrl = cleanBaseUrl.substring(0, serverIdx);
      }
    }
    cleanBaseUrl = cleanBaseUrl.replace(/\/+$/, "");

    const targetUrl = `${cleanBaseUrl}/api/client${subPath.startsWith("/") ? subPath : "/" + subPath}`;

    // Transfer query parameters
    const queryParams = new URLSearchParams(req.query as any).toString();
    const finalUrl = queryParams ? `${targetUrl}?${queryParams}` : targetUrl;

    try {
      const headers: HeadersInit = {
        "Authorization": `Bearer ${pterodactylKey}`,
        "Accept": "application/json",
      };

      // Set content-type appropriately
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (req.is("json")) {
          headers["Content-Type"] = "application/json";
        } else if (req.headers["content-type"]) {
          headers["Content-Type"] = req.headers["content-type"];
        } else {
          headers["Content-Type"] = "application/json"; // default
        }
      }

      const fetchOptions: RequestInit = {
        method: req.method,
        headers,
      };

      // Assemble req.body for forward
      if (req.method !== "GET" && req.method !== "HEAD") {
        if (typeof req.body === "string" || Buffer.isBuffer(req.body)) {
          fetchOptions.body = req.body;
        } else if (req.body && Object.keys(req.body).length > 0) {
          fetchOptions.body = JSON.stringify(req.body);
        }
      }

      const response = await fetch(finalUrl, fetchOptions);

      // Mirror response headers and status
      const contentType = response.headers.get("content-type") || "";
      res.status(response.status);

      if (contentType.includes("application/json")) {
        const json = await response.json();
        return res.json(json);
      } else {
        const text = await response.text();
        return res.send(text);
      }
    } catch (error: any) {
      console.error("[Pterodactyl Proxy Error]:", error);
      return res.status(502).json({
        error: "Bad Gateway",
        message: "Failed to communicate with your Pterodactyl Panel. Ensure the Panel URL is correct and public.",
        details: error.message
      });
    }
  });

  // Integrate Vite Dev Server for high productivity
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Bind to port 3000 and 0.0.0.0
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server launched successfully. Listening at http://0.0.0.0:${PORT}`);
  });
}

startServer();
