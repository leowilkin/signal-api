import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { SignalClient } from "../../services/signalClient.js";
import type { Config } from "../../config/index.js";
import { createAuthMiddleware } from "../middleware/auth.js";

interface AdminDeps {
  signalClient: SignalClient;
  config: Config;
}

export function registerAdminRoutes(app: FastifyInstance, deps: AdminDeps): void {
  const authMiddleware = createAuthMiddleware(deps.config.apiAuthToken);

  app.get(
    "/v1/admin/link",
    { preHandler: authMiddleware },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const qrUrl = await deps.signalClient.getQrLinkUrl("signal-webhook-bridge");
      return reply.send({
        message: "Open the QR code URL in a browser and scan with your Signal app under Settings > Linked Devices",
        qrCodeUrl: qrUrl,
      });
    }
  );

  app.get(
    "/v1/admin/accounts",
    { preHandler: authMiddleware },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      const accounts = await deps.signalClient.listAccounts();
      return reply.send({ accounts });
    }
  );

  app.get(
    "/v1/config/webhook",
    { preHandler: authMiddleware },
    async (_request: FastifyRequest, reply: FastifyReply) => {
      return reply.send({
        url: deps.config.webhookUrl,
        hmacSecretConfigured: !!deps.config.webhookHmacSecret,
      });
    }
  );
}
