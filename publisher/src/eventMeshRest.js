import axios from "axios";

async function getClientCredentialsToken({ tokenUrl, clientId, clientSecret }) {
  const body = new URLSearchParams();
  body.set("grant_type", "client_credentials");

  const res = await axios.post(tokenUrl, body.toString(), {
    headers: { "content-type": "application/x-www-form-urlencoded" },
    auth: { username: clientId, password: clientSecret }
  });
  if (!res.data?.access_token) {
    throw new Error("OAuth token response missing access_token");
  }
  return res.data.access_token;
}

export async function publishToEventMeshRest({
  restBaseUrl,
  topic,
  body,
  signature,
  oauthToken,
  oauthTokenUrl,
  clientId,
  clientSecret
}) {
  const token =
    oauthToken ??
    (oauthTokenUrl && clientId && clientSecret
      ? await getClientCredentialsToken({ tokenUrl: oauthTokenUrl, clientId, clientSecret })
      : null);

  if (!token) {
    throw new Error(
      "Missing auth: set EVENT_MESH_OAUTH_TOKEN or EVENT_MESH_OAUTH_TOKEN_URL + EVENT_MESH_CLIENT_ID + EVENT_MESH_CLIENT_SECRET"
    );
  }

  // SAP Event Mesh REST messaging commonly exposes:
  // POST {base}/topics/{topic}/messages
  // where base is something like: https://<host>/messagingrest/v1
  const url = `${restBaseUrl.replace(/\\/$/, "")}/topics/${encodeURIComponent(topic)}/messages`;

  return axios.post(url, body, {
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "X-S4A-Signature": signature
    },
    validateStatus: () => true
  });
}

