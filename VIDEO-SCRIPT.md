# 90-second demo script — Claude Ops Agent

**Goal:** show a custom MCP server + Claude Agent SDK + scheduled autonomy.

---

**0:00 – 0:12 — The problem**
> "A service desk's worst hour is the first one — staff walk in to an inbox of
> overnight messages, routine quotes mixed with the occasional emergency. I built
> an agent that triages it overnight, so that hour starts already sorted."

**0:12 – 0:30 — The MCP server**
- Show `src/mcp-server/server.ts`.
> "First, a custom MCP server. It exposes the service desk — customers, service
> history, the knowledge base, the CRM — as five tools. Plain Model Context
> Protocol, so it works with my agent *and* with Claude Code or Cowork."
- Run `npm test`. Show the 10 green checks.
> "Tested end-to-end with no model — the tools are real."

**0:30 – 0:55 — The agent**
- Show `src/agent/run.ts` — the `query()` call, the MCP server registration, the
  allow-listed tools.
> "The agent is built on the Claude Agent SDK. It connects to that MCP server and
> reasons over the queue: match the customer, pull history, ground the price,
> decide urgency, draft a reply, log it."
- Run `npm run dry-run`. Let the triage list scroll.
> "Here it is running the full pipeline through the real tools."

**0:55 – 1:15 — The judgement**
- Point at MSG-9003 and MSG-9005.
> "Two messages get flagged for a human: a complaint about a repair that didn't
> hold, and an overheating engine. The safety reply tells the customer not to
> drive and that we'll arrange a tow. The routine quotes get drafts, ready to
> send."
- Show a row in `data/crm_log.csv`.

**1:15 – 1:30 — The schedule + close**
- Show `scheduled-task/northgate-ops-agent.xml`.
> "And it runs itself — a scheduled task every morning at seven. Custom MCP
> server, the Agent SDK, an autonomous loop, on a schedule. TypeScript, end to
> end."

---

**Recording notes:** terminal + editor split. `npm test` then `npm run dry-run`
are the two live moments. ~90s.
