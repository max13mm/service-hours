# Service.Hours

A volunteer-hours tracker for high school, in maize & blue. Logs hours by date,
files them into the right school year automatically, and shows dashboards by
year, by organization, and against a per-year goal. The hosted app stores data
in its own same-origin `/data` API. The Cloudflare Worker files remain in the
repo as the previous backend.

## Files

| File | What it is |
|------|-----------|
| `index.html` | The whole app (UI + logic). Hosted on Cloudflare Pages. |
| `config.js` | One line: your Worker URL. Edit after deploying the Worker. |
| `worker.js` | The Cloudflare Worker API (GET/PUT `/data`). |
| `wrangler.toml` | Worker config + KV binding. |

Until you set a Worker URL in `config.js`, the app runs **offline** — fully
usable, but data lives only in the current browser session.

---

## Part 1 — Put the code on GitHub (drag & drop)

1. Go to https://github.com/new
2. **Repository name:** `service-hours` (or anything you like)
3. Set it **Private** (recommended — it's your data structure).
4. Check **Add a README** is *unchecked* (you already have one), click **Create repository**.
5. On the empty repo page, click **uploading an existing file**.
6. Drag in all four files: `index.html`, `config.js`, `worker.js`, `wrangler.toml`, and this `README.md`.
7. Click **Commit changes**.

Done — your code is on GitHub.

---

## Part 2 — Deploy the frontend on Cloudflare Pages

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Pick your `service-hours` repo.
3. Build settings: **Framework preset = None**, leave build command **empty**,
   **Build output directory = `/`** (root). Click **Save and Deploy**.
4. You'll get a URL like `https://service-hours.pages.dev`. That's your live app.

At this point the app loads and works offline. Next, give it a backend.

---

## Part 3 — Create the KV store + deploy the Worker

**Option A — Dashboard (no terminal):**

1. **Workers & Pages → KV → Create namespace**, name it `HOURS_KV`. Copy its **ID**.
2. **Workers & Pages → Create → Worker**, name it `service-hours-api`, deploy the
   starter, then **Edit code** and paste in the contents of `worker.js`. Deploy.
3. In that Worker: **Settings → Variables → KV Namespace Bindings → Add binding**.
   - Variable name: `HOURS_KV`
   - KV namespace: select the one you made.
   - Save.
4. (Optional PIN) **Settings → Variables → Add variable**, name `APP_PIN`,
   value e.g. `1234`, **Encrypt**, save.
5. Copy the Worker URL, e.g. `https://service-hours-api.yourname.workers.dev`.

**Option B — Wrangler (terminal):**

```bash
npm install -g wrangler
wrangler login
wrangler kv namespace create HOURS_KV     # copy the id it prints
# paste that id into wrangler.toml
wrangler deploy
wrangler secret put APP_PIN                # optional
```

---

## Part 4 — Connect the app to the Worker

1. Edit `config.js`, set your Worker URL:
   ```js
   window.SERVICE_HOURS_API = "https://service-hours-api.yourname.workers.dev";
   ```
2. If you set a PIN, also open `index.html` and set `const PIN = "1234";` near the
   top of the script (search for `const PIN`).
3. Commit the change on GitHub (edit the file in the web UI → Commit). Pages
   auto-redeploys in ~30 seconds.

Reload your `*.pages.dev` URL. The header should show **☁ synced**. Add an entry
on one device, open the URL on another — your hours follow you.

---

## School-year boundary

Entries are filed by **date**, using an **August 1 – July 31** school year. A date
in Sept 2027 or March 2028 both land in **2027–28**. Change the cutoff in
`index.html` inside `yearIdFromDate()` if your district differs.

## Notes

- Single-user design. The optional PIN is light protection, not real auth — fine
  for personal use, don't store anything sensitive.
- All data is one JSON blob under the KV key `service-hours-data`. Easy to back up:
  `GET /data` and save the response.
