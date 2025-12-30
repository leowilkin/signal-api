# Signal Webhook Bridge

A Twilio-like webhook bridge for Signal messaging. Provides a REST API for sending messages and delivers inbound messages to your app via HMAC-signed webhooks.

## Quick Start

### 1. Deploy to Coolify

Create a Docker Compose app in Coolify and set these environment variables:

| Variable | Required | Description |
|----------|----------|-------------|
| `API_AUTH_TOKEN` | ✅ | Bearer token for API authentication |
| `SIGNAL_ACCOUNT_NUMBER` | ✅ | Your Signal number (e.g., `+18556254225`) |
| `WEBHOOK_URL` | ✅ | URL to receive inbound messages |
| `WEBHOOK_HMAC_SECRET` | ✅ | Secret for HMAC signing |
| `LOG_LEVEL` | | `debug`, `info`, `warn`, `error` (default: `info`) |
| `POLL_INTERVAL_MS` | | Polling interval in ms (default: `5000`) |

### 2. Link Your Signal Account

After deployment, call the admin endpoint to get the QR code URL:

```bash
curl -H "Authorization: Bearer YOUR_TOKEN" \
  https://your-bridge.example.com/v1/admin/link
```

Open the returned URL in a browser, then scan with Signal: **Settings → Linked Devices → Link New Device**

---

## API Reference

**Base URL:** `https://your-bridge.example.com`  
**Auth:** `Authorization: Bearer YOUR_TOKEN`

### Send a Message

```bash
POST /v1/messages
```

```bash
curl -X POST https://your-bridge.example.com/v1/messages \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "to": "+15551234567",
    "body": "Hello from Signal!"
  }'
```

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `to` | string | ✅ | Recipient phone number (E.164 format) |
| `body` | string | ✅ | Message text |
| `from` | string | | Sender number (defaults to account number) |
| `clientMessageId` | string | | Idempotency key |

**Response (201):**

```json
{
  "sid": "SM_3f9c55a0-a0b8-4a91-b178-0a9342b67f23",
  "accountSid": "AC_default",
  "from": "+18556254225",
  "to": "+15551234567",
  "body": "Hello from Signal!",
  "status": "sent",
  "direction": "outbound-api",
  "dateCreated": "2025-01-01T12:00:00.000Z",
  "dateUpdated": "2025-01-01T12:00:01.000Z"
}
```

### List Messages

```bash
GET /v1/messages
```

```bash
curl -H "Authorization: Bearer YOUR_TOKEN" \
  "https://your-bridge.example.com/v1/messages?limit=10"
```

**Query Parameters:**

| Param | Description |
|-------|-------------|
| `to` | Filter by recipient |
| `from` | Filter by sender |
| `status` | Filter by status |
| `direction` | `inbound` or `outbound-api` |
| `limit` | Max results (default: 50, max: 100) |

### Get Message

```bash
GET /v1/messages/:sid
```

```bash
curl -H "Authorization: Bearer YOUR_TOKEN" \
  https://your-bridge.example.com/v1/messages/SM_3f9c55a0-a0b8-4a91-b178-0a9342b67f23
```

### Health Checks

```bash
# Liveness (no auth)
GET /health/live

# Readiness (no auth) 
GET /health/ready
```

---

## Receiving Messages (Webhooks)

Inbound messages are POSTed to your `WEBHOOK_URL`:

```json
{
  "sid": "SM_abc123",
  "accountSid": "AC_default",
  "from": "+15551234567",
  "to": "+18556254225",
  "body": "Hello!",
  "direction": "inbound",
  "timestamp": "2025-01-01T12:00:00.000Z"
}
```

### Headers

| Header | Description |
|--------|-------------|
| `X-Signal-Signature` | HMAC-SHA256 signature |
| `X-Signal-Timestamp` | Unix timestamp (seconds) |
| `Content-Type` | `application/json` |

### Verifying Signatures

```javascript
const crypto = require('crypto');

function verifyWebhook(rawBody, timestamp, signature, secret) {
  const data = `${timestamp}.${rawBody}`;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(data, 'utf8')
    .digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(signature), 
    Buffer.from(expected)
  );
}

// Express middleware example
app.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const signature = req.headers['x-signal-signature'];
  const timestamp = req.headers['x-signal-timestamp'];
  
  if (!verifyWebhook(req.body, timestamp, signature, process.env.WEBHOOK_SECRET)) {
    return res.status(401).send('Invalid signature');
  }
  
  const payload = JSON.parse(req.body);
  console.log('Message from:', payload.from, payload.body);
  
  res.status(200).send('OK');
});
```

---

## Admin Endpoints

### Get QR Link URL

```bash
GET /v1/admin/link
```

Returns the URL to scan for linking a new device.

### List Accounts

```bash
GET /v1/admin/accounts
```

### Get Webhook Config

```bash
GET /v1/config/webhook
```

---

## Local Development

```bash
# Start services
SIGNAL_ACCOUNT_NUMBER=+18556254225 docker compose -f docker-compose.local.yml up -d

# Link Signal account (open in browser)
open http://localhost:8081/v1/qrcodelink?device_name=signal-bridge

# Test sending
curl -X POST http://localhost:8080/v1/messages \
  -H "Authorization: Bearer dev-token-123" \
  -H "Content-Type: application/json" \
  -d '{"to": "+15551234567", "body": "Test message"}'

# View logs
docker compose -f docker-compose.local.yml logs -f signal-webhook-bridge
```

---

## Troubleshooting

### Rate Limit / Captcha Required

Signal rate-limits new linked devices sending to unknown recipients. Solutions:

1. **Send from your phone first** to establish the conversation
2. **Wait 24 hours** for the rate limit to expire
3. Messages to known contacts work immediately

### Lost Signal Session

The session is stored in the `signal-cli-config` volume. If lost:

1. Call `GET /v1/admin/link` 
2. Scan the QR code again from your phone

### Webhook Delivery Failures

- Check `/health/ready` for service status
- Failed webhooks retry with exponential backoff (5 attempts max)
- Check logs: `docker compose logs signal-webhook-bridge`

---

## Configuration Reference

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8080` | Server port |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `API_AUTH_TOKEN` | *required* | Bearer token for API |
| `SIGNAL_API_BASE_URL` | *required* | Internal signal-cli URL |
| `SIGNAL_ACCOUNT_NUMBER` | *required* | Your Signal number |
| `DB_PATH` | `/data/bridge.sqlite` | SQLite database path |
| `POLL_INTERVAL_MS` | `5000` | Message polling interval |
| `WEBHOOK_URL` | *required* | Your webhook endpoint |
| `WEBHOOK_HMAC_SECRET` | *required* | HMAC signing secret |
| `WEBHOOK_MAX_ATTEMPTS` | `5` | Max retry attempts |
| `WEBHOOK_INITIAL_BACKOFF_MS` | `10000` | Initial retry delay |
| `WEBHOOK_BACKOFF_FACTOR` | `3` | Backoff multiplier |
| `REQUEST_TIMEOUT_MS` | `30000` | HTTP timeout |
