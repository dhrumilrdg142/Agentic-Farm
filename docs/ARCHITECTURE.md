# Architecture

Agentic Studia is intentionally split into two layers.

## Product Layer

Path:

```text
custom/ai-workflow-builder
```

This layer contains:

- Node.js HTTP server
- Browser dashboard
- LLM provider routing
- Agent planning prompt
- n8n workflow normalization
- validation and deployment logic

## Engine Layer

n8n is used as the execution engine.

The app does not modify n8n source code. It creates workflow definitions that n8n can execute.

Deployment paths:

1. n8n API, using `X-N8N-API-KEY`
2. Local SQLite fallback for local development
3. Manual JSON download/import

## Data Flow

```text
User prompt
  -> Agentic Studia server
  -> LLM provider
  -> plan + workflow JSON
  -> workflow normalizer
  -> validation
  -> n8n API or local deploy
  -> n8n workflow runtime
```

## Why n8n Stays Underneath

n8n already provides:

- workflow execution
- trigger handling
- credentials
- integrations
- run history
- manual testing

Agentic Studia focuses on the product experience and agentic workflow creation.
