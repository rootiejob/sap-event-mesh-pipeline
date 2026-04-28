import crypto from "node:crypto";

export function hmacSha256Hex(bodyString, secret) {
  return crypto.createHmac("sha256", secret).update(bodyString, "utf8").digest("hex");
}

