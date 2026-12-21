import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getIdentity } from "./cursor/identity.js";
import { sql } from "./lib/db.js";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PORT = Number(process.env.PORT) || 8765;
const MAX_BODY = 256 * 1024;
const SEED = JSON.parse(await readFile(join(ROOT, "seed/hours.json"), "utf8"));

const STATIC_FILES = {
  "/": "index.html",
  "/index.html": "index.html",
  "/config.js": "config.js",
};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    "cache-control": "private, no-store",
    ...headers,
  });
  res.end(payload);
}

function json(res, status, body) {
  send(res, status, body, { "content-type": "application/json; charset=utf-8" });
}

function storeId(identity) {
  return identity.stage === "preview" ? "preview" : "production";
}

function cleanPayload(payload) {
  const orgs = Array.isArray(payload?.orgs)
    ? payload.orgs.filter((o) => typeof o === "string").map((o) => o.slice(0, 200)).slice(0, 200)
    : [];
  const entries = Array.isArray(payload?.entries)
    ? payload.entries.slice(0, 5000).map((e) => ({
        id: Number(e?.id) || 0,
        year: String(e?.year ?? "").slice(0, 16),
        date: String(e?.date ?? "").slice(0, 32),
        org: String(e?.org ?? "").slice(0, 200),
        hours: Number(e?.hours) || 0,
        desc: String(e?.desc ?? "").slice(0, 2000),
      }))
    : [];
  const years = Array.isArray(payload?.years)
    ? payload.years.slice(0, 50).map((y) => ({
        id: String(y?.id ?? "").slice(0, 16),
        label: String(y?.label ?? "").slice(0, 32),
        note: String(y?.note ?? "").slice(0, 32),
        goal: Number(y?.goal) || 0,
      }))
    : [];
  return { orgs, entries, years };
}

async function ensureSeeded(id) {
  const rows = await sql("select payload from hours_store where id = $1", [id]);
  if (rows.length) return rows[0].payload;
  await sql(
    "insert into hours_store (id, payload) values ($1, $2::jsonb) on conflict (id) do nothing",
    [id, JSON.stringify(SEED)],
  );
  const seeded = await sql("select payload from hours_store where id = $1", [id]);
  return seeded[0]?.payload ?? SEED;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) {
      const err = new Error("payload too large");
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function csrfOk(req) {
  const site = req.headers["sec-fetch-site"];
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = req.headers.origin;
  return Boolean(origin);
}

async function handleData(req, res) {
  const identity = await getIdentity(req);
  if (!identity.verified) {
    json(res, 401, { error: "unauthorized" });
    return;
  }
  const id = storeId(identity);

  if (req.method === "GET") {
    const payload = await ensureSeeded(id);
    json(res, 200, payload);
    return;
  }

  if (req.method === "PUT") {
    if (!csrfOk(req)) {
      json(res, 403, { error: "forbidden" });
      return;
    }
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      json(res, error.status || 400, { error: error.status === 413 ? "Payload too large" : "Invalid JSON" });
      return;
    }
    const clean = cleanPayload(payload);
    await ensureSeeded(id);
    await sql(
      "update hours_store set payload = $2::jsonb, updated_at = now() where id = $1",
      [id, JSON.stringify(clean)],
    );
    json(res, 200, { ok: true, saved: `${clean.entries.length} entries` });
    return;
  }

  json(res, 405, { error: "Method not allowed" });
}

async function serveStatic(req, res, pathname) {
  const file = STATIC_FILES[pathname];
  if (!file) {
    json(res, 404, { error: "Not found" });
    return;
  }
  const body = await readFile(join(ROOT, file));
  send(res, 200, body, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    if (url.pathname === "/data") {
      await handleData(req, res);
      return;
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      json(res, 405, { error: "Method not allowed" });
      return;
    }
    await serveStatic(req, res, url.pathname);
  } catch (error) {
    console.error("request failed");
    json(res, 500, { error: "Server error" });
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`service-hours listening on ${PORT}`);
});
