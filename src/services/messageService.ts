import { v4 as uuidv4 } from "uuid";
import type { Logger } from "../logging/logger.js";
import type { SignalClient } from "./signalClient.js";
import type { MessagesRepository } from "../db/repositories/messagesRepo.js";
import type { Message } from "../types/message.js";

export interface SendMessageRequest {
  to: string;
  body: string;
  from?: string;
  clientMessageId?: string;
}

export class MessageService {
  constructor(
    private signalClient: SignalClient,
    private messagesRepo: MessagesRepository,
    private accountNumber: string,
    private logger: Logger
  ) {}

  async send(req: SendMessageRequest): Promise<Message> {
    const fromNumber = req.from || this.accountNumber;

    if (req.clientMessageId) {
      const existing = this.messagesRepo.findByClientMessageId(req.clientMessageId);
      if (existing) {
        this.logger.debug({ clientMessageId: req.clientMessageId }, "Returning existing message (idempotency)");
        return existing;
      }
    }

    const now = new Date().toISOString();
    const message: Message = {
      id: `SM_${uuidv4()}`,
      direction: "outbound-api",
      fromNumber,
      toNumber: req.to,
      body: req.body,
      status: "queued",
      clientMessageId: req.clientMessageId || null,
      externalId: null,
      externalSource: "signal-cli-rest-api",
      accountSid: "AC_default",
      dateCreated: now,
      dateUpdated: now,
      rawPayload: null,
    };

    this.messagesRepo.insert(message);
    this.logger.info({ messageId: message.id, to: req.to }, "Message queued");

    try {
      const result = await this.signalClient.sendMessage(req.to, req.body);
      this.messagesRepo.updateStatus(message.id, "sent", result.timestamp);
      message.status = "sent";
      message.externalId = result.timestamp;
      this.logger.info({ messageId: message.id }, "Message sent");
    } catch (err) {
      this.messagesRepo.updateStatus(message.id, "failed");
      message.status = "failed";
      this.logger.error({ messageId: message.id, err }, "Message send failed");
      throw err;
    }

    return message;
  }

  findById(id: string): Message | null {
    return this.messagesRepo.findById(id);
  }

  list(options: {
    direction?: string;
    to?: string;
    from?: string;
    status?: string;
    limit?: number;
    before?: string;
  }): Message[] {
    return this.messagesRepo.list(options);
  }
}
