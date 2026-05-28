# Deployment Guide

## Local Development

Start n8n:

```powershell
npm run start
```

Start Agentic Studia:

```powershell
npm run app
```

## Deploy Workflows Into n8n

Preferred path:

1. Add an n8n API key in the app.
2. Click `Check engine`.
3. Click `Push to engine`.

Fallback path:

- If the API key path is unavailable and the engine URL is local, the app can insert the workflow into the local n8n SQLite database.
- If that fails, use `Download` and import the JSON file manually in n8n.

## Docker n8n Runtime

Docker Desktop must be running.

```powershell
Copy-Item .env.example .env
npm run docker:up
```

Then start the app:

```powershell
npm run app
```

## Production Notes

This repository is currently optimized for local development. Before public deployment:

- Replace `N8N_ENCRYPTION_KEY`
- Enable secure cookies
- Use a persistent production database
- Store secrets in a real secrets manager
- Restrict access to the Agentic Studia dashboard
- Disable local SQLite fallback outside local development
