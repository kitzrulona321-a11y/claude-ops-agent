// Offline dry-run orchestrator.
//
// This runs the SAME triage pipeline the live agent runs, but with deterministic
// rules instead of an LLM. It connects to the northgate-ops MCP server as a real
// MCP client over stdio and drives the actual tools — so it verifies the whole
// tool surface end-to-end without needing Claude auth or network access.
//
// Use it to prove the plumbing (npm run dry-run), and as a fallback the live
// agent degrades to when no model is reachable.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { Customer, QueueMessage, CrmLogEntry } from "../shared/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SERVER_ENTRY = join(__dirname, "..", "mcp-server", "server.js");

/** Parse the first text content block of an MCP tool result as JSON. */
function parseResult<T>(result: any): T {
  const block = result?.content?.find((c: any) => c.type === "text");
  return JSON.parse(block.text) as T;
}

// Deterministic triage — a transparent stand-in for the model's judgement so the
// pipeline is fully testable. The live agent reaches the same kinds of decisions
// through reasoning over the same tools.
function classify(msg: QueueMessage): {
  category: string;
  urgency: CrmLogEntry["urgency"];
  needsHuman: boolean;
  reason: string;
} {
  const b = msg.body.toLowerCase();
  if (/(steam|overheat|temperature gauge|red|brakes? fail|smoke)/.test(b)) {
    return {
      category: "safety",
      urgency: "high",
      needsHuman: true,
      reason: "Possible safety issue (overheating) — must not drive; needs same-day handling.",
    };
  }
  if (/(disappointed|still making|same noise|refund|complaint|not fixed)/.test(b)) {
    return {
      category: "complaint",
      urgency: "high",
      needsHuman: true,
      reason: "Comeback / complaint after a paid repair — senior advisor must call.",
    };
  }
  if (/(how much|cost|charge|price|quote)/.test(b)) {
    return {
      category: "quote-request",
      urgency: "medium",
      needsHuman: false,
      reason: "Pricing enquiry — quote the published range, confirm after inspection.",
    };
  }
  if (/(book|schedule|appointment|slot|saturday|available)/.test(b)) {
    return {
      category: "booking",
      urgency: "medium",
      needsHuman: false,
      reason: "Booking request — offer a slot and confirm.",
    };
  }
  return {
    category: "parts-enquiry",
    urgency: "low",
    needsHuman: false,
    reason: "General parts/info enquiry.",
  };
}

function draftReply(
  msg: QueueMessage,
  customer: Customer | null,
  decision: ReturnType<typeof classify>,
): string {
  const rawName = customer?.name ?? msg.fromName;
  const name = /unknown/i.test(rawName) ? "there" : rawName.split(" ")[0];
  switch (decision.category) {
    case "safety":
      return `Hi ${name}, thank you for letting us know — please do NOT drive the vehicle, as it overheated. We'll call you first thing to arrange a tow and a same-day slot. Keep the engine off until then.`;
    case "complaint":
      return `Hi ${name}, I'm sorry the noise is still there after your repair — that's not the result we want. A senior advisor will call you today to arrange a re-check at no charge. We have your repair on file and will make this right.`;
    case "quote-request":
      return `Hi ${name}, thanks for reaching out. Based on our standard ranges this typically falls within a set range; the exact figure is confirmed after a quick inspection and with our parts desk. Would you like me to pencil you in so we can give you a firm quote?`;
    case "booking":
      return `Hi ${name}, we'd be glad to book your ${customer?.vehicle ?? "vehicle"} in. We have slots this week — what day works best? I'll confirm the time and the price range once we have your details.`;
    default:
      return `Hi ${name}, thanks for your message — yes, we can help with that. You're welcome to walk in, and we'll confirm the exact part and price at the counter.`;
  }
}

export async function dryRun(): Promise<void> {
  const transport = new StdioClientTransport({
    command: process.execPath, // node
    args: [SERVER_ENTRY],
  });
  const client = new Client({ name: "ops-agent-dryrun", version: "1.0.0" });
  await client.connect(transport);

  const tools = await client.listTools();
  console.log(
    `Connected to northgate-ops MCP server. Tools: ${tools.tools.map((t) => t.name).join(", ")}\n`,
  );

  const queue = parseResult<QueueMessage[]>(
    await client.callTool({ name: "list_overnight_queue", arguments: {} }),
  );

  let flagged = 0;
  let mostUrgent: { id: string; reason: string } | null = null;

  for (const msg of queue) {
    const customer = parseResult<Customer | null>(
      await client.callTool({
        name: "lookup_customer",
        arguments: { query: msg.fromContact || msg.fromName },
      }),
    );

    // Pull history for comebacks/complaints (context the human will want).
    if (customer) {
      await client.callTool({
        name: "get_service_history",
        arguments: { customerId: customer.id },
      });
    }
    // Ground pricing/escalation questions.
    await client.callTool({
      name: "search_knowledge_base",
      arguments: { query: msg.body },
    });

    const decision = classify(msg);
    const reply = draftReply(msg, customer, decision);

    await client.callTool({
      name: "log_to_crm",
      arguments: {
        messageId: msg.id,
        customerId: customer?.id ?? null,
        category: decision.category,
        urgency: decision.urgency,
        needsHuman: decision.needsHuman,
        draftReply: reply,
        reason: decision.reason,
      } satisfies CrmLogEntry,
    });

    if (decision.needsHuman) flagged++;
    if (decision.urgency === "high" && !mostUrgent) {
      mostUrgent = { id: msg.id, reason: decision.reason };
    }

    const flag = decision.needsHuman ? "  ⚠ HUMAN" : "";
    console.log(
      `${msg.id}  [${decision.category}/${decision.urgency}]${flag}  ${customer?.name ?? msg.fromName}`,
    );
    console.log(`   ↳ ${decision.reason}`);
  }

  console.log(
    `\nTriaged ${queue.length} messages — ${flagged} flagged for a human.` +
      (mostUrgent ? `\nMost urgent: ${mostUrgent.id} — ${mostUrgent.reason}` : ""),
  );
  console.log("Decisions written to data/crm_log.csv");

  await client.close();
}
