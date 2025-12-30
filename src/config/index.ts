import { z } from "zod";

const configSchema = z.object({
  port: z.coerce.number().default(8080),
  logLevel: z.enum(["debug", "info", "warn", "error"]).default("info"),
  apiAuthToken: z.string().min(1),
  signalApiBaseUrl: z.string().url(),
  signalAccountNumber: z.string().min(1),
  dbPath: z.string().default("/data/bridge.sqlite"),
  pollIntervalMs: z.coerce.number().default(5000),
  webhookUrl: z.string().url(),
  webhookHmacSecret: z.string().min(1),
  webhookMaxAttempts: z.coerce.number().default(5),
  webhookInitialBackoffMs: z.coerce.number().default(10000),
  webhookBackoffFactor: z.coerce.number().default(3),
  requestTimeoutMs: z.coerce.number().default(30000),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(): Config {
  const result = configSchema.safeParse({
    port: process.env.PORT,
    logLevel: process.env.LOG_LEVEL,
    apiAuthToken: process.env.API_AUTH_TOKEN,
    signalApiBaseUrl: process.env.SIGNAL_API_BASE_URL,
    signalAccountNumber: process.env.SIGNAL_ACCOUNT_NUMBER,
    dbPath: process.env.DB_PATH,
    pollIntervalMs: process.env.POLL_INTERVAL_MS,
    webhookUrl: process.env.WEBHOOK_URL,
    webhookHmacSecret: process.env.WEBHOOK_HMAC_SECRET,
    webhookMaxAttempts: process.env.WEBHOOK_MAX_ATTEMPTS,
    webhookInitialBackoffMs: process.env.WEBHOOK_INITIAL_BACKOFF_MS,
    webhookBackoffFactor: process.env.WEBHOOK_BACKOFF_FACTOR,
    requestTimeoutMs: process.env.REQUEST_TIMEOUT_MS,
  });

  if (!result.success) {
    console.error("Configuration validation failed:");
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join(".")}: ${issue.message}`);
    }
    process.exit(1);
  }

  return result.data;
}
