# DECISIONS — Task 6 (Event Mesh discovery pipeline)


## Note on Trial limitations (why screenshots may be blocked)

This task’s proof requires screenshots from **SAP Event Mesh** (topic + messages) and **CPI monitoring** (including DLQ publish back into Event Mesh). On **SAP BTP Free Trial**, **SAP Event Mesh is not reliably available**:

- In some trial regions, **Event Mesh does not appear** in *Service Marketplace* / *Entitlements*, so you cannot create an instance at all.
- Even when it appears, the trial landscape may have **no capacity in the trial pool** for the Event Mesh dev plan, so instance creation fails.

When Event Mesh can’t be provisioned in the trial landscape, you cannot produce the required **Event Mesh dashboard** screenshots and cannot complete the end-to-end “publish → CPI → DLQ topic” proof without using a **non-trial** (paid/dev) BTP subaccount where Event Mesh is entitled and provisionable.



## 1) How did you implement HMAC verification in CPI — Groovy, Message Mapping, or other? Show the snippet.

**Approach: Groovy Script step** in the iFlow (early, before schema validation/enrichment/forwarding).

Rationale: Groovy gives direct access to the raw body bytes + header, making it straightforward to compute HMAC-SHA256 and fail fast with a clear error.

Snippet (Groovy):

```groovy
import com.sap.gateway.ip.core.customdev.util.Message
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import java.security.MessageDigest

Message processData(Message message) {
    def headers = message.getHeaders()
    def sigHeader = headers.get("X-S4A-Signature") as String
    if (!sigHeader) {
        throw new RuntimeException("Missing X-S4A-Signature header")
    }

    def secret = message.getProperty("HMAC_SECRET") as String
    if (!secret) {
        throw new RuntimeException("Missing property HMAC_SECRET")
    }

    byte[] bodyBytes = (message.getBody(String) as String).getBytes("UTF-8")

    Mac mac = Mac.getInstance("HmacSHA256")
    mac.init(new SecretKeySpec(secret.getBytes("UTF-8"), "HmacSHA256"))
    byte[] digest = mac.doFinal(bodyBytes)

    String expected = digest.encodeHex().toString()

    // Support either raw hex or "sha256=<hex>".
    String provided = sigHeader.startsWith("sha256=") ? sigHeader.substring(7) : sigHeader
    if (!MessageDigest.isEqual(expected.getBytes("UTF-8"), provided.getBytes("UTF-8"))) {
        throw new RuntimeException("Invalid X-S4A-Signature")
    }
    return message
}
```

## 2) Difference between Event Mesh webhook subscription vs CPI-polled subscription? Which did you pick and why?

- **Event Mesh webhook subscription**:
  - Event Mesh *pushes* events to an HTTP endpoint you expose.
  - Pros: simple for public endpoints, no consumer runtime needed besides the webhook, low latency.
  - Cons: needs reachable HTTPS endpoint + security controls; backpressure/retry behavior is primarily Event Mesh’s responsibility.

- **CPI-polled / queue-based subscription** (Event Mesh queue + CPI consumes):
  - CPI acts as the consumer and *pulls* messages from Event Mesh (typically via queue/subscription semantics).
  - Pros: durable buffering while CPI is down; delivery and acknowledgment are explicit; integrates naturally with CPI error handling and DLQ logic.
  - Cons: requires correct queue/subscription configuration; slightly more setup.

**Choice: CPI queue-based consumption (pull)** because this task requires CPI-side schema validation, HMAC verification, retries with visible backoff, and publishing to a DLQ topic from within the iFlow.

## 3) If CPI is down for 30 minutes, what happens to events published during that window? Will they arrive when CPI returns? How do you confirm?

With a **queue-backed subscription**, events published while CPI is down are retained in Event Mesh **until consumed/acknowledged** (subject to trial retention and queue depth limits). When CPI returns, it continues consuming the backlog, so messages **should arrive later** in order.

How to confirm:

- Check Event Mesh queue depth / message count increases during CPI downtime.
- After CPI returns, observe queue depth decreasing as CPI consumes.
- In CPI monitoring, verify processing timestamps show delayed handling but messages are processed.

If using **webhook push**, delivery depends on Event Mesh retry policy; prolonged downtime can lead to message expiration/drops once retries/retention are exceeded.

## 4) Trial quotas (queue depth + retention): what would you change for production?

For production tenants:

- **Increase queue depth** to handle CPI outages and burst traffic without drops.
- **Increase retention / message TTL** to cover realistic outage windows and operational recovery time.
- **Use dedicated queues per tenant/event family**, with clear capacity planning and alerting on depth/age.
- **Enable/standardize DLQ strategy** (separate DLQ topic/queue, retention long enough for manual replay).
- **Set up monitoring + alerts** (queue depth, oldest message age, consumer lag, error rates) and define SLOs.



