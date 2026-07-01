// Shared types for the Northgate Auto ops-agent demo.
// Kept deliberately small — the MCP server, the agent, and the dry-run
// orchestrator all import from here so the data contract stays in one place.

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  vehicle: string;
  plate: string;
  tags: string[];
}

export interface ServiceRecord {
  date: string;
  service: string;
  amount: number;
  notes: string;
}

export interface ServiceHistory {
  customerId: string;
  records: ServiceRecord[];
}

export interface QueueMessage {
  id: string;
  receivedAt: string;
  channel: "web-form" | "facebook" | "email";
  fromName: string;
  fromContact: string;
  body: string;
}

// What the agent writes back to the CRM via the `log_to_crm` tool.
export interface CrmLogEntry {
  messageId: string;
  customerId: string | null;
  category: string;
  urgency: "low" | "medium" | "high";
  needsHuman: boolean;
  draftReply: string;
  reason: string;
}
