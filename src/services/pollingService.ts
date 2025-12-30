import { v4 as uuidv4 } from "uuid";
import type { Logger } from "../logging/logger.js";
import type { SignalClient, SignalMessage } from "./signalClient.js";
import type { MessagesRepository } from "../db/repositories/messagesRepo.js";
import type { WebhookService } from "./webhookService.js";
import type { Message } from "../types/message.js";

export class PollingService {
  private intervalId: NodeJS.Timeout | null = null;
  private isPolling = false;
  private lastPollAt: Date | null = null;
  private consecutiveErrors = 0;

  constructor(
    private signalClient: SignalClient,
    private messagesRepo: MessagesRepository,
    private webhookService: WebhookService,
    private accountNumber: string,
    private pollIntervalMs: number,
    private logger: Logger
  ) {}

  start(): void {
    if (this.intervalId) return;

    this.logger.info({ intervalMs: this.pollIntervalMs }, "Starting polling service");

    this.poll();

    this.intervalId = setInterval(() => {
      this.poll();
    }, this.pollIntervalMs);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      this.logger.info("Polling service stopped");
    }
  }

  getStatus(): { lastPollAt: Date | null; consecutiveErrors: number; isHealthy: boolean } {
    const isHealthy = this.consecutiveErrors < 5;
    return { lastPollAt: this.lastPollAt, consecutiveErrors: this.consecutiveErrors, isHealthy };
  }

  private async poll(): Promise<void> {
    if (this.isPolling) {
      this.logger.debug("Poll already in progress, skipping");
      return;
    }

    this.isPolling = true;

    try {
      const messages = await this.signalClient.receiveMessages();
      this.lastPollAt = new Date();
      this.consecutiveErrors = 0;

      for (const signalMsg of messages) {
        await this.processMessage(signalMsg);
      }

      if (messages.length > 0) {
        this.logger.info({ count: messages.length }, "Processed messages");
      }
    } catch (err) {
      this.consecutiveErrors++;
      const errorMessage = err instanceof Error ? err.message : String(err);
      
      if (errorMessage.includes("not registered")) {
        if (this.consecutiveErrors === 1 || this.consecutiveErrors % 60 === 0) {
          this.logger.warn("Signal account not registered. Link your account via /v1/admin/link");
        }
      } else {
        this.logger.error({ err, consecutiveErrors: this.consecutiveErrors }, "Polling error");
      }
    } finally {
      this.isPolling = false;
    }
  }

  private async processMessage(signalMsg: SignalMessage): Promise<void> {
    const dataMessage = signalMsg.envelope?.dataMessage;
    if (!dataMessage?.message) {
      return;
    }

    const externalId = this.buildExternalId(signalMsg);
    const fromNumber =
      signalMsg.envelope?.sourceNumber || signalMsg.envelope?.source || signalMsg.envelope?.sourceUuid || "unknown";
    const now = new Date().toISOString();

    const message: Message = {
      id: `SM_${uuidv4()}`,
      direction: "inbound",
      fromNumber,
      toNumber: this.accountNumber,
      body: dataMessage.message,
      status: "received",
      clientMessageId: null,
      externalId,
      externalSource: "signal-cli-rest-api",
      accountSid: "AC_default",
      dateCreated: now,
      dateUpdated: now,
      rawPayload: JSON.stringify(signalMsg),
    };

    const inserted = this.messagesRepo.insert(message);
    if (!inserted) {
      this.logger.debug({ externalId }, "Duplicate message skipped");
      return;
    }

    this.logger.info({ messageId: message.id, from: fromNumber }, "New inbound message");

    await this.webhookService.enqueue(message);
  }

  private buildExternalId(msg: SignalMessage): string {
    const timestamp = msg.envelope?.dataMessage?.timestamp || msg.envelope?.timestamp || Date.now();
    const source = msg.envelope?.sourceUuid || msg.envelope?.sourceNumber || msg.envelope?.source || "unknown";
    return `${source}:${timestamp}`;
  }
}
