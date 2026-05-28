# Contributing

Thanks for improving Agentic Studia.

## Development

Start n8n:

```powershell
npm run start
```

Start the app:

```powershell
npm run app
```

## Guidelines

- Keep n8n as the engine, not the user-facing product.
- Do not commit `.env`, `data/`, generated workflows, credentials, or local databases.
- Keep workflows importable by n8n.
- Add documentation when changing setup, provider behavior, or deployment logic.

## Commit Style

Use short, plain commits:

```text
Add Groq provider
Improve engine deployment fallback
Update setup docs
```
