import crypto from "node:crypto";

export interface SignatureResult {
  timestamp: string;
  signature: string;
}

export function signPayload(body: string, secret: string): SignatureResult {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const data = `${timestamp}.${body}`;
  const signature = crypto.createHmac("sha256", secret).update(data, "utf8").digest("hex");
  return { timestamp, signature };
}

export function verifySignature(
  body: string,
  timestamp: string,
  signature: string,
  secret: string,
  maxAgeSeconds: number = 300
): boolean {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const signatureTimestamp = parseInt(timestamp, 10);

  if (isNaN(signatureTimestamp) || nowSeconds - signatureTimestamp > maxAgeSeconds) {
    return false;
  }

  const data = `${timestamp}.${body}`;
  const expectedSignature = crypto.createHmac("sha256", secret).update(data, "utf8").digest("hex");

  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expectedSignature));
}
