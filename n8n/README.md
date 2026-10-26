# n8n workflows for CV TOSHA

## Setup
1. Self-host or use n8n Cloud.
2. Import a JSON file: **Workflows → Import**.
3. Activate the workflow and copy the **Production webhook URL**.
4. On Render, set:
   ```
   N8N_WEBHOOK_URL=https://your-n8n.example/webhook/cvtosha
   ```
5. Redeploy CV TOSHA.

## Events posted by the app
| Event | When |
|-------|------|
| `user.registered` | New account |
| `support.ticket` | Support form submitted |
| `payment.verified` | Admin marks payment PAID |
| `payment.rejected` | Admin rejects payment |

Payload shape: `{ "event": "...", "at": "ISO-8601", "data": { ... } }`

## Notes
- The app never puts Daraja secrets in n8n payloads.
- For WhatsApp Business / Telegram, point the HTTP node at your provider API.
