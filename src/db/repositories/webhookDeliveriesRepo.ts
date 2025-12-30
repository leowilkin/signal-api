import type Database from "better-sqlite3";
import type { WebhookDelivery } from "../../types/webhook.js";

interface DeliveryRow {
  id: string;
  message_id: string;
  target_url: string;
  payload: string;
  status: string;
  attempt_count: number;
  last_attempt_at: string | null;
  next_attempt_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function rowToDelivery(row: DeliveryRow): WebhookDelivery {
  return {
    id: row.id,
    messageId: row.message_id,
    targetUrl: row.target_url,
    payload: row.payload,
    status: row.status as WebhookDelivery["status"],
    attemptCount: row.attempt_count,
    lastAttemptAt: row.last_attempt_at,
    nextAttemptAt: row.next_attempt_at,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WebhookDeliveriesRepository {
  constructor(private db: Database.Database) {}

  insert(delivery: WebhookDelivery): void {
    this.db
      .prepare(
        `
      INSERT INTO webhook_deliveries (
        id, message_id, target_url, payload, status,
        attempt_count, last_attempt_at, next_attempt_at, last_error,
        created_at, updated_at
      ) VALUES (
        @id, @messageId, @targetUrl, @payload, @status,
        @attemptCount, @lastAttemptAt, @nextAttemptAt, @lastError,
        @createdAt, @updatedAt
      )
    `
      )
      .run({
        id: delivery.id,
        messageId: delivery.messageId,
        targetUrl: delivery.targetUrl,
        payload: delivery.payload,
        status: delivery.status,
        attemptCount: delivery.attemptCount,
        lastAttemptAt: delivery.lastAttemptAt,
        nextAttemptAt: delivery.nextAttemptAt,
        lastError: delivery.lastError,
        createdAt: delivery.createdAt,
        updatedAt: delivery.updatedAt,
      });
  }

  findPendingDue(now: string, limit: number = 10): WebhookDelivery[] {
    const rows = this.db
      .prepare(
        `
      SELECT * FROM webhook_deliveries
      WHERE status = 'pending' AND next_attempt_at <= ?
      ORDER BY next_attempt_at ASC
      LIMIT ?
    `
      )
      .all(now, limit) as DeliveryRow[];

    return rows.map(rowToDelivery);
  }

  markDelivered(id: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `
      UPDATE webhook_deliveries
      SET status = 'delivered', last_attempt_at = ?, updated_at = ?
      WHERE id = ?
    `
      )
      .run(now, now, id);
  }

  markFailed(
    id: string,
    error: string,
    attemptCount: number,
    nextAttemptAt: string | null,
    status: "pending" | "dead"
  ): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `
      UPDATE webhook_deliveries
      SET status = ?, last_error = ?, attempt_count = ?,
          last_attempt_at = ?, next_attempt_at = ?, updated_at = ?
      WHERE id = ?
    `
      )
      .run(status, error, attemptCount, now, nextAttemptAt, now, id);
  }

  findById(id: string): WebhookDelivery | null {
    const row = this.db
      .prepare("SELECT * FROM webhook_deliveries WHERE id = ?")
      .get(id) as DeliveryRow | undefined;
    return row ? rowToDelivery(row) : null;
  }
}
