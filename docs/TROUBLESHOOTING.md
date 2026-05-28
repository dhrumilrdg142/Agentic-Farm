# Troubleshooting

## Engine Check Says API Key Required

n8n is online, but the public API requires an API key.

Fix:

1. Create an API key inside n8n.
2. Paste it into `Engine API key`.
3. Click `Check engine` again.

## Push To Engine Does Not Show Workflow

Try:

1. Refresh n8n.
2. Check the workflow list.
3. Look in `workflows/` for a backup JSON file.
4. Import the JSON manually in n8n.

## LLM Generates Weak Workflows

Use a more specific prompt:

- trigger source
- data fields
- conditions
- apps/services
- exact output action
- what should happen on failure

## Credentials Are Missing

This is expected. The app never invents private credentials.

After deploy, open the workflow in n8n and connect credentials for Gmail, Slack, Google Sheets, Notion, Airtable, Telegram, or any other service node.

## Windows Blocks Local Import

Some Windows environments block child process spawning from local app servers. Agentic Studia then falls back to local database deployment or saves a JSON backup.

Use the n8n API key path for the cleanest result.
