// Northgate Auto — custom MCP server.
//
// Exposes the service desk's CRM + knowledge base as Model Context Protocol
// tools over stdio. Because it speaks plain MCP, the SAME server can be used by:
//   - the Claude Agent SDK loop in this repo (src/agent/run.ts),
//   - Claude Code / Cowork (add it to your MCP config),
//   - Claude Desktop, or any other MCP client.
//
// Tools:
//   lookup_customer       — find a customer by name / email / phone / plate / id
//   get_service_history   — recent service records for a customer
//   list_overnight_queue  — inbound messages waiting for triage
//   search_knowledge_base — pricing + escalation rules to ground replies
//   log_to_crm            — write a structured triage decision back to the CRM

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  lookupCustomer,
  getServiceHistory,
  getOvernightQueue,
  searchKnowledgeBase,
  logToCrm,
} from "./data.js";

const server = new McpServer({
  name: "northgate-ops",
  version: "1.0.0",
});

// Helper: MCP tool results are content blocks. We return JSON as text so any
// client (LLM or test harness) can parse it.
const json = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});

server.registerTool(
  "lookup_customer",
  {
    title: "Look up a customer",
    description:
      "Find a Northgate Auto customer by name, email, phone, plate, or customer id. " +
      "Returns the customer record (including vehicle) or null if there is no match.",
    inputSchema: {
      query: z
        .string()
        .describe("A name, email, phone number, plate, or customer id to search for."),
    },
  },
  async ({ query }) => json(lookupCustomer(query)),
);

server.registerTool(
  "get_service_history",
  {
    title: "Get service history",
    description:
      "Return a customer's past service records (most recent first) given their customer id.",
    inputSchema: {
      customerId: z.string().describe("The customer id, e.g. C-1042."),
    },
  },
  async ({ customerId }) => json(getServiceHistory(customerId)),
);

server.registerTool(
  "list_overnight_queue",
  {
    title: "List the overnight message queue",
    description:
      "Return all inbound customer messages (web form, Facebook, email) received " +
      "overnight that are waiting to be triaged.",
    inputSchema: {},
  },
  async () => json(getOvernightQueue()),
);

server.registerTool(
  "search_knowledge_base",
  {
    title: "Search the knowledge base",
    description:
      "Search Northgate Auto's internal knowledge base (service pricing ranges and " +
      "escalation rules). Use this to ground prices and to decide when to escalate. " +
      "Returns the matching source documents.",
    inputSchema: {
      query: z
        .string()
        .describe("What you need to look up, e.g. 'brake pad pricing' or 'overheating escalation'."),
    },
  },
  async ({ query }) => json(searchKnowledgeBase(query)),
);

server.registerTool(
  "log_to_crm",
  {
    title: "Log a triage decision to the CRM",
    description:
      "Write a structured triage decision back to the CRM. Call this once per " +
      "message after you have categorised it, drafted a reply, and decided whether " +
      "a human needs to take over.",
    inputSchema: {
      messageId: z.string(),
      customerId: z.string().nullable().describe("Matched customer id, or null if unknown."),
      category: z
        .string()
        .describe("e.g. booking, quote-request, complaint, parts-enquiry, safety."),
      urgency: z.enum(["low", "medium", "high"]),
      needsHuman: z
        .boolean()
        .describe("True if a senior advisor or manager must handle this before reply."),
      draftReply: z.string().describe("A ready-to-send draft reply for the customer."),
      reason: z.string().describe("One sentence explaining the triage decision."),
    },
  },
  async (entry) => json(logToCrm(entry)),
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Log to stderr (stdout is reserved for the MCP protocol stream).
  console.error("northgate-ops MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error starting northgate-ops MCP server:", err);
  process.exit(1);
});
