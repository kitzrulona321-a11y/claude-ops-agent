// Overnight ops agent — entry point.
//
//   node dist/agent/run.js            → live run on the Claude Agent SDK
//   node dist/agent/run.js --dry-run  → offline deterministic run (no auth/network)
//
// The live run drives the northgate-ops MCP server with Claude reasoning; the
// dry-run drives the same MCP tools with transparent rules so the pipeline is
// verifiable anywhere.

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { SYSTEM_PROMPT } from "./systemPrompt.js";
import { dryRun } from "./dryRun.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = join(__dirname, "..", "mcp-server", "server.js");
const MODEL = process.env.OPS_AGENT_MODEL ?? "claude-opus-4-8";

// MCP tools are addressed as mcp__<server>__<tool> by the Agent SDK.
const ALLOWED_TOOLS = [
  "list_overnight_queue",
  "lookup_customer",
  "get_service_history",
  "search_knowledge_base",
  "log_to_crm",
].map((t) => `mcp__northgate-ops__${t}`);

async function liveRun(): Promise<void> {
  // Dynamic import so the offline dry-run works even before the (heavy) Agent
  // SDK is installed, and so the demo degrades gracefully if auth is missing.
  let query: any;
  try {
    ({ query } = await import("@anthropic-ai/claude-agent-sdk"));
  } catch {
    console.error(
      "Claude Agent SDK not installed. Run `npm install`, or use `npm run dry-run`.\n" +
        "Falling back to the offline dry-run...\n",
    );
    return dryRun();
  }

  console.log(`Running overnight triage live on ${MODEL}...\n`);

  const response = query({
    prompt:
      "Triage tonight's overnight message queue for Northgate Auto. " +
      "Start by calling list_overnight_queue, then work through every message.",
    options: {
      model: MODEL,
      systemPrompt: SYSTEM_PROMPT,
      // Register our custom MCP server as a stdio subprocess.
      mcpServers: {
        "northgate-ops": {
          type: "stdio",
          command: process.execPath, // node
          args: [SERVER_ENTRY],
        },
      },
      allowedTools: ALLOWED_TOOLS,
      // Tools here are read-mostly + a CRM append; allow them without prompts.
      permissionMode: "acceptEdits",
    },
  });

  for await (const message of response) {
    if (message.type === "assistant") {
      for (const block of message.message.content) {
        if (block.type === "text") process.stdout.write(block.text);
        if (block.type === "tool_use") {
          console.error(`\n  → tool: ${block.name}`);
        }
      }
    }
    if (message.type === "result") {
      console.log(`\n\n--- done (${message.subtype}) ---`);
    }
  }
}

const isDryRun = process.argv.includes("--dry-run");
(isDryRun ? dryRun() : liveRun()).catch((err) => {
  console.error("Agent run failed:", err);
  process.exit(1);
});
