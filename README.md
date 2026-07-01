# Claude Ops Agent — autonomous overnight service desk

An **autonomous agent** that triages a vehicle service centre's overnight message
queue before staff arrive — built on a **custom MCP server** and the **Claude
Agent SDK**, and wired to run on a **schedule**.

Fictional dealership: *Northgate Auto* (the same world as the other demos in this
portfolio). All data is invented.

> **Why this demo exists.** My first four demos show prompt engineering, evals,
> and Claude API/Code workflows. This one closes the loop on the newer agentic
> primitives a Claude specialist gets asked for: **custom MCP servers, the Agent
> SDK, an autonomous tool-using loop, and scheduled tasks** — in **TypeScript**.

---

## What it does

Every morning at 07:00, before the advisors clock in, the agent:

1. Reads the messages that came in overnight (web form, Facebook, email).
2. For each one: matches the sender to a **customer record**, pulls their
   **service history** when relevant, and grounds any price/escalation question
   against the **knowledge base** — all via MCP tools.
3. Decides a **category**, an **urgency**, and whether a **human must take over**
   before any reply goes out.
4. Writes a **ready-to-send draft reply** and logs the decision to the **CRM**.
5. Hands staff a prioritised list: what's routine, what's flagged, what's urgent.

The result: the team walks in to *triaged* work instead of an undifferentiated
inbox — and the genuinely urgent items (a complaint, an overheating engine) are
already flagged.

---

## Architecture (one repo, three pieces)

```
            ┌─────────────────────────────┐
 schedule → │  Claude Agent SDK loop      │   src/agent/run.ts
 (07:00)    │  (Claude reasons + plans)   │
            └──────────────┬──────────────┘
                           │ MCP (stdio)
            ┌──────────────▼──────────────┐
            │  northgate-ops MCP server   │   src/mcp-server/server.ts
            │  5 tools over the CRM + KB  │
            └──────────────┬──────────────┘
                           │
        customers · service history · overnight queue · pricing · escalation
```

- **Custom MCP server** (`@modelcontextprotocol/sdk`) — exposes the service desk
  as five tools: `lookup_customer`, `get_service_history`,
  `list_overnight_queue`, `search_knowledge_base`, `log_to_crm`. Because it speaks
  plain MCP, the *same* server also drops straight into **Claude Code / Cowork**
  or **Claude Desktop** (see [Use it from Claude Code](#use-it-from-claude-code)).
- **Agent** (`@anthropic-ai/claude-agent-sdk`) — a `query()` loop that connects to
  the MCP server, reasons over the queue, and calls the tools. Runs on a **Claude
  Pro/Max subscription** through the Claude Code CLI, or on an API key.
- **Scheduled task** — `scheduled-task/` has a Windows Task Scheduler XML and a
  cron line so the triage runs itself each morning.

Full details in [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Run it

```bash
npm install
npm run build

# Offline — no auth, no network. Drives the real MCP tools with transparent
# rules so you can see the whole pipeline work:
npm run dry-run

# Verifies the MCP server end-to-end (10 assertions, no model):
npm test

# Live — Claude reasons over the queue (needs a Claude subscription via the
# Claude Code CLI, or ANTHROPIC_API_KEY). See .env.example:
npm run agent
```

### Verified output (`npm run dry-run`)

```
Connected to northgate-ops MCP server. Tools: lookup_customer, get_service_history, list_overnight_queue, search_knowledge_base, log_to_crm

MSG-9001  [quote-request/medium]            Daniel Reyes
MSG-9002  [quote-request/medium]            Marisol Tan
MSG-9003  [complaint/high]      ⚠ HUMAN     Grace Villanueva
MSG-9004  [quote-request/medium]            Erwin Castillo
MSG-9005  [safety/high]         ⚠ HUMAN     Unknown caller

Triaged 5 messages — 2 flagged for a human.
Most urgent: MSG-9003 — Comeback / complaint after a paid repair — senior advisor must call.
Decisions written to data/crm_log.csv
```

The complaint (a comeback after a paid repair) and the overheating engine are
correctly pulled out for a human; routine quote requests get drafts and are
logged. Every decision lands in `data/crm_log.csv` with a draft reply.

---

## Live vs. dry-run — what's actually verified

This demo is honest about what runs where:

| Path | What it proves | Needs |
|---|---|---|
| `npm test` | The MCP server + all 5 tools work end-to-end | nothing (offline) |
| `npm run dry-run` | The full triage **pipeline** through the real MCP client/server | nothing (offline) |
| `npm run agent` | Claude **reasoning** drives the same tools | Claude subscription or API key |

The MCP server, the client wiring, and the pipeline are fully tested offline. The
Agent SDK adds the reasoning layer on top; `run.ts` even falls back to the
deterministic dry-run if the SDK or auth is unavailable, so the demo never
hard-fails.

---

## Use it from Claude Code

Because `northgate-ops` is a standard MCP server, you can attach it to Claude
Code / Cowork and ask questions in natural language:

```json
{
  "mcpServers": {
    "northgate-ops": {
      "command": "node",
      "args": ["dist/mcp-server/server.js"]
    }
  }
}
```

Then: *"Which overnight messages need a human, and why?"*

---

## Tech

TypeScript · `@modelcontextprotocol/sdk` · `@anthropic-ai/claude-agent-sdk` ·
`zod` · Node 20+. Default model `claude-opus-4-8` (override with
`OPS_AGENT_MODEL`).

See also: [Service Triage Assistant](../claude-service-triage-assistant) ·
[Advisor Copilot](../claude-service-advisor-copilot) — same Northgate Auto world.
