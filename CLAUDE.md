@AGENTS.md

# Snaglist

A web page audit tool. README.md explains the architecture and design decisions.

## Commands
- `npm test`, `npm run typecheck` and `npm run build` must all pass before a commit.
- `npm run worker:dev` and `npm run dev` run the two halves locally.

## Rules
- Only the Worker requests addresses that visitors supply. Always go through `SafeFetcher` in `worker/crawl.ts`. Never call `fetch` on them directly.
- Any change to `lib/safe-url.ts` or `worker/crawl.ts` needs a test, including one for what it must refuse.
- Checks in `lib/checks.ts` are plain code. AI explains results and never decides them.
- Treat text from audited pages as untrusted. Never render it as HTML.
- Secrets stay on the server. Never use a `NEXT_PUBLIC_` name for one.
- Tests use `tests/fake-site.ts` and never touch the network.
- Interface text: sentence case, plain words, and say how to fix the problem.

## Adding a check
1. Read what you need in `readPage`, then add the check in `runChecks`.
2. Add its id to a zone in `components/page-map.tsx`.
3. Cover a pass and a failure in `tests/checks.test.ts`.
4. Update the number of checks on the home page and in the README.
