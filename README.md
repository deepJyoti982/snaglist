# Snaglist

Enter a web page and get a plain list of what to fix: 15 search, accessibility and content checks, then the three fixes to make first.

**Live:** _add your link here_

_Add a screenshot of a report here._

## How it works

```
Browser → Next.js on Vercel → Cloudflare Worker → the page being checked
                │                (fetches the page and tests its links)
                ├→ Claude API    (explains the top three fixes)
                └→ Supabase      (stores the report behind a shareable link)
```

1. `POST /api/audits` checks the address and reuses any report from the last hour.
2. The Worker fetches the page, robots.txt and sitemap, then tests up to 10 links.
3. `lib/checks.ts` runs the 15 checks. They're ordinary code, so the same page data always gives the same result.
4. Claude picks and explains the top three. If the API is off or fails, a rule-based summary takes its place.

## Design decisions

- **Fetching addresses that strangers type in.** The Worker accepts only public http and https addresses on standard ports. It resolves each hostname, refuses private addresses, and repeats this for every redirect. A hostname could still change between the lookup and the request, so fetching runs on Cloudflare's network, away from the app's secrets.
- **AI explains, code decides.** Claude receives the check results and may only refer to problems that the checks found. Page text is passed as untrusted data, and the output is shown as plain text.
- **Costs are capped.** There's a limit per visitor, a one-hour cache and a daily limit on new checks.
- **The database is closed to browsers.** Row-level security is on with no policies. Only the server can read or write reports.

## Limits

- It reads the HTML the server sends and doesn't run JavaScript.
- "Server response" is one measurement from Cloudflare, not a full page speed test.
- Sites that block bots can't be checked.

## Run it locally

You need Node 22 or later.

```bash
npm install
```

1. Copy `.env.example` to `.env.local`, and `worker/.dev.vars.example` to `worker/.dev.vars`.
2. Make a secret, then use it for both `CRAWLER_SECRET` and `WORKER_SECRET`:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Start each of these in its own terminal, then open http://localhost:3000:
   ```bash
   npm run worker:dev
   npm run dev
   ```

Supabase and Claude are optional locally. Without them, reports stay in memory and the summary is rule-based.

Run `npm test` and `npm run typecheck` before you push.

## Deploy

1. **Supabase:** create a project and run `supabase/schema.sql` in the SQL editor. Copy the project URL and a secret key.
2. **Cloudflare:** deploy the Worker, then set its secret. Use a new value, not your local one.
   ```bash
   npx wrangler login
   npm run worker:deploy
   npx wrangler secret put WORKER_SECRET -c worker/wrangler.jsonc
   ```
3. **Claude API:** create a key in the Claude Console and set a spending limit. API use is billed separately from a Claude subscription.
4. **Vercel:** import the GitHub repo and add every variable from `.env.example`. `CRAWLER_URL` is the Worker's address and `CRAWLER_SECRET` is the Worker's secret.
5. Check a few real sites, then add the live link at the top of this file.
