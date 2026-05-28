const promptEl = document.querySelector("#prompt");
const providerEl = document.querySelector("#provider");
const apiKeyEl = document.querySelector("#apiKey");
const modelEl = document.querySelector("#model");
const baseUrlEl = document.querySelector("#baseUrl");
const n8nUrlEl = document.querySelector("#n8nUrl");
const n8nApiKeyEl = document.querySelector("#n8nApiKey");
const agentBuildBtn = document.querySelector("#agentBuildBtn");
const checkBtn = document.querySelector("#checkBtn");
const downloadBtn = document.querySelector("#downloadBtn");
const copyBtn = document.querySelector("#copyBtn");
const importBtn = document.querySelector("#importBtn");
const statusEl = document.querySelector("#status");
const remindersEl = document.querySelector("#reminders");
const jsonPreview = document.querySelector("#jsonPreview");
const flowEl = document.querySelector("#flow");
const nodeCountEl = document.querySelector("#nodeCount");
const credentialCountEl = document.querySelector("#credentialCount");
const planGoalEl = document.querySelector("#planGoal");
const planTriggerEl = document.querySelector("#planTrigger");
const planSourceEl = document.querySelector("#planSource");
const workflowNameEl = document.querySelector("#workflowName");
const agentStepsEl = document.querySelector("#agentSteps");
const engineDotEl = document.querySelector("#engineDot");
const engineTitleEl = document.querySelector("#engineTitle");
const engineMetaEl = document.querySelector("#engineMeta");
const steps = {
  generate: document.querySelector("#stepGenerate"),
  validate: document.querySelector("#stepValidate"),
  import: document.querySelector("#stepImport"),
  review: document.querySelector("#stepReview")
};

let currentWorkflow = null;
let currentPlan = null;

const providerDefaults = {
  openai: {
    model: "gpt-4.1-mini",
    baseUrl: "https://api.openai.com/v1",
    keyLabel: "OpenAI API key"
  },
  grok: {
    model: "grok-4.3",
    baseUrl: "https://api.x.ai/v1",
    keyLabel: "xAI API key"
  },
  groq: {
    model: "llama-3.3-70b-versatile",
    baseUrl: "https://api.groq.com/openai/v1",
    keyLabel: "Groq API key"
  },
  custom: {
    model: "gpt-4.1-mini",
    baseUrl: "https://api.openai.com/v1",
    keyLabel: "Compatible API key"
  }
};

function setStatus(message, type = "") {
  statusEl.textContent = message;
  statusEl.className = `status ${type}`.trim();
}

function setBusy(isBusy) {
  agentBuildBtn.disabled = isBusy;
  checkBtn.disabled = isBusy;
  importBtn.disabled = isBusy;
  copyBtn.disabled = isBusy;
  downloadBtn.disabled = isBusy;
}

function setStep(step, state) {
  if (!steps[step]) return;
  steps[step].className = `timeline-item ${state || ""}`.trim();
}

function resetSteps() {
  for (const step of Object.keys(steps)) setStep(step, "");
}

function setReminders(items = []) {
  remindersEl.innerHTML = "";
  for (const item of items) {
    const reminder = document.createElement("div");
    reminder.className = "reminder";
    reminder.textContent = item;
    remindersEl.appendChild(reminder);
  }
}

function providerLabel() {
  return providerEl.options[providerEl.selectedIndex].text;
}

async function postJson(url, payload) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function renderPlan(plan, source = "idle") {
  currentPlan = plan || null;
  planGoalEl.textContent = plan?.goal || "No plan yet";
  planTriggerEl.textContent = plan?.trigger || "-";
  planSourceEl.textContent = source;
  credentialCountEl.textContent = Array.isArray(plan?.credentials) ? plan.credentials.length : 0;
  agentStepsEl.innerHTML = "";

  const planSteps = Array.isArray(plan?.steps) ? plan.steps : [];
  if (!planSteps.length) {
    const empty = document.createElement("div");
    empty.className = "step-card";
    empty.innerHTML = "<strong>Waiting for command</strong><p>The agent plan will appear here.</p>";
    agentStepsEl.appendChild(empty);
    return;
  }

  for (const step of planSteps) {
    const item = document.createElement("article");
    item.className = "step-card";
    item.innerHTML = "<strong></strong><p></p>";
    item.querySelector("strong").textContent = step.title || "Automation step";
    item.querySelector("p").textContent = step.detail || "";
    agentStepsEl.appendChild(item);
  }
}

function renderWorkflow(workflow) {
  currentWorkflow = workflow || null;
  jsonPreview.textContent = JSON.stringify(workflow || {}, null, 2);
  workflowNameEl.textContent = workflow?.name || "No workflow built";
  const nodes = workflow?.nodes || [];
  nodeCountEl.textContent = nodes.length;
  flowEl.innerHTML = "";

  if (!nodes.length) {
    const empty = document.createElement("article");
    empty.className = "node";
    empty.innerHTML = "<strong>No workflow yet</strong><span>Build with the agent to create the engine payload.</span>";
    flowEl.appendChild(empty);
    return;
  }

  for (const node of nodes) {
    const item = document.createElement("article");
    item.className = "node";
    const nodeType = String(node.type || "").replace("n8n-nodes-base.", "");
    item.innerHTML = "<strong></strong><span></span>";
    item.querySelector("strong").textContent = node.name || "Unnamed node";
    item.querySelector("span").textContent = nodeType || "unknown";
    flowEl.appendChild(item);
  }
}

async function buildAutomation() {
  setBusy(true);
  resetSteps();
  setReminders([]);
  setStep("generate", "active");
  setStatus("Agent is designing the automation...");

  try {
    const data = await postJson("/api/agent-build", {
      prompt: promptEl.value,
      provider: providerEl.value,
      apiKey: apiKeyEl.value,
      model: modelEl.value,
      baseUrl: baseUrlEl.value
    });
    renderPlan(data.plan, data.source === "starter" ? "starter" : providerLabel());
    renderWorkflow(data.workflow);
    setStep("generate", "done");
    setStep("validate", "done");
    const label = data.source === "starter"
      ? "Starter automation created. Add an LLM key for full agent reasoning."
      : `${providerLabel()} agent created the automation.`;
    setStatus(label, "success");
    setReminders([
      ...(data.plan?.risks || []),
      "Use Check engine before pushing if you want direct deployment."
    ]);
  } catch (error) {
    setStep("generate", "error");
    setStatus(error.message, "error");
    setReminders(["Try a more specific command, or verify the selected LLM key and model."]);
  } finally {
    setBusy(false);
  }
}

function applyProviderDefaults() {
  const defaults = providerDefaults[providerEl.value] || providerDefaults.custom;
  modelEl.value = defaults.model;
  baseUrlEl.value = defaults.baseUrl;
  apiKeyEl.placeholder = defaults.keyLabel;
}

function downloadWorkflow() {
  if (!currentWorkflow) {
    setStatus("Build an automation first.", "error");
    return;
  }
  const blob = new Blob([JSON.stringify(currentWorkflow, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(currentWorkflow.name || "agentic-workflow").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  setStatus("Workflow JSON downloaded.", "success");
}

async function copyWorkflow() {
  if (!currentWorkflow) {
    setStatus("Build an automation first.", "error");
    return;
  }
  await navigator.clipboard.writeText(JSON.stringify(currentWorkflow, null, 2));
  setStatus("Workflow JSON copied.", "success");
}

async function importWorkflow() {
  if (!currentWorkflow) {
    setStatus("Build an automation first.", "error");
    return;
  }

  setBusy(true);
  setStep("validate", "active");
  setStep("import", "");
  setStep("review", "");
  setReminders([]);
  setStatus("Preparing engine handoff...");

  try {
    const data = await postJson("/api/import", {
      workflow: currentWorkflow,
      n8nUrl: n8nUrlEl.value,
      n8nApiKey: n8nApiKeyEl.value
    });
    const result = data.imported;
    if (!result?.ok) {
      const failedStep = result?.stage === "validation" ? "validate" : "import";
      setStep(failedStep, "error");
      setStatus(result?.error || "Engine handoff did not finish.", "error");
      setReminders([
        ...(result?.issues || []),
        ...(result?.reminders || []),
        result?.backupPath ? `Backup saved: ${result.backupPath}` : ""
      ].filter(Boolean));
      return;
    }

    setStep("validate", "done");
    setStep("import", "done");
    setStep("review", "active");
    const id = result?.workflow?.id ? ` ID: ${result.workflow.id}` : "";
    setStatus(`Automation pushed to engine.${id}`, "success");
    setReminders([
      ...(currentPlan?.nextActions || []),
      ...(result?.reminders || []),
      result?.backupPath ? `Backup saved: ${result.backupPath}` : ""
    ].filter(Boolean));
  } catch (error) {
    setStep("import", "error");
    setStatus(error.message, "error");
    setReminders([
      "Check that the engine is running at the configured URL.",
      "Check that the engine API key is valid.",
      "Use Download if you want to import the workflow manually."
    ]);
  } finally {
    setBusy(false);
  }
}

async function checkEngine() {
  setBusy(true);
  engineDotEl.className = "dot";
  engineTitleEl.textContent = "Checking engine";
  engineMetaEl.textContent = "Contacting workflow runtime";
  setStatus("Checking engine API...");
  setReminders([]);

  try {
    const data = await postJson("/api/check-n8n", {
      n8nUrl: n8nUrlEl.value,
      n8nApiKey: n8nApiKeyEl.value
    });
    engineDotEl.className = data.status.ok ? "dot ok" : "dot bad";
    engineTitleEl.textContent = data.status.mode === "local-no-key"
      ? "Engine online"
      : data.status.ok ? "Engine connected" : "Engine blocked";
    engineMetaEl.textContent = `${data.status.status} - ${data.status.message}`;
    setStatus(data.status.message, data.status.ok ? "success" : "error");
    setReminders(data.status.mode === "local-no-key"
      ? [
        "For best deployment, create an n8n API key and paste it into Engine API key.",
        "Without an API key, the app will try local engine import and save a fallback JSON file."
      ]
      : data.status.ok
      ? ["Direct API push is ready."]
      : ["Paste a valid engine API key, then check again."]);
  } catch (error) {
    engineDotEl.className = "dot bad";
    engineTitleEl.textContent = "Engine offline";
    engineMetaEl.textContent = error.message;
    setStatus(error.message, "error");
  } finally {
    setBusy(false);
  }
}

agentBuildBtn.addEventListener("click", buildAutomation);
checkBtn.addEventListener("click", checkEngine);
downloadBtn.addEventListener("click", downloadWorkflow);
copyBtn.addEventListener("click", copyWorkflow);
importBtn.addEventListener("click", importWorkflow);
providerEl.addEventListener("change", applyProviderDefaults);

applyProviderDefaults();
renderPlan(null);
renderWorkflow(null);
