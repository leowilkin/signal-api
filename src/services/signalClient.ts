import { request } from "undici";
import type { Logger } from "../logging/logger.js";

export interface SignalMessage {
  envelope: {
    source?: string;
    sourceNumber?: string;
    sourceUuid?: string;
    sourceName?: string;
    timestamp?: number;
    dataMessage?: {
      timestamp?: number;
      message?: string;
      groupInfo?: unknown;
      attachments?: Array<{
        contentType?: string;
        filename?: string;
        id?: string;
        size?: number;
      }>;
    };
    syncMessage?: {
      sentMessage?: {
        destination?: string;
        destinationNumber?: string;
        timestamp?: number;
        message?: string;
      };
    };
    typingMessage?: unknown;
    receiptMessage?: unknown;
  };
  account?: string;
}

export interface SendMessageResult {
  timestamp: string;
}

export class SignalClient {
  constructor(
    private baseUrl: string,
    private accountNumber: string,
    private timeoutMs: number,
    private logger: Logger
  ) {}

  async sendMessage(to: string, body: string): Promise<SendMessageResult> {
    const url = `${this.baseUrl}/v2/send`;

    this.logger.debug({ to, bodyLength: body.length }, "Sending Signal message");

    const response = await request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        number: this.accountNumber,
        recipients: [to],
        message: body,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (response.statusCode >= 400) {
      const errorBody = await response.body.text();
      this.logger.error({ statusCode: response.statusCode, errorBody }, "Signal API error");
      throw new Error(`Signal API error: ${response.statusCode} - ${errorBody}`);
    }

    const result = (await response.body.json()) as { timestamp?: string };
    return { timestamp: result.timestamp ?? Date.now().toString() };
  }

  async receiveMessages(): Promise<SignalMessage[]> {
    const url = `${this.baseUrl}/v1/receive/${encodeURIComponent(this.accountNumber)}`;

    this.logger.debug("Polling for messages");

    const response = await request(url, {
      method: "GET",
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (response.statusCode >= 400) {
      const errorBody = await response.body.text();
      this.logger.error({ statusCode: response.statusCode, errorBody }, "Signal receive error");
      throw new Error(`Signal receive error: ${response.statusCode} - ${errorBody}`);
    }

    const messages = (await response.body.json()) as SignalMessage[];
    return messages;
  }

  async healthCheck(): Promise<boolean> {
    try {
      const url = `${this.baseUrl}/v1/about`;
      const response = await request(url, {
        method: "GET",
        signal: AbortSignal.timeout(5000),
      });
      return response.statusCode === 200;
    } catch {
      return false;
    }
  }

  async getQrLinkUrl(deviceName: string): Promise<string> {
    return `${this.baseUrl}/v1/qrcodelink?device_name=${encodeURIComponent(deviceName)}`;
  }

  async listAccounts(): Promise<string[]> {
    const url = `${this.baseUrl}/v1/accounts`;
    const response = await request(url, {
      method: "GET",
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (response.statusCode >= 400) {
      return [];
    }

    const accounts = (await response.body.json()) as string[];
    return accounts;
  }
}
