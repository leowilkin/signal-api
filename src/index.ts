import { loadConfig } from "./config/index.js";
import { createLogger } from "./logging/logger.js";
import { initDatabase } from "./db/connection.js";
import { MessagesRepository } from "./db/repositories/messagesRepo.js";
import { WebhookDeliveriesRepository } from "./db/repositories/webhookDeliveriesRepo.js";
import { SignalClient } from "./services/signalClient.js";
import { MessageService } from "./services/messageService.js";
import { WebhookService } from "./services/webhookService.js";
import { PollingService } from "./services/pollingService.js";
import { createServer } from "./api/server.js";

async function main() {
  const config = loadConfig();
  const logger = createLogger(config.logLevel);

  logger.info("Starting Signal Webhook Bridge");

  const db = initDatabase(config.dbPath, logger);
  const messagesRepo = new MessagesRepository(db);
  const webhookDeliveriesRepo = new WebhookDeliveriesRepository(db);

  const signalClient = new SignalClient(
    config.signalApiBaseUrl,
    config.signalAccountNumber,
    config.requestTimeoutMs,
    logger
  );

  const webhookService = new WebhookService(
    webhookDeliveriesRepo,
    config.webhookUrl,
    config.webhookHmacSecret,
    config.webhookMaxAttempts,
    config.webhookInitialBackoffMs,
    config.webhookBackoffFactor,
    config.requestTimeoutMs,
    logger
  );

  const messageService = new MessageService(signalClient, messagesRepo, config.signalAccountNumber, logger);

  const pollingService = new PollingService(
    signalClient,
    messagesRepo,
    webhookService,
    config.signalAccountNumber,
    config.pollIntervalMs,
    logger
  );

  const server = createServer({
    config,
    logger,
    db,
    signalClient,
    messageService,
    pollingService,
  });

  pollingService.start();
  webhookService.startWorker();

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down");
    pollingService.stop();
    webhookService.stopWorker();
    await server.close();
    db.close();
    process.exit(0);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  try {
    await server.listen({ port: config.port, host: "0.0.0.0" });
    logger.info({ port: config.port }, "Server listening");
  } catch (err) {
    logger.error({ err }, "Failed to start server");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
