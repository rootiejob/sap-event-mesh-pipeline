import express from "express";

const app = express();
app.use(express.json({ type: ["application/json", "application/*+json"], limit: "2mb" }));

const port = Number(process.env.PORT ?? 8080);

/** @type {Array<{receivedAt: string, headers: any, body: any}>} */
const messages = [];

app.get("/health", (_req, res) => res.status(200).send("ok"));

app.get("/messages", (_req, res) => {
  res.json({ count: messages.length, messages });
});

app.post("/sink", (req, res) => {
  const force500 =
    req.query.force500 === "1" ||
    req.query.force500 === "true" ||
    String(req.header("x-force-error") ?? "") === "500";

  messages.unshift({
    receivedAt: new Date().toISOString(),
    headers: {
      "content-type": req.header("content-type"),
      "x-s4a-signature": req.header("x-s4a-signature"),
      "x-correlation-id": req.header("x-correlation-id")
    },
    body: req.body
  });

  if (messages.length > 50) messages.length = 50;

  if (force500) {
    return res.status(500).json({ ok: false, error: "forced 500 for retry/DLQ proof" });
  }

  return res.status(200).json({ ok: true });
});

app.listen(port, () => {
  console.log(`sink listening on http://localhost:${port}`);
});

