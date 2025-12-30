export interface Message {
  id: string;
  direction: "inbound" | "outbound-api";
  fromNumber: string;
  toNumber: string;
  body: string;
  status: string;
  clientMessageId: string | null;
  externalId: string | null;
  externalSource: string | null;
  accountSid: string;
  dateCreated: string;
  dateUpdated: string;
  rawPayload: string | null;
}

export interface MessageResponse {
  sid: string;
  accountSid: string;
  from: string;
  to: string;
  body: string;
  status: string;
  direction: string;
  dateCreated: string;
  dateUpdated: string;
  clientMessageId?: string;
}

export function toMessageResponse(msg: Message): MessageResponse {
  const response: MessageResponse = {
    sid: msg.id,
    accountSid: msg.accountSid,
    from: msg.fromNumber,
    to: msg.toNumber,
    body: msg.body,
    status: msg.status,
    direction: msg.direction,
    dateCreated: msg.dateCreated,
    dateUpdated: msg.dateUpdated,
  };
  if (msg.clientMessageId) {
    response.clientMessageId = msg.clientMessageId;
  }
  return response;
}
