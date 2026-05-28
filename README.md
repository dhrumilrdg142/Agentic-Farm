# Agentic Studia

Agentic Studia is a local-first agentic automation studio. It lets you describe an automation in plain language, asks an LLM to design the plan, builds an n8n-compatible workflow, and deploys it into a local n8n engine.

n8n stays underneath as the workflow runtime. The user works in one product surface: Agentic Studia.

## Features

- Agentic workflow builder with plan, steps, risks, and next actions
- n8n workflow JSON generation and validation
- Providers: OpenAI, Grok/xAI, Groq, or any OpenAI-compatible endpoint
- Local n8n engine health check
- One-click engine push with n8n API key
- Local SQLite deployment fallback for local n8n workspaces
- Workflow JSON copy/download
- Automatic local backups in `workflows/`

## Project Structure

```text
.
├── custom/ai-workflow-builder/   # Agentic Studia web app and API
├── docs/                         # Product, setup, and architecture docs
├── workflows/                    # Local generated workflow backups
├── data/                         # Local n8n data, ignored by git
├── docker-compose.yml            # Optional n8n Docker runtime
├── package.json                  # Root scripts
└── .env.example                  # Local n8n environment template
```

## Requirements

- Node.js 20+
- n8n installed globally, or Docker Desktop for the Docker path
- An LLM API key for full agent reasoning

The app still creates a starter workflow without an LLM key, but real agentic workflow design needs a model provider.

## Quick Start

Install or verify n8n:

```powershell
n8n --version
```

Create your local environment file:

```powershell
Copy-Item .env.example .env
```

Start n8n:

```powershell
npm run start
```

In a second terminal, start Agentic Studia:

```powershell
npm run app
```

Open:

```text
http://localhost:5175
```

The n8n engine runs at:

```text
http://localhost:5678
```

## Basic Usage

1. Open Agentic Studia.
2. Choose your provider: OpenAI, Grok/xAI, Groq, or Custom.
3. Paste your LLM API key.
4. Describe the automation outcome.
5. Click `Build with agent`.
6. Review the plan, workflow map, and JSON payload.
7. Click `Check engine`.
8. Click `Push to engine`.
9. Refresh n8n and connect credentials before activating the workflow.

## Deployment Notes

The best deployment path is the n8n API:

1. Create an n8n API key inside n8n.
2. Paste it into `Engine API key`.
3. Run `Check engine`.
4. Run `Push to engine`.

For local development, Agentic Studia can also deploy directly into the local n8n SQLite database when the API key path is unavailable. This fallback is intended only for local workspaces.

## Provider Defaults

| Provider | Base URL | Default model |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4.1-mini` |
| Grok/xAI | `https://api.x.ai/v1` | `grok-4.3` |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |
| Custom | editable | editable |

## Documentation

- [Setup Guide](docs/SETUP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Security

Do not commit `.env`, n8n database files, credentials, generated local data, or API keys. The repository is configured to ignore those paths.

## License

MIT
