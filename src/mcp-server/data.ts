// Thin data-access layer behind the MCP tools.
//
// In a real deployment these functions would hit a CRM (HubSpot, a DMS, a
// database). Here they read local JSON / markdown — the same "thin seam"
// pattern as the other Northgate Auto demos, so the tool surface is identical
// to what a production version would expose.

import { readFileSync, appendFileSync, existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type {
  Customer,
  ServiceHistory,
  QueueMessage,
  CrmLogEntry,
} from "../shared/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
// dist/mcp-server -> project root
const ROOT = join(__dirname, "..", "..");
const DATA = join(ROOT, "data");
const KNOWLEDGE = join(ROOT, "knowledge");
const CRM_LOG = join(DATA, "crm_log.csv");

function loadJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(DATA, file), "utf8")) as T;
}

const customers = loadJson<Customer[]>("customers.json");
const histories = loadJson<ServiceHistory[]>("service_history.json");

/** Look up a customer by id, name, email, phone, or plate (case-insensitive substring). */
export function lookupCustomer(query: string): Customer | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    customers.find((c) =>
      [c.id, c.name, c.email, c.phone, c.plate].some((f) =>
        f.toLowerCase().includes(q),
      ),
    ) ?? null
  );
}

/** Return a customer's service history, most recent first. */
export function getServiceHistory(customerId: string): ServiceHistory["records"] {
  const h = histories.find((x) => x.customerId === customerId);
  if (!h) return [];
  return [...h.records].sort((a, b) => b.date.localeCompare(a.date));
}

/** Read the inbound overnight message queue. */
export function getOvernightQueue(): QueueMessage[] {
  return loadJson<QueueMessage[]>("overnight_queue.json");
}

const KB_FILES: Record<string, string> = {
  pricing: "pricing.md",
  "escalation-rules": "escalation-rules.md",
};

/**
 * Search the knowledge base. Returns the matching documents (whole files —
 * small enough to ground a reply) plus which files matched the query terms.
 */
export function searchKnowledgeBase(query: string): {
  matchedFiles: string[];
  content: string;
} {
  const q = query.toLowerCase();
  const matched: string[] = [];
  const blocks: string[] = [];
  for (const [key, file] of Object.entries(KB_FILES)) {
    const text = readFileSync(join(KNOWLEDGE, file), "utf8");
    // Match on the topic key or any word from the query appearing in the doc.
    const hit =
      q.includes(key.split("-")[0]) ||
      q
        .split(/\s+/)
        .filter((w) => w.length > 3)
        .some((w) => text.toLowerCase().includes(w));
    if (hit) {
      matched.push(file);
      blocks.push(`# Source: ${file}\n\n${text}`);
    }
  }
  // If nothing matched, return all KB so the agent can still ground itself.
  if (matched.length === 0) {
    for (const file of Object.values(KB_FILES)) {
      blocks.push(`# Source: ${file}\n\n${readFileSync(join(KNOWLEDGE, file), "utf8")}`);
    }
  }
  return { matchedFiles: matched, content: blocks.join("\n\n---\n\n") };
}

/** Append a structured triage decision to the CRM log (CSV). Returns the row written. */
export function logToCrm(entry: CrmLogEntry): { written: true; file: string } {
  if (!existsSync(CRM_LOG)) {
    writeFileSync(
      CRM_LOG,
      "loggedAt,messageId,customerId,category,urgency,needsHuman,reason,draftReply\n",
      "utf8",
    );
  }
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
  const row =
    [
      new Date().toISOString(),
      entry.messageId,
      entry.customerId ?? "",
      entry.category,
      entry.urgency,
      String(entry.needsHuman),
      entry.reason,
      entry.draftReply,
    ]
      .map(esc)
      .join(",") + "\n";
  appendFileSync(CRM_LOG, row, "utf8");
  return { written: true, file: CRM_LOG };
}
