// MCP smoke test — verifies the northgate-ops server end-to-end with NO model,
// auth, or network. Spawns the server over stdio as a real MCP client, lists the
// tools, exercises each one, and asserts the results. Exit code 0 = pass.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = join(__dirname, "..", "mcp-server", "server.js");

function parse<T>(result: any): T {
  return JSON.parse(result.content.find((c: any) => c.type === "text").text) as T;
}

let passed = 0;
function check(name: string, cond: boolean) {
  assert.ok(cond, `FAILED: ${name}`);
  console.log(`  ✓ ${name}`);
  passed++;
}

async function main() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY],
  });
  const client = new Client({ name: "smoke-test", version: "1.0.0" });
  await client.connect(transport);

  const { tools } = await client.listTools();
  check("server exposes 5 tools", tools.length === 5);
  check(
    "tools include lookup_customer + log_to_crm",
    tools.some((t) => t.name === "lookup_customer") &&
      tools.some((t) => t.name === "log_to_crm"),
  );

  const queue = parse<any[]>(
    await client.callTool({ name: "list_overnight_queue", arguments: {} }),
  );
  check("overnight queue has 5 messages", queue.length === 5);

  const customer = parse<any>(
    await client.callTool({
      name: "lookup_customer",
      arguments: { query: "daniel.reyes@example.com" },
    }),
  );
  check("lookup_customer matches Daniel Reyes", customer?.id === "C-1042");
  check("matched customer carries vehicle", /Ford Ranger/.test(customer?.vehicle ?? ""));

  const miss = parse<any>(
    await client.callTool({ name: "lookup_customer", arguments: { query: "nobody@nowhere" } }),
  );
  check("lookup_customer returns null on no match", miss === null);

  const history = parse<any[]>(
    await client.callTool({
      name: "get_service_history",
      arguments: { customerId: "C-3310" },
    }),
  );
  check("service history returns records, newest first", history.length >= 2);
  check(
    "history is sorted descending by date",
    history[0].date >= history[history.length - 1].date,
  );

  const kb = parse<{ matchedFiles: string[]; content: string }>(
    await client.callTool({
      name: "search_knowledge_base",
      arguments: { query: "brake pad price" },
    }),
  );
  check("knowledge base returns grounded content", /₱/.test(kb.content));

  const logged = parse<any>(
    await client.callTool({
      name: "log_to_crm",
      arguments: {
        messageId: "MSG-TEST",
        customerId: "C-1042",
        category: "booking",
        urgency: "medium",
        needsHuman: false,
        draftReply: "Test draft.",
        reason: "smoke test",
      },
    }),
  );
  check("log_to_crm writes a row", logged?.written === true);

  await client.close();
  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error("\nSmoke test FAILED:", err.message);
  process.exit(1);
});
