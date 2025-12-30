import type { FastifyInstance } from "fastify";
import type { SignalClient } from "../../services/signalClient.js";
import type { PollingService } from "../../services/pollingService.js";
import type Database from "better-sqlite3";

interface HealthDeps {
  db: Database.Database;
  signalClient: SignalClient;
  pollingService: PollingService;
}

export function registerHealthRoutes(app: FastifyInstance, deps: HealthDeps): void {
  app.get("/health/live", async (_request, reply) => {
    return reply.send({ status: "ok" });
  });

  app.get("/health/ready", async (_request, reply) => {
    const checks: Record<string, string> = {};
    let allOk = true;

    try {
      deps.db.prepare("SELECT 1").get();
      checks.db = "ok";
    } catch {
      checks.db = "error";
      allOk = false;
    }

    const signalOk = await deps.signalClient.healthCheck();
    checks.signalApi = signalOk ? "ok" : "error";
    if (!signalOk) allOk = false;

    const pollStatus = deps.pollingService.getStatus();
    checks.poller = pollStatus.isHealthy ? "ok" : "degraded";
    if (!pollStatus.isHealthy) allOk = false;

    const status = allOk ? "ok" : "degraded";
    const statusCode = allOk ? 200 : 503;

    return reply.code(statusCode).send({
      status,
      checks,
      lastPollAt: pollStatus.lastPollAt?.toISOString() ?? null,
      consecutiveErrors: pollStatus.consecutiveErrors,
    });
  });
}
