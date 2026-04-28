# CPI iFlow design — discovery pipeline

This file describes the iFlow you should build in **SAP Integration Suite (CPI)** to satisfy Task 6 constraints.

## Overview

- **Input**: subscribe to Event Mesh topic `s4a/{tenant_id}/discovery/completed`
- **Verify**: `X-S4A-Signature` HMAC-SHA256 of the exact body, using shared secret
- **Validate**: schema validation (CPI must reject garbage cleanly)
- **Enrich**: add `scanTimestampCet` derived from `scannedAt` (UTC) converted to `Europe/Berlin`
- **Forward**: HTTP POST to sink endpoint
- **Retry**: if sink responds **5xx**, retry **3×** with exponential backoff (1s, 2s, 4s) visible in the iFlow
- **DLQ**: after retries exhausted OR validation/HMAC errors: publish `discovery.failed` to topic `s4a/{tenant_id}/discovery/failed`

## Required externalized parameters

Create iFlow parameters (or properties) for:

- `TENANT_ID` (string)
- `HMAC_SECRET` (secure parameter)
- `SINK_URL` (string)
- `EVENT_TYPE_COMPLETED = completed` (optional)
- `EVENT_TYPE_FAILED = failed` (optional)

## Main integration process (happy path)

### 1) Receiver: Event Mesh (queue-backed consumption)

Configure Event Mesh receiver (queue/subscription) so CPI **consumes** from the topic:

- Topic filter: `s4a/${TENANT_ID}/discovery/completed`
- Use a queue/subscription so events are buffered while CPI is down (trial limits apply).

### 2) Groovy — HMAC verification

Add Groovy Script step early. Use the snippet in `DECISIONS.md` (Section 1).

### 3) Groovy — schema validation (CPI-side)

Implement validation in CPI (not publisher). Minimal validation that enforces required fields and types.

Suggested Groovy (example):

```groovy
import com.sap.gateway.ip.core.customdev.util.Message
import groovy.json.JsonSlurper

Message processData(Message message) {
  def text = message.getBody(String) as String
  def json = new JsonSlurper().parseText(text)

  def errors = []
  if (!(json.systemId instanceof String) || !json.systemId) errors << "systemId must be non-empty string"
  if (!(json.customerName instanceof String) || !json.customerName) errors << "customerName must be non-empty string"
  if (!(json.s4Version instanceof String) || !json.s4Version) errors << "s4Version must be non-empty string"
  if (!(json.scannedAt instanceof String) || !json.scannedAt) errors << "scannedAt must be non-empty string"
  if (!(json.scopeItems instanceof List)) errors << "scopeItems must be array"
  else {
    json.scopeItems.eachWithIndex { item, idx ->
      if (!(item.code instanceof String)) errors << "scopeItems[${idx}].code must be string"
      if (!(item.name instanceof String)) errors << "scopeItems[${idx}].name must be string"
      if (!(item.isActive instanceof Boolean)) errors << "scopeItems[${idx}].isActive must be boolean"
      if (!(item.customFields instanceof Number)) errors << "scopeItems[${idx}].customFields must be number"
    }
  }

  if (!errors.isEmpty()) {
    message.setProperty("validationErrors", errors.join("; "))
    throw new RuntimeException("Schema validation failed: " + errors.join("; "))
  }
  return message
}
```

### 4) Content modifier — set `scanTimestampCet`

Use a Groovy step to parse `scannedAt` as UTC and add `scanTimestampCet` formatted as ISO-8601 with offset in `Europe/Berlin`.

Example Groovy:

```groovy
import com.sap.gateway.ip.core.customdev.util.Message
import groovy.json.JsonSlurper
import groovy.json.JsonOutput
import java.time.*
import java.time.format.DateTimeFormatter

Message processData(Message message) {
  def json = new JsonSlurper().parseText(message.getBody(String) as String)
  def utcInstant = Instant.parse(json.scannedAt as String)
  def berlin = ZonedDateTime.ofInstant(utcInstant, ZoneId.of("Europe/Berlin"))
  json.scanTimestampCet = berlin.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)
  message.setBody(JsonOutput.toJson(json))
  return message
}
```

### 5) HTTP receiver call — forward to sink

Use HTTP adapter (POST) to `${SINK_URL}` with `Content-Type: application/json`.

## Retry + DLQ design (must be visible)

### Pattern

Implement retries **inside the iFlow** with a visible backoff:

- Attempt 1 → if 5xx → Delay 1s → Attempt 2 → if 5xx → Delay 2s → Attempt 3 → if 5xx → Delay 4s → DLQ

### One simple “visible” layout

- Call sink (Request-Reply)
- Router on HTTP status code:
  - 2xx/3xx/4xx: success (end)
  - 5xx: go to Retry Subprocess

Retry Subprocess:

- **Local Integration Process** `RetryAttempt2`:
  - Delay 1s
  - Call sink
  - Router: if 5xx → next retry else success
- **Local Integration Process** `RetryAttempt3`:
  - Delay 2s
  - Call sink
  - Router: if 5xx → next retry else success
- **Local Integration Process** `RetryAttempt4`:
  - Delay 4s
  - Call sink
  - Router: if 5xx → DLQ else success

This makes the exponential backoff explicit in the canvas of the iFlow.

## DLQ publishing

On any of these failure types:

- HMAC invalid/missing
- Schema validation failed
- Sink 5xx after final retry

Publish to Event Mesh topic:

`s4a/${TENANT_ID}/discovery/failed`

Payload suggestion (keep original body for debugging + add reason):

```json
{
  "eventType": "discovery.failed",
  "tenantId": "t001",
  "reason": "schema_invalid | hmac_invalid | sink_5xx",
  "details": "...",
  "original": { ...originalPayload... }
}
```

