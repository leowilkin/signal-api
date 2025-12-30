export interface WebhookDelivery {
  id: string;
  messageId: string;
  targetUrl: string;
  payload: string;
  status: "pending" | "delivered" | "failed" | "dead";
  attemptCount: number;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookPayload {
  sid: string;
  accountSid: string;
  from: string;
  to: string;
  body: string;
  direction: string;
  timestamp: string;
  raw?: unknown;
}
