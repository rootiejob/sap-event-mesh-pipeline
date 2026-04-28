# Event Mesh discovery pipeline (Task 6)

Working slice for an event-driven discovery pipeline:

- `publisher/`: Node.js CLI that publishes `discovery.completed` events to SAP Event Mesh using the required topic naming.
- `sink/`: Node.js webhook (HTTP endpoint) that receives the enriched payload from CPI and can intentionally respond with 5xx to prove retries + DLQ.
- `cpi/`: iFlow design notes + placeholders for the exported iFlow `.zip` and screenshots.

## Topic naming (hard constraint)

All topics MUST be:

`s4a/{tenant_id}/discovery/{event_type}`

Examples:

- `s4a/t001/discovery/completed`
- `s4a/t001/discovery/failed`

## Quick start (local)

### 1) Start the sink

From `sink/`:

```bash
npm install
npm run dev
```

Sink endpoints:

- `POST http://localhost:8080/sink` (normal success)
- `POST http://localhost:8080/sink?force500=1` (always returns 500)
- `GET  http://localhost:8080/messages` (captured payloads)

### 2) Publish to Event Mesh

From `publisher/`:

```bash
npm install
```

Create `publisher/.env`:

```bash
EVENT_MESH_REST_URL=<e.g. https://<host>:443/messagingrest/v1>
EVENT_MESH_OAUTH_TOKEN_URL=<token url>
EVENT_MESH_CLIENT_ID=<client id>
EVENT_MESH_CLIENT_SECRET=<client secret>

TENANT_ID=t001
HMAC_SECRET=change-me
```

Publish a valid payload:

```bash
npm run publish -- --event completed --payload sample
```

Publish an invalid payload (to prove CPI schema validation + DLQ):

```bash
npm run publish -- --event completed --payload invalid
```

## CPI iFlow

See `cpi/IFLOW_DESIGN.md` for the exact steps (HMAC verification, schema validation, enrichment, HTTP POST to sink, retry with exponential backoff visible in the iFlow, DLQ publish).

Drop exports/screenshots here:

- `cpi/export/` (iFlow `.zip`)
- `cpi/screenshots/` (proof screenshots)

