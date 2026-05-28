# Setup Guide

## Prerequisites

- Node.js 20 or newer
- npm
- n8n installed globally, or Docker Desktop
- Optional: OpenAI, xAI, Groq, or another OpenAI-compatible API key

## Local Setup

From the repository root:

```powershell
Copy-Item .env.example .env
npm run start
```

Open a second terminal:

```powershell
npm run app
```

Open Agentic Studia:

```text
http://localhost:5175
```

Open the n8n engine:

```text
http://localhost:5678
```

## Provider Setup

In the app, choose a provider and paste an API key.

- OpenAI uses `https://api.openai.com/v1`
- Grok/xAI uses `https://api.x.ai/v1`
- Groq uses `https://api.groq.com/openai/v1`
- Custom lets you use any OpenAI-compatible endpoint

## n8n API Key Setup

For the cleanest deployment:

1. Open n8n at `http://localhost:5678`.
2. Create an API key in n8n settings.
3. Paste it into `Engine API key`.
4. Click `Check engine`.
5. Click `Push to engine`.

If the API path fails locally, Agentic Studia attempts a local SQLite fallback.
