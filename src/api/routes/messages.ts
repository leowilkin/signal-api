import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { z } from "zod";
import type { MessageService } from "../../services/messageService.js";
import { toMessageResponse } from "../../types/message.js";
import { createAuthMiddleware } from "../middleware/auth.js";

const sendMessageSchema = z.object({
  to: z.string().min(1),
  body: z.string().min(1),
  from: z.string().optional(),
  clientMessageId: z.string().optional(),
});

const listMessagesSchema = z.object({
  to: z.string().optional(),
  from: z.string().optional(),
  status: z.string().optional(),
  direction: z.enum(["inbound", "outbound-api"]).optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
  before: z.string().optional(),
});

interface MessagesDeps {
  messageService: MessageService;
  apiToken: string;
}

export function registerMessagesRoutes(app: FastifyInstance, deps: MessagesDeps): void {
  const authMiddleware = createAuthMiddleware(deps.apiToken);

  app.post(
    "/v1/messages",
    { preHandler: authMiddleware },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = sendMessageSchema.safeParse(request.body);
      if (!parseResult.success) {
        return reply.code(400).send({
          error: "Validation failed",
          details: parseResult.error.issues,
        });
      }

      try {
        const message = await deps.messageService.send(parseResult.data);
        return reply.code(201).send(toMessageResponse(message));
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : "Unknown error";
        return reply.code(502).send({ error: "Failed to send message", details: errorMessage });
      }
    }
  );

  app.get(
    "/v1/messages",
    { preHandler: authMiddleware },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parseResult = listMessagesSchema.safeParse(request.query);
      if (!parseResult.success) {
        return reply.code(400).send({
          error: "Validation failed",
          details: parseResult.error.issues,
        });
      }

      const messages = deps.messageService.list(parseResult.data);
      return reply.send({
        messages: messages.map(toMessageResponse),
        nextPageToken: null,
      });
    }
  );

  app.get<{ Params: { sid: string } }>(
    "/v1/messages/:sid",
    { preHandler: authMiddleware },
    async (request, reply) => {
      const { sid } = request.params;
      const message = deps.messageService.findById(sid);

      if (!message) {
        return reply.code(404).send({ error: "Message not found" });
      }

      return reply.send(toMessageResponse(message));
    }
  );
}
