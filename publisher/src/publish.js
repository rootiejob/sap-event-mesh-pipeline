import "dotenv/config";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";

import { samplePayload, invalidPayload } from "./payloads.js";
import { hmacSha256Hex } from "./signature.js";
import { publishToEventMeshRest } from "./eventMeshRest.js";

const argv = yargs(hideBin(process.argv))
  .option("tenant", {
    type: "string",
    default: process.env.TENANT_ID,
    describe: "Tenant id (required for topic path)"
  })
  .option("event", {
    type: "string",
    choices: ["completed", "failed"],
    default: "completed",
    describe: "Event type (topic suffix)"
  })
  .option("payload", {
    type: "string",
    choices: ["sample", "invalid", "file"],
    default: "sample",
    describe: "Payload source"
  })
  .option("file", {
    type: "string",
    describe: "Path to JSON file (when --payload file)"
  })
  .option("restBaseUrl", {
    type: "string",
    default: process.env.EVENT_MESH_REST_URL,
    describe: "Event Mesh REST base URL (e.g. https://.../messagingrest/v1)"
  })
  .option("secret", {
    type: "string",
    default: process.env.HMAC_SECRET,
    describe: "Shared secret for X-S4A-Signature"
  })
  .option("oauthToken", {
    type: "string",
    default: process.env.EVENT_MESH_OAUTH_TOKEN,
    describe: "Optional bearer token; if not set uses client credentials"
  })
  .option("oauthTokenUrl", {
    type: "string",
    default: process.env.EVENT_MESH_OAUTH_TOKEN_URL,
    describe: "Client credentials token endpoint"
  })
  .option("clientId", {
    type: "string",
    default: process.env.EVENT_MESH_CLIENT_ID,
    describe: "OAuth client id"
  })
  .option("clientSecret", {
    type: "string",
    default: process.env.EVENT_MESH_CLIENT_SECRET,
    describe: "OAuth client secret"
  })
  .strict()
  .help().argv;

function required(name, value) {
  if (!value) throw new Error(`Missing required value: ${name}`);
  return value;
}

const tenantId = required("tenant (TENANT_ID or --tenant)", argv.tenant);
const restBaseUrl = required("restBaseUrl (EVENT_MESH_REST_URL or --restBaseUrl)", argv.restBaseUrl);
const secret = required("secret (HMAC_SECRET or --secret)", argv.secret);

const topic = `s4a/${tenantId}/discovery/${argv.event}`;

let payload;
if (argv.payload === "sample") payload = samplePayload();
else if (argv.payload === "invalid") payload = invalidPayload();
else {
  const fs = await import("node:fs/promises");
  const path = required("--file when --payload file", argv.file);
  payload = JSON.parse(await fs.readFile(path, "utf8"));
}

const bodyString = JSON.stringify(payload);
const signatureHex = hmacSha256Hex(bodyString, secret);

const res = await publishToEventMeshRest({
  restBaseUrl,
  topic,
  body: bodyString,
  signature: signatureHex,
  oauthToken: argv.oauthToken,
  oauthTokenUrl: argv.oauthTokenUrl,
  clientId: argv.clientId,
  clientSecret: argv.clientSecret
});

if (res.status >= 200 && res.status < 300) {
  // Minimal output for copy/paste proof.
  console.log(JSON.stringify({ ok: true, topic, status: res.status }, null, 2));
} else {
  console.error(
    JSON.stringify(
      { ok: false, topic, status: res.status, response: typeof res.data === "string" ? res.data : res.data },
      null,
      2
    )
  );
  process.exit(1);
}

