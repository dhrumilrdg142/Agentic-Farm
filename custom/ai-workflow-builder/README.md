# Agentic Automation Studio

This is a local agentic automation product. The user works in one app, while n8n stays underneath as the workflow runtime and deployment engine.

## Start

```powershell
npm run start
```

Open:

```text
http://localhost:5175
```

## How It Works

- Without an LLM API key, it creates a starter automation so the app is usable immediately.
- With an OpenAI-compatible API key, the agent returns an implementation plan plus strict n8n workflow JSON.
- Grok/xAI is built in. Select `Grok / xAI`, enter your xAI API key, and the app uses `https://api.x.ai/v1` with the default model `grok-4.3`.
- Groq is built in. Select `Groq`, enter your Groq API key, and the app uses `https://api.groq.com/openai/v1` with the default model `llama-3.3-70b-versatile`.
- You can download/copy the JSON, or push directly into the engine using an n8n API key.

## Recommended Flow

1. Describe the automation outcome.
2. Build with the agent.
3. Review the plan, workflow map, and engine payload.
4. Use `Check engine` to verify the n8n URL and API key.
5. Push into the engine, or download JSON if direct import fails.
6. Open the engine review screen and add real credentials where placeholders are needed.

## Direct Import Notes

The app now saves a local backup in `workflows/` before pushing to n8n. Complex workflows are also cleaned before import so n8n receives only the fields it expects when creating a workflow.

If import fails, the dashboard shows the failed stage and reminders. The most common fixes are:

- Paste a valid n8n API key.
- Keep n8n running at `http://localhost:5678`.
- Add real credentials inside n8n for Gmail, Slack, Sheets, Notion, and similar nodes.
- Replace placeholder URLs, sheet IDs, channel names, and email addresses before activating.
