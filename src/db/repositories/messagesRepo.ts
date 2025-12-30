import type Database from "better-sqlite3";
import type { Message } from "../../types/message.js";

interface MessageRow {
  id: string;
  direction: string;
  from_number: string;
  to_number: string;
  body: string;
  status: string;
  client_message_id: string | null;
  external_id: string | null;
  external_source: string | null;
  account_sid: string;
  date_created: string;
  date_updated: string;
  raw_payload: string | null;
}

function rowToMessage(row: MessageRow): Message {
  return {
    id: row.id,
    direction: row.direction as "inbound" | "outbound-api",
    fromNumber: row.from_number,
    toNumber: row.to_number,
    body: row.body,
    status: row.status,
    clientMessageId: row.client_message_id,
    externalId: row.external_id,
    externalSource: row.external_source,
    accountSid: row.account_sid,
    dateCreated: row.date_created,
    dateUpdated: row.date_updated,
    rawPayload: row.raw_payload,
  };
}

export class MessagesRepository {
  constructor(private db: Database.Database) {}

  insert(message: Message): boolean {
    const stmt = this.db.prepare(`
      INSERT INTO messages (
        id, direction, from_number, to_number, body, status,
        client_message_id, external_id, external_source, account_sid,
        date_created, date_updated, raw_payload
      ) VALUES (
        @id, @direction, @fromNumber, @toNumber, @body, @status,
        @clientMessageId, @externalId, @externalSource, @accountSid,
        @dateCreated, @dateUpdated, @rawPayload
      )
    `);

    try {
      stmt.run({
        id: message.id,
        direction: message.direction,
        fromNumber: message.fromNumber,
        toNumber: message.toNumber,
        body: message.body,
        status: message.status,
        clientMessageId: message.clientMessageId,
        externalId: message.externalId,
        externalSource: message.externalSource,
        accountSid: message.accountSid,
        dateCreated: message.dateCreated,
        dateUpdated: message.dateUpdated,
        rawPayload: message.rawPayload,
      });
      return true;
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes("UNIQUE constraint failed")) {
        return false;
      }
      throw err;
    }
  }

  updateStatus(id: string, status: string, externalId?: string): void {
    const now = new Date().toISOString();
    if (externalId) {
      this.db
        .prepare("UPDATE messages SET status = ?, external_id = ?, date_updated = ? WHERE id = ?")
        .run(status, externalId, now, id);
    } else {
      this.db
        .prepare("UPDATE messages SET status = ?, date_updated = ? WHERE id = ?")
        .run(status, now, id);
    }
  }

  findById(id: string): Message | null {
    const row = this.db.prepare("SELECT * FROM messages WHERE id = ?").get(id) as MessageRow | undefined;
    return row ? rowToMessage(row) : null;
  }

  findByClientMessageId(clientMessageId: string): Message | null {
    const row = this.db
      .prepare("SELECT * FROM messages WHERE client_message_id = ?")
      .get(clientMessageId) as MessageRow | undefined;
    return row ? rowToMessage(row) : null;
  }

  list(options: {
    direction?: string;
    to?: string;
    from?: string;
    status?: string;
    limit?: number;
    before?: string;
  }): Message[] {
    const conditions: string[] = [];
    const params: Record<string, unknown> = {};

    if (options.direction) {
      conditions.push("direction = @direction");
      params.direction = options.direction;
    }
    if (options.to) {
      conditions.push("to_number = @to");
      params.to = options.to;
    }
    if (options.from) {
      conditions.push("from_number = @from");
      params.from = options.from;
    }
    if (options.status) {
      conditions.push("status = @status");
      params.status = options.status;
    }
    if (options.before) {
      conditions.push("date_created < @before");
      params.before = options.before;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = options.limit ?? 50;

    const rows = this.db
      .prepare(`SELECT * FROM messages ${whereClause} ORDER BY date_created DESC LIMIT ${limit}`)
      .all(params) as MessageRow[];

    return rows.map(rowToMessage);
  }
}
