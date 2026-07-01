# Architecture

## The idea

A service desk's painful hour is the first one: staff arrive to an inbox of
overnight messages mixing routine quotes with the occasional emergency. This
agent does the triage overnight so that hour starts already sorted.

It's deliberately built on the **agentic primitives** a Claude specialist is
asked to know: a custom **MCP server**, the **Claude Agent SDK**, an autonomous
**tool-using loop**, and a **scheduled** trigger.

## Components

### 1. The MCP server (`src/mcp-server/`)

A standalone [Model Context Protocol](https://modelcontextprotocol.io) server
(`@modelcontextprotocol/sdk`) over stdio. It exposes the service desk as five
typed tools:

| Tool | Purpose |
|---|---|
| `lookup_customer` | match a sender to a customer (name/email/phone/plate/id) |
| `get_service_history` | recent service records (context for comebacks) |
| `list_overnight_queue` | the inbound messages to triage |
| `search_knowledge_base` | pricing ranges + escalation rules to ground replies |
| `log_to_crm` | write a structured triage decision back to the CRM |

Tool input schemas are declared with `zod`, so arguments are validated before a
handler runs. `data.ts` is a **thin seam**: today it reads local JSON/markdown;
in production each function would call a real CRM (HubSpot, a DMS) or database —
the tool surface the agent sees would not change.

Because it's plain MCP, the same binary serves the Agent SDK loop here, the
offline test/dry-run harness, **and** Claude Code / Cowork / Claude Desktop.

### 2. The agent (`src/agent/`)

`run.ts` drives a `query()` loop from `@anthropic-ai/claude-agent-sdk`:

- registers `northgate-ops` as a stdio MCP server,
- allow-lists exactly the five `mcp__northgate-ops__*` tools,
- supplies the triage `systemPrompt.ts` (process, escalation rules, tone),
- streams assistant text + tool calls to the console.

Auth follows the Claude Code CLI: a **Claude Pro/Max subscription** (no key) or
`ANTHROPIC_API_KEY`. The model defaults to `claude-opus-4-8`.

`dryRun.ts` is the **offline twin**: it connects to the same server as a real MCP
**client** and runs the same five-step pipeline with transparent deterministic
rules instead of an LLM. This is what `npm run dry-run` and the fallback path
use, and it's why the plumbing is verifiable with no auth or network.

### 3. The schedule (`scheduled-task/`)

- `northgate-ops-agent.xml` — Windows Task Scheduler job (daily 07:00).
- `crontab.example` — the cron equivalent.
- `run-agent.cmd` — the wrapper the scheduler invokes; logs to `out/last-run.log`.

## The loop, per message

```
list_overnight_queue
  └─ for each message:
       lookup_customer  ──▶ (if matched) get_service_history
       search_knowledge_base   (ground price / escalation)
       decide: category · urgency · needsHuman · draft reply
       log_to_crm
  summarise: count · # flagged · most urgent
```

## Design choices

- **Human-in-the-loop by default for risk.** Safety, complaints, comebacks,
  refunds, and any warranty/uncertainty set `needsHuman = true`. The agent
  drafts a reply but does not "send" — it stages decisions in the CRM for a
  person to release. Nothing irreversible happens autonomously.
- **Grounded prices.** The agent must quote the published range and say the exact
  figure is confirmed after inspection — never invent a number.
- **Read-mostly tool surface.** Four read tools + one append-only CRM log. Small,
  auditable, and safe to run unattended.
- **Honest verification.** The MCP layer and pipeline are tested offline; the
  reasoning layer is documented and runs live on demand. The runner degrades to
  the dry-run rather than failing if the SDK/auth is unavailable.

## Extending it

- Swap `data.ts` for a real CRM/DMS client — the tools and prompt stay the same.
- Add a `send_reply` tool gated behind `needsHuman === false` to auto-send the
  safe, routine replies and leave only the flagged ones for staff.
- Package the system prompt + tool guidance as a **Claude skill** so Cowork loads
  it on demand.
