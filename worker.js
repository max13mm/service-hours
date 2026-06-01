/**
 * Service.Hours — Cloudflare Worker API
 * Stores all volunteer-hours data as a single JSON blob in KV.
 *
 * Routes:
 *   GET  /data   -> returns the saved JSON ({orgs, entries, years})
 *   PUT  /data   -> overwrites the saved JSON with the request body
 *   OPTIONS *    -> CORS preflight
 *
 * Bindings required (set in the Cloudflare dashboard or wrangler.toml):
 *   KV Namespace binding named:  HOURS_KV
 *   (optional) Secret/var named: APP_PIN  -> if set, requests must send header X-Pin matching it
 */

const KEY = "service-hours-data";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Pin",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    // Optional PIN gate
    if (env.APP_PIN) {
      const supplied = request.headers.get("X-Pin") || "";
      if (supplied !== env.APP_PIN) {
        return json({ error: "Unauthorized" }, 401);
      }
    }

    if (url.pathname === "/data") {
      if (request.method === "GET") {
        const stored = await env.HOURS_KV.get(KEY);
        if (!stored) {
          // First run: return empty defaults
          return json({ orgs: [], entries: [], years: [] });
        }
        return new Response(stored, {
          headers: { "Content-Type": "application/json", ...CORS },
        });
      }

      if (request.method === "PUT") {
        let payload;
        try {
          payload = await request.json();
        } catch {
          return json({ error: "Invalid JSON" }, 400);
        }
        // Basic shape guard
        const clean = {
          orgs: Array.isArray(payload.orgs) ? payload.orgs : [],
          entries: Array.isArray(payload.entries) ? payload.entries : [],
          years: Array.isArray(payload.years) ? payload.years : [],
        };
        await env.HOURS_KV.put(KEY, JSON.stringify(clean));
        return json({ ok: true, saved: clean.entries.length + " entries" });
      }

      return json({ error: "Method not allowed" }, 405);
    }

    // Health check
    if (url.pathname === "/") {
      return json({ service: "service-hours-api", status: "ok" });
    }

    return json({ error: "Not found" }, 404);
  },
};
