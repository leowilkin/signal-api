import type { FastifyRequest, FastifyReply, HookHandlerDoneFunction } from "fastify";

export function createAuthMiddleware(apiToken: string) {
  return function authMiddleware(
    request: FastifyRequest,
    reply: FastifyReply,
    done: HookHandlerDoneFunction
  ): void {
    const authHeader = request.headers.authorization || "";
    const [scheme, token] = authHeader.split(" ");

    if (scheme !== "Bearer" || token !== apiToken) {
      reply.code(401).send({ error: "Unauthorized" });
      return;
    }

    done();
  };
}
