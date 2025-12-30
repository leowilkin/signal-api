import { v4 as uuidv4 } from "uuid";
import { request } from "undici";
import type { Logger } from "../logging/logger.js";
import type { WebhookDeliveriesRepository } from "../db/repositories/webhookDeliveriesRepo.js";
import type { Message } from "../types/message.js";
import type { WebhookDelivery, WebhookPayload } from "../types/webhook.js";
import { signPayload } from "./hmac.js";

export class WebhookService {
  private intervalId: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(
    private deliveriesRepo: WebhookDeliveriesRepository,
    private webhookUrl: string,
    private hmacSecret: string,
    private maxAttempts: number,
    private initialBackoffMs: number,
    private backoffFactor: number,
    private timeoutMs: number,
    private logger: Logger
  ) {}

  startWorker(intervalMs: number = 5000): void {
    if (this.intervalId) return;

    this.logger.info({ intervalMs }, "Starting webhook worker");

    this.intervalId = setInterval(() => {
      this.processQueue();
    }, intervalMs);
  }

  stopWorker(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      this.logger.info("Webhook worker stopped");
    }
  }

  async enqueue(message: Message): Promise<void> {
    const payload: WebhookPayload = {
      sid: message.id,
      accountSid: message.accountSid,
      from: message.fromNumber,
      to: message.toNumber,
      body: message.body,
      direction: message.direction,
      timestamp: message.dateCreated,
      raw: message.rawPayload ? JSON.parse(message.rawPayload) : undefined,
    };

    const now = new Date().toISOString();
    const delivery: WebhookDelivery = {
      id: `WE_${uuidv4()}`,
      messageId: message.id,
      targetUrl: this.webhookUrl,
      payload: JSON.stringify(payload),
      status: "pending",
      attemptCount: 0,
      lastAttemptAt: null,
      nextAttemptAt: now,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };

    this.deliveriesRepo.insert(delivery);
    this.logger.debug({ deliveryId: delivery.id, messageId: message.id }, "Webhook enqueued");
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const now = new Date().toISOString();
      const pending = this.deliveriesRepo.findPendingDue(now, 10);

      for (const delivery of pending) {
        await this.attemptDelivery(delivery);
      }
    } catch (err) {
      this.logger.error({ err }, "Webhook queue processing error");
    } finally {
      this.isProcessing = false;
    }
  }

  private async attemptDelivery(delivery: WebhookDelivery): Promise<void> {
    const attemptCount = delivery.attemptCount + 1;
    const { timestamp, signature } = signPayload(delivery.payload, this.hmacSecret);

    this.logger.debug(
      { deliveryId: delivery.id, attempt: attemptCount, url: delivery.targetUrl },
      "Attempting webhook delivery"
    );

    try {
      const response = await request(delivery.targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Signal-Signature": signature,
          "X-Signal-Timestamp": timestamp,
        },
        body: delivery.payload,
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (response.statusCode >= 200 && response.statusCode < 300) {
        this.deliveriesRepo.markDelivered(delivery.id);
        this.logger.info({ deliveryId: delivery.id, statusCode: response.statusCode }, "Webhook delivered");
      } else {
        const errorBody = await response.body.text();
        this.handleFailure(delivery, attemptCount, `HTTP ${response.statusCode}: ${errorBody}`);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.handleFailure(delivery, attemptCount, errorMessage);
    }
  }

  private handleFailure(delivery: WebhookDelivery, attemptCount: number, error: string): void {
    if (attemptCount >= this.maxAttempts) {
      this.deliveriesRepo.markFailed(delivery.id, error, attemptCount, null, "dead");
      this.logger.error(
        { deliveryId: delivery.id, attempts: attemptCount, error },
        "Webhook permanently failed"
      );
    } else {
      const backoffMs = this.initialBackoffMs * Math.pow(this.backoffFactor, attemptCount - 1);
      const jitter = Math.random() * 1000;
      const nextAttemptAt = new Date(Date.now() + backoffMs + jitter).toISOString();

      this.deliveriesRepo.markFailed(delivery.id, error, attemptCount, nextAttemptAt, "pending");
      this.logger.warn(
        { deliveryId: delivery.id, attempt: attemptCount, nextAttemptAt, error },
        "Webhook delivery failed, will retry"
      );
    }
  }
}
