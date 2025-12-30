import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import type { Config } from "../config/index.js";
import type { Logger } from "../logging/logger.js";
import type { SignalClient } from "../services/signalClient.js";
import type { MessageService } from "../services/messageService.js";
import type { PollingService } from "../services/pollingService.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerMessagesRoutes } from "./routes/messages.js";
import { registerAdminRoutes } from "./routes/admin.js";

interface ServerDeps {
  config: Config;
  logger: Logger;
  db: Database.Database;
  signalClient: SignalClient;
  messageService: MessageService;
  pollingService: PollingService;
}

export function createServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({
    logger: {
      level: deps.logger.level,
    },
  });

  app.setErrorHandler((error, _request, reply) => {
    deps.logger.error({ err: error }, "Unhandled error");
    reply.code(500).send({ error: "Internal server error" });
  });

  registerHealthRoutes(app, {
    db: deps.db,
    signalClient: deps.signalClient,
    pollingService: deps.pollingService,
  });

  registerMessagesRoutes(app, {
    messageService: deps.messageService,
    apiToken: deps.config.apiAuthToken,
  });

  registerAdminRoutes(app, {
    signalClient: deps.signalClient,
    config: deps.config,
  });

  return app;
}
