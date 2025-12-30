import Database from "better-sqlite3";
import type { Logger } from "../logging/logger.js";

export function initDatabase(dbPath: string, logger: Logger): Database.Database {
  const db = new Database(dbPath);

  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  runMigrations(db, logger);

  return db;
}

function runMigrations(db: Database.Database, logger: Logger) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  const rows = db.prepare("SELECT version FROM schema_migrations").all() as Array<{ version: number }>;
  const applied = new Set(rows.map((r) => r.version));

  const migrations: Array<{ version: number; sql: string }> = [
    {
      version: 1,
      sql: `
        CREATE TABLE messages (
          id TEXT PRIMARY KEY,
          direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound-api')),
          from_number TEXT NOT NULL,
          to_number TEXT NOT NULL,
          body TEXT NOT NULL,
          status TEXT NOT NULL,
          client_message_id TEXT,
          external_id TEXT,
          external_source TEXT,
          account_sid TEXT NOT NULL DEFAULT 'AC_default',
          date_created TEXT NOT NULL,
          date_updated TEXT NOT NULL,
          raw_payload TEXT
        );

        CREATE INDEX idx_messages_direction ON messages(direction);
        CREATE INDEX idx_messages_to ON messages(to_number);
        CREATE INDEX idx_messages_from ON messages(from_number);
        CREATE INDEX idx_messages_date_created ON messages(date_created);
        CREATE UNIQUE INDEX idx_messages_external_unique
          ON messages(external_source, external_id)
          WHERE external_id IS NOT NULL;
        CREATE UNIQUE INDEX idx_messages_client_id
          ON messages(client_message_id)
          WHERE client_message_id IS NOT NULL;
      `,
    },
    {
      version: 2,
      sql: `
        CREATE TABLE webhook_deliveries (
          id TEXT PRIMARY KEY,
          message_id TEXT NOT NULL REFERENCES messages(id),
          target_url TEXT NOT NULL,
          payload TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('pending', 'delivered', 'failed', 'dead')),
          attempt_count INTEGER NOT NULL DEFAULT 0,
          last_attempt_at TEXT,
          next_attempt_at TEXT,
          last_error TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX idx_webhook_deliveries_status_next
          ON webhook_deliveries(status, next_attempt_at);
        CREATE INDEX idx_webhook_deliveries_message_id
          ON webhook_deliveries(message_id);
      `,
    },
  ];

  for (const migration of migrations) {
    if (!applied.has(migration.version)) {
      logger.info({ version: migration.version }, "Running migration");
      db.exec(migration.sql);
      db.prepare("INSERT INTO schema_migrations (version) VALUES (?)").run(migration.version);
    }
  }
}
