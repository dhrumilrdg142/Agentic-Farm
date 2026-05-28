import http from "node:http";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const execFileAsync = promisify(execFile);
const localRequire = createRequire(import.meta.url);
const root = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(root, "public");
const workflowDir = fileURLToPath(new URL("../../workflows/", import.meta.url));
const n8nDatabasePath = fileURLToPath(new URL("../../data/.n8n/database.sqlite", import.meta.url));
const port = Number(process.env.PORT || 5175);

function loadSqlite3() {
  const candidates = [
    "sqlite3",
    process.env.N8N_SQLITE3_MODULE,
    process.env.APPDATA ? join(process.env.APPDATA, "npm", "node_modules", "n8n", "node_modules", "sqlite3") : null,
    process.env.HOME ? join(process.env.HOME, ".npm-global", "lib", "node_modules", "n8n", "node_modules", "sqlite3") : null
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      return localRequire(candidate);
    } catch {
      // Try the next known location.
    }
  }

  throw new Error("sqlite3 module was not found. Use the n8n API key path or set N8N_SQLITE3_MODULE.");
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

const providers = {
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini"
  },
  grok: {
    baseUrl: "https://api.x.ai/v1",
    model: "grok-4.3"
  },
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile"
  },
  custom: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4.1-mini"
  }
};

function sendJson(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  if (!body.trim()) return {};
  return JSON.parse(body);
}

function extractJson(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) return JSON.parse(trimmed);
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return JSON.parse(fenced[1]);
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
  throw new Error("The LLM did not return JSON.");
}

function slug(value) {
  return String(value || "workflow")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "workflow";
}

function nodeId(index) {
  return `node-${String(index + 1).padStart(2, "0")}`;
}

function normalizeWorkflow(input, prompt) {
  const workflow = input?.workflow || input || {};
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  if (!nodes.length) throw new Error("Generated workflow has no nodes.");

  const idByOldKey = new Map();
  const cleanNodes = nodes.map((node, index) => {
    const id = node.id || node.name || nodeId(index);
    const name = node.name || `Step ${index + 1}`;
    idByOldKey.set(id, name);
    idByOldKey.set(name, name);
    return {
      parameters: node.parameters && typeof node.parameters === "object" ? node.parameters : {},
      id: nodeId(index),
      name,
      type: node.type || "n8n-nodes-base.noOp",
      typeVersion: Number(node.typeVersion || 1),
      position: Array.isArray(node.position) ? node.position : [260 + index * 260, 260]
    };
  });

  const cleanConnections = {};
  const sourceConnections = workflow.connections && typeof workflow.connections === "object"
    ? workflow.connections
    : {};

  for (const [source, outputs] of Object.entries(sourceConnections)) {
    const sourceName = idByOldKey.get(source) || source;
    if (!cleanNodes.some((node) => node.name === sourceName)) continue;

    cleanConnections[sourceName] = { main: [] };
    const mainOutputs = Array.isArray(outputs?.main) ? outputs.main : [];
    cleanConnections[sourceName].main = mainOutputs.map((group) => {
      const items = Array.isArray(group) ? group : [];
      return items
        .map((item) => {
          const targetName = idByOldKey.get(item.node) || item.node;
          if (!cleanNodes.some((node) => node.name === targetName)) return null;
          return {
            node: targetName,
            type: item.type || "main",
            index: Number.isInteger(item.index) ? item.index : 0
          };
        })
        .filter(Boolean);
    });
  }

  return {
    name: workflow.name || `AI - ${slug(prompt).replace(/-/g, " ")}`,
    nodes: cleanNodes,
    connections: cleanConnections,
    settings: workflow.settings || {},
    staticData: workflow.staticData || null,
    active: false,
    tags: Array.isArray(workflow.tags) ? workflow.tags : []
  };
}

function hasConnection(workflow) {
  return Object.values(workflow.connections || {}).some((output) => {
    return Array.isArray(output?.main) && output.main.some((group) => Array.isArray(group) && group.length > 0);
  });
}

function connectSequentially(nodes) {
  const connections = {};
  for (let index = 0; index < nodes.length - 1; index += 1) {
    connections[nodes[index].name] = {
      main: [[{ node: nodes[index + 1].name, type: "main", index: 0 }]]
    };
  }
  return connections;
}

function validateWorkflow(workflow) {
  const issues = [];
  const nodeNames = new Set((workflow.nodes || []).map((node) => node.name));

  if (!workflow?.name) issues.push("Workflow name is missing.");
  if (!Array.isArray(workflow?.nodes) || workflow.nodes.length === 0) issues.push("Workflow needs at least one node.");

  for (const node of workflow.nodes || []) {
    if (!node.name) issues.push("A node is missing a name.");
    if (!node.type) issues.push(`${node.name || "A node"} is missing node type.`);
    if (!Array.isArray(node.position)) issues.push(`${node.name || "A node"} is missing canvas position.`);
  }

  for (const [source, output] of Object.entries(workflow.connections || {})) {
    if (!nodeNames.has(source)) issues.push(`Connection source "${source}" does not match a node.`);
    const groups = Array.isArray(output?.main) ? output.main : [];
    for (const group of groups) {
      for (const item of Array.isArray(group) ? group : []) {
        if (!nodeNames.has(item.node)) issues.push(`Connection target "${item.node}" does not match a node.`);
      }
    }
  }

  return issues;
}

function prepareForN8n(workflow) {
  const normalized = normalizeWorkflow(workflow, workflow?.name || "workflow");
  const connections = hasConnection(normalized)
    ? normalized.connections
    : connectSequentially(normalized.nodes);

  return {
    name: normalized.name,
    nodes: normalized.nodes.map((node) => ({
      parameters: node.parameters || {},
      id: node.id,
      name: node.name,
      type: node.type,
      typeVersion: node.typeVersion || 1,
      position: node.position || [0, 0],
      credentials: node.credentials || undefined
    })),
    connections,
    settings: normalized.settings || {}
  };
}

async function saveWorkflowBackup(workflow) {
  await mkdir(workflowDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `${stamp}-${slug(workflow.name)}.json`;
  const filePath = join(workflowDir, filename);
  await writeFile(filePath, JSON.stringify(workflow, null, 2), "utf8");
  return filePath;
}

function isLocalEngineUrl(value) {
  try {
    const url = new URL(value);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

async function importToLocalEngine(workflow) {
  const cleanWorkflow = prepareForN8n(workflow);
  const issues = validateWorkflow(cleanWorkflow);
  if (issues.length) {
    return {
      ok: false,
      stage: "validation",
      issues,
      reminders: ["The local engine import was stopped because the workflow JSON needs repair."]
    };
  }

  const backupPath = await saveWorkflowBackup(cleanWorkflow);
  const command = process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "n8n";
  const args = process.platform === "win32"
    ? ["/d", "/s", "/c", `n8n import:workflow --input "${backupPath}"`]
    : ["import:workflow", "--input", backupPath];
  let stdout = "";
  let stderr = "";
  try {
    const result = await execFileAsync(command, args, {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      timeout: 60000,
      windowsHide: true
    });
    stdout = result.stdout || "";
    stderr = result.stderr || "";
  } catch (error) {
    const blockedByWindows = ["EPERM", "EINVAL"].includes(error.code);
    return {
      ok: false,
      stage: "local-engine",
      error: blockedByWindows
        ? "Local engine import was blocked by Windows process permissions."
        : error.message,
      backupPath,
      output: `${error.stdout || ""}${error.stderr || ""}`.trim(),
      reminders: [
        blockedByWindows
          ? "Use an n8n API key for one-click push, or run the app from a normal terminal with permission to start child processes."
          : "The local engine import command failed.",
        `Manual fallback file is ready: ${backupPath}`,
        "In n8n, use Import from File if one-click push is blocked."
      ]
    };
  }

  return {
    ok: true,
    method: "local-cli",
    workflow: { id: null },
    backupPath,
    output: `${stdout || ""}${stderr || ""}`.trim(),
    reminders: [
      "Workflow imported through the local engine.",
      "Refresh the engine page if it is already open.",
      "Open the workflow once, connect credentials, then run a manual test."
    ]
  };
}

function dbRun(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function runCallback(error) {
      if (error) reject(error);
      else resolve(this);
    });
  });
}

function dbGet(db, sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => error ? reject(error) : resolve(row));
  });
}

async function importToLocalDatabase(workflow) {
  const cleanWorkflow = prepareForN8n(workflow);
  const issues = validateWorkflow(cleanWorkflow);
  if (issues.length) {
    return {
      ok: false,
      stage: "validation",
      issues,
      reminders: ["The local database import was stopped because the workflow JSON needs repair."]
    };
  }

  const backupPath = await saveWorkflowBackup(cleanWorkflow);
  const sqlite3 = loadSqlite3();
  const db = new sqlite3.Database(n8nDatabasePath);
  const workflowId = randomUUID();
  const versionId = randomUUID();
  const now = new Date().toISOString();

  try {
    const project = await dbGet(db, "SELECT id FROM project WHERE type = 'personal' ORDER BY createdAt LIMIT 1");
    if (!project?.id) {
      throw new Error("No personal n8n project found in the local database.");
    }

    await dbRun(db, "BEGIN");
    await dbRun(
      db,
      `INSERT INTO workflow_entity
        (id, name, active, nodes, connections, settings, staticData, pinData, versionId, triggerCount, meta, createdAt, updatedAt, isArchived, versionCounter)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        workflowId,
        cleanWorkflow.name.slice(0, 128),
        0,
        JSON.stringify(cleanWorkflow.nodes),
        JSON.stringify(cleanWorkflow.connections),
        JSON.stringify(cleanWorkflow.settings || {}),
        null,
        null,
        versionId,
        0,
        JSON.stringify({ agenticStudio: true }),
        now,
        now,
        0,
        1
      ]
    );
    await dbRun(
      db,
      `INSERT INTO workflow_history
        (versionId, workflowId, authors, createdAt, updatedAt, nodes, connections, name, autosaved, description)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        versionId,
        workflowId,
        "Agentic Automation Studio",
        now,
        now,
        JSON.stringify(cleanWorkflow.nodes),
        JSON.stringify(cleanWorkflow.connections),
        cleanWorkflow.name.slice(0, 128),
        0,
        "Created by Agentic Automation Studio"
      ]
    );
    await dbRun(
      db,
      `INSERT INTO shared_workflow
        (workflowId, projectId, role, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?)`,
      [workflowId, project.id, "workflow:owner", now, now]
    );
    await dbRun(db, "COMMIT");

    return {
      ok: true,
      method: "local-database",
      workflow: { id: workflowId },
      backupPath,
      reminders: [
        "Workflow deployed directly into the local engine database.",
        "Refresh the engine page to see it in n8n.",
        "Open the workflow, connect credentials, then run a manual test."
      ]
    };
  } catch (error) {
    await dbRun(db, "ROLLBACK").catch(() => {});
    return {
      ok: false,
      stage: "local-database",
      error: error.message,
      backupPath,
      reminders: [
        "Direct local database deploy failed.",
        `Manual fallback file is ready: ${backupPath}`,
        "In n8n, use Import from File if needed."
      ]
    };
  } finally {
    db.close();
  }
}

function templateWorkflow(prompt) {
  return normalizeWorkflow({
    name: `AI Draft - ${slug(prompt).replace(/-/g, " ")}`,
    nodes: [
      {
        name: "Manual Trigger",
        type: "n8n-nodes-base.manualTrigger",
        typeVersion: 1,
        position: [240, 260],
        parameters: {}
      },
      {
        name: "Set Request",
        type: "n8n-nodes-base.set",
        typeVersion: 3.4,
        position: [520, 260],
        parameters: {
          assignments: {
            assignments: [
              {
                id: "task",
                name: "task",
                value: prompt,
                type: "string"
              }
            ]
          },
          options: {}
        }
      },
      {
        name: "HTTP Placeholder",
        type: "n8n-nodes-base.httpRequest",
        typeVersion: 4.2,
        position: [800, 260],
        parameters: {
          method: "POST",
          url: "https://example.com/webhook",
          sendBody: true,
          bodyParameters: {
            parameters: [
              {
                name: "task",
                value: "={{ $json.task }}"
              }
            ]
          },
          options: {}
        }
      }
    ],
    connections: {
      "Manual Trigger": {
        main: [[{ node: "Set Request", type: "main", index: 0 }]]
      },
      "Set Request": {
        main: [[{ node: "HTTP Placeholder", type: "main", index: 0 }]]
      }
    }
  }, prompt);
}

function templatePlan(prompt, workflow) {
  const lowerPrompt = prompt.toLowerCase();
  const credentials = [];
  for (const item of ["gmail", "slack", "google sheets", "notion", "airtable", "telegram"]) {
    if (lowerPrompt.includes(item)) credentials.push(item);
  }

  return {
    goal: prompt,
    trigger: lowerPrompt.includes("webhook") ? "Webhook trigger" : "Manual trigger",
    strategy: "Draft a safe workflow, keep placeholders for private services, and prepare it for the n8n engine.",
    steps: (workflow.nodes || []).map((node, index) => ({
      title: node.name,
      detail: `${index + 1}. ${String(node.type || "").replace("n8n-nodes-base.", "")}`
    })),
    credentials,
    risks: [
      "Service credentials must be connected inside the engine before activation.",
      "Placeholder IDs, URLs, channels, sheets, and recipients must be reviewed."
    ],
    nextActions: [
      "Check engine connection.",
      "Push workflow to engine.",
      "Open the engine review screen once, connect credentials, then run a manual test."
    ]
  };
}

function systemPrompt() {
  return `You create valid n8n workflow JSON. Return only JSON, no markdown.

Use this exact shape:
{
  "name": "Workflow name",
  "nodes": [
    {
      "name": "Manual Trigger",
      "type": "n8n-nodes-base.manualTrigger",
      "typeVersion": 1,
      "position": [240, 260],
      "parameters": {}
    }
  ],
  "connections": {
    "Manual Trigger": {
      "main": [[{"node": "Next Node", "type": "main", "index": 0}]]
    }
  },
  "settings": {}
}

Rules:
- Start with Manual Trigger unless the user explicitly asks for webhook/schedule.
- Use common n8n base nodes only: manualTrigger, webhook, scheduleTrigger, set, if, switch, httpRequest, code, gmail, googleSheets, slack, telegram, notion, airtable, openAi, respondToWebhook.
- Use placeholders for credentials; never invent private credentials.
- Keep the first draft simple and importable.
- Node names in connections must exactly match node names.`;
}

function agentSystemPrompt() {
  return `You are an agentic automation architect. Return only JSON, no markdown.

Create a practical automation plan and a valid n8n workflow JSON.

Return this exact top-level shape:
{
  "plan": {
    "goal": "What the automation will achieve",
    "trigger": "How it starts",
    "strategy": "Short implementation strategy",
    "steps": [{"title": "Step name", "detail": "What this step does"}],
    "credentials": ["credential names needed"],
    "risks": ["things user must review"],
    "nextActions": ["what to do after import"]
  },
  "workflow": {
    "name": "Workflow name",
    "nodes": [],
    "connections": {},
    "settings": {}
  }
}

Workflow rules:
- Use only n8n workflow JSON fields.
- Start with Manual Trigger unless webhook or schedule is clearly requested.
- Use common n8n base nodes: manualTrigger, webhook, scheduleTrigger, set, if, switch, httpRequest, code, gmail, googleSheets, slack, telegram, notion, airtable, openAi, respondToWebhook.
- Use placeholders for private values and credentials; never invent secrets.
- Keep node names concise and unique.
- Connections must reference exact node names.`;
}

function resolveProvider({ provider, baseUrl, model }) {
  const selected = providers[provider] || providers.custom;
  return {
    baseUrl: (baseUrl || selected.baseUrl).replace(/\/$/, ""),
    model: model || selected.model
  };
}

async function callLlm({ prompt, apiKey, baseUrl, model, provider }) {
  if (!apiKey) return templateWorkflow(prompt);

  const resolved = resolveProvider({ provider, baseUrl, model });
  const endpoint = `${resolved.baseUrl}/chat/completions`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "authorization": `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: resolved.model,
      temperature: 0.2,
      messages: [
        { role: "system", content: systemPrompt() },
        { role: "user", content: prompt }
      ],
      response_format: { type: "json_object" }
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || `LLM request failed with ${response.status}.`);
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error("The LLM response was empty.");
  return normalizeWorkflow(extractJson(content), prompt);
}

async function buildAgentAutomation({ prompt, apiKey, baseUrl, model, provider }) {
  if (!apiKey) {
    const workflow = templateWorkflow(prompt);
    return {
      plan: templatePlan(prompt, workflow),
      workflow,
      source: "starter"
    };
  }

  const resolved = resolveProvider({ provider, baseUrl, model });
  const response = await fetch(`${resolved.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "authorization": `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      model: resolved.model,
      temperature: 0.25,
      messages: [
        { role: "system", content: agentSystemPrompt() },
        { role: "user", content: prompt }
      ],
      response_format: { type: "json_object" }
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || `Agent build failed with ${response.status}.`);
  }

  const content = payload?.choices?.[0]?.message?.content;
  if (!content) throw new Error("The agent response was empty.");
  const parsed = extractJson(content);
  const workflow = normalizeWorkflow(parsed.workflow || parsed, prompt);
  const plan = parsed.plan && typeof parsed.plan === "object"
    ? parsed.plan
    : templatePlan(prompt, workflow);

  return {
    plan,
    workflow,
    source: provider || "llm"
  };
}

async function importToN8n({ workflow, n8nUrl, n8nApiKey }) {
  if (!n8nUrl) {
    return {
      ok: false,
      stage: "n8n",
      error: "Engine URL is required for deployment.",
      reminders: [
        "Keep the engine URL as http://localhost:5678 for local deployment.",
        "You can still use Download JSON and import the workflow manually."
      ]
    };
  }

  if (!n8nApiKey && isLocalEngineUrl(n8nUrl)) {
    return importToLocalDatabase(workflow);
  }

  if (!n8nApiKey) {
    return {
      ok: false,
      stage: "n8n",
      error: "Remote engine deployment needs an n8n API key.",
      reminders: [
        "Paste a valid n8n API key, then push again.",
        "For local deployment, use http://localhost:5678 as the engine URL."
      ]
    };
  }

  const cleanWorkflow = prepareForN8n(workflow);
  const issues = validateWorkflow(cleanWorkflow);
  if (issues.length) {
    return {
      ok: false,
      stage: "validation",
      issues,
      reminders: ["Regenerate with a more specific prompt, or download JSON and inspect the highlighted issue."]
    };
  }

  const backupPath = await saveWorkflowBackup(cleanWorkflow);
  const response = await fetch(`${n8nUrl.replace(/\/$/, "")}/api/v1/workflows`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-N8N-API-KEY": n8nApiKey
    },
    body: JSON.stringify(cleanWorkflow)
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if ((response.status === 401 || response.status === 403) && isLocalEngineUrl(n8nUrl)) {
      return importToLocalDatabase(workflow);
    }

    return {
      ok: false,
      stage: "n8n",
      status: response.status,
      error: payload?.message || payload?.error || `n8n import failed with ${response.status}.`,
      backupPath,
      reminders: [
        "Check that n8n is open at the URL above.",
        "Check that the n8n API key is valid and has workflow access.",
        "If the workflow uses Gmail, Slack, Google Sheets, or other services, add credentials inside n8n after import."
      ]
    };
  }

  return {
    ok: true,
    workflow: payload,
    backupPath,
    reminders: [
      "Open the workflow in n8n and connect real credentials.",
      "Run the workflow manually once before activating it.",
      "Review placeholder URLs, sheet IDs, channels, and email addresses."
    ]
  };
}

async function checkN8n({ n8nUrl, n8nApiKey }) {
  if (!n8nUrl) throw new Error("n8n URL is required.");
  const headers = n8nApiKey ? { "X-N8N-API-KEY": n8nApiKey } : {};
  const response = await fetch(`${n8nUrl.replace(/\/$/, "")}/api/v1/workflows?limit=1`, { headers });
  const payload = await response.json().catch(() => ({}));
  const localWithoutKey = response.status === 401 && isLocalEngineUrl(n8nUrl) && !n8nApiKey;
  return {
    ok: response.ok || localWithoutKey,
    status: response.status,
    mode: response.ok ? "api" : localWithoutKey ? "local-no-key" : "blocked",
    message: response.ok
      ? "n8n API connection is working."
      : localWithoutKey
        ? "Engine is online. Add an API key for one-click API push; local fallback may still work."
      : payload?.message || payload?.error || "n8n API check failed."
  };
}

async function serveStatic(req, res) {
  const rawPath = new URL(req.url, "http://localhost").pathname;
  const safePath = normalize(rawPath === "/" ? "index.html" : rawPath.replace(/^\/+/, "")).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(publicDir, safePath);
  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const file = await readFile(filePath);
    res.writeHead(200, { "content-type": mimeTypes[extname(filePath)] || "application/octet-stream" });
    res.end(file);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === "GET" && req.url === "/api/providers") {
      sendJson(res, 200, { providers });
      return;
    }

    if (req.method === "POST" && req.url === "/api/generate") {
      const body = await readJson(req);
      const prompt = String(body.prompt || "").trim();
      if (prompt.length < 8) throw new Error("Describe the workflow with a little more detail.");
      const workflow = await callLlm(body);
      sendJson(res, 200, { workflow });
      return;
    }

    if (req.method === "POST" && req.url === "/api/agent-build") {
      const body = await readJson(req);
      const prompt = String(body.prompt || "").trim();
      if (prompt.length < 8) throw new Error("Describe the automation with a little more detail.");
      const result = await buildAgentAutomation(body);
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "POST" && req.url === "/api/import") {
      const body = await readJson(req);
      const imported = await importToN8n(body);
      sendJson(res, 200, { imported });
      return;
    }

    if (req.method === "POST" && req.url === "/api/check-n8n") {
      const body = await readJson(req);
      const status = await checkN8n(body);
      sendJson(res, 200, { status });
      return;
    }

    if (req.method === "GET") {
      await serveStatic(req, res);
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(res, 400, { error: error.message || "Something went wrong." });
  }
});

server.listen(port, () => {
  console.log(`AI workflow builder running at http://localhost:${port}`);
});
